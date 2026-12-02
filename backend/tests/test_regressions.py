import io
import secrets
import wave
import sys
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.config import get_settings
from app.schemas import ComposeRequest
from app.llm.orchestrator import build_plan
from app.pipeline import tasks, postprocess
from app.db import Track, get_session, new_id

@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c

def wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
        w.writeframes(b'\0\0' * 800)
    return buf.getvalue()

def test_remote_plan_contract():
    plan = build_plan(ComposeRequest(prompt='cumbia alegre', duration_s=60, instrumental=True, lyrics='ignore'), get_settings())
    assert plan.duration_s == 60 and plan.instrumental and plan.lyrics == ''

@pytest.mark.parametrize('engine', ['bogus', 'ace-step', 'yue', 'musicgen'])
def test_invalid_or_unconfigured_engines(client, engine):
    r = client.post('/api/v1/compose', json={'prompt': 'a pop song', 'engine': engine})
    assert r.status_code == 422

def test_reference_validation(client, monkeypatch):
    assert client.post('/api/v1/references', files={'file': ('x.wav', b'junk')}).status_code == 422
    r = client.post('/api/v1/references', files={'file': ('x.wav', wav_bytes())})
    assert r.status_code == 200
    assert client.post('/api/v1/compose', json={'prompt': 'a song', 'reference_id': '../secret'}).status_code == 422
    monkeypatch.setattr(get_settings(), 'max_reference_bytes', 10)
    assert client.post('/api/v1/references', files={'file': ('x.wav', wav_bytes())}).status_code == 413

def test_auth_covers_reads_writes_downloads(client, monkeypatch):
    password = secrets.token_urlsafe(24)
    username = get_settings().api_username
    monkeypatch.setattr(get_settings(), 'api_password', password)
    for path in ['/api/v1/tracks', '/api/v1/tracks/id/audio', '/docs']:
        assert client.get(path).status_code == 401
    assert client.post('/api/v1/compose', json={'prompt': 'a song'}).status_code == 401
    assert client.get('/api/v1/health', auth=(username, secrets.token_urlsafe(24))).status_code == 401
    assert client.get('/api/v1/health', auth=(username, password)).status_code == 200
    assert client.get('/docs', headers={'Authorization': 'Basic !!!'}).status_code == 401

def test_queue_failure_visible(client, monkeypatch):
    monkeypatch.setattr('app.api.routes.enqueue_compose', Mock(side_effect=RuntimeError('offline')))
    assert client.post('/api/v1/compose', json={'prompt': 'a song'}).status_code == 503
    assert client.get('/api/v1/tracks').json()['tracks'][0]['status'] == 'failed'

def test_stems_and_master_export_use_final_audio(client, monkeypatch):
    settings = get_settings()
    reference = settings.references_dir / f'{new_id()}.wav'
    reference.write_bytes(wav_bytes())
    def stems(path, directory, model):
        directory.mkdir(parents=True, exist_ok=True)
        f = directory / 'vocals.wav'; f.write_bytes(wav_bytes())
        return {'vocals': str(f)}, None
    def master(target, reference, out):
        out.write_bytes(wav_bytes())
        return out, None
    encoded = []
    def mp3(path):
        encoded.append(path)
        out = path.with_suffix('.mp3'); out.write_bytes(b'mp3')
        return out, None
    monkeypatch.setattr(tasks.pp, 'separate_stems', stems)
    monkeypatch.setattr(tasks.pp, 'master_with_reference', master)
    monkeypatch.setattr(tasks.pp, 'wav_to_mp3', mp3)
    monkeypatch.setattr(settings, 'make_mp3', True)
    r = client.post('/api/v1/compose', json={'prompt': 'pop song', 'duration_s': 15, 'want_stems': True, 'want_mastering': True, 'reference_id': reference.stem})
    track = client.get('/api/v1/tracks/' + r.json()['track_id']).json()
    assert track['status'] == 'completed', track
    assert track['stem_urls']['vocals']
    assert track['has_mastering'] and '_mastered' in encoded[0].name

def test_matchering_contract(tmp_path, monkeypatch):
    process = Mock()
    monkeypatch.setitem(sys.modules, 'matchering', SimpleNamespace(process=process, pcm16=lambda p: ('pcm16', p)))
    out = tmp_path / 'out.wav'
    postprocess.master_with_reference(Path('song.wav'), Path('ref.wav'), out)
    assert process.call_args.kwargs['results'] == [('pcm16', str(out))]

def test_basic_pitch_contract(tmp_path, monkeypatch):
    def predict(paths, directory, **kwargs):
        assert kwargs['model_or_model_path'] == 'model-path'
        (Path(directory) / 'test.mid').write_bytes(b'MThd')
    monkeypatch.setitem(sys.modules, 'basic_pitch', SimpleNamespace(ICASSP_2022_MODEL_PATH='model-path'))
    monkeypatch.setitem(sys.modules, 'basic_pitch.inference', SimpleNamespace(predict_and_save=predict))
    output, error = postprocess.audio_to_midi(Path('song.wav'), tmp_path)
    assert output.exists() and error is None

def test_running_track_cannot_be_deleted(client):
    track_id = new_id()
    with get_session() as session:
        session.add(Track(id=track_id, status='rendering'))
    assert client.delete('/api/v1/tracks/' + track_id).status_code == 409

@pytest.mark.parametrize('engine_id', ['ace-step', 'musicgen'])
def test_remote_adapters_receive_complete_plan(tmp_path, monkeypatch, engine_id):
    import httpx
    from app.engines.base import resolve_engine
    settings = get_settings().model_copy(update={'ace_step_url': 'http://gpu.test', 'musicgen_url': 'http://gpu.test', 'engine_poll_interval_s': 0})
    plan = build_plan(ComposeRequest(prompt='pop song', duration_s=60, instrumental=True), settings)
    submitted = []
    def response(data=None, content=None):
        return httpx.Response(200, json=data, content=content, request=httpx.Request('GET', 'http://gpu.test'))
    def post(url, **kwargs):
        if url.endswith('/release_task'):
            submitted.append(kwargs['json']); return response({'code': 200, 'data': {'task_id': '1'}})
        if url.endswith('/query_result'):
            return response({'data': [{'status': 1, 'result': '{"file": "out.wav"}'}]})
        submitted.append(kwargs['json']); return response({'job_id': '1'})
    def get(url, **kwargs):
        if '/jobs/' in url:
            return response({'status': 'completed', 'audio_url': '/audio/out.wav'})
        return response(content=wav_bytes())
    monkeypatch.setattr(httpx, 'post', post)
    monkeypatch.setattr(httpx, 'get', get)
    engine, _ = resolve_engine(engine_id, settings)
    result = engine.render(plan, tmp_path / 'audio.wav', settings)
    assert result.duration_s > 0
    assert submitted[0].get('duration_s', submitted[0].get('audio_duration')) == 60
    assert submitted[0]['lyrics'] == ''
