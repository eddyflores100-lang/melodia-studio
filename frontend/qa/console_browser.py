"""Browser acceptance test. Build frontend/dist, install Python Playwright and its Chromium, then run this file. Optionally pass a deployed URL. Uses temporary browser profiles and generated test PCM; no mic or generation quota."""
from playwright.sync_api import sync_playwright,expect
import os, sys, wave,math, struct,tempfile,pathlib, zipfile
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4287'; wd=pathlib.Path(tempfile.mkdtemp(prefix='melodia-qa-'))
with wave.open(str(wd/'Pista-QA.wav'),'wb') as w:
 w.setparams((1,2,22050,0,'NONE','')); w.writeframes(b''.join(struct.pack('<h',round(9000*math.sin(2*math.pi*220*i/22050))) for i in range(22050*3)))
if '127.0.0.1' in url:
 from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
 from functools import partial
 from threading import Thread
 httpd=ThreadingHTTPServer(('127.0.0.1',int(url.split(':')[-1].rstrip('/'))),partial(SimpleHTTPRequestHandler,directory=pathlib.Path(__file__).resolve().parents[1]/'dist'));Thread(target=httpd.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
 for mobile in (False,True):
  vp={'width':393,'height':852} if mobile else {'width':1440,'height':960}
  ctx=b.new_context(viewport=vp,locale='es-EC',accept_downloads=True)
  page=ctx.new_page(); page.set_default_timeout(6500); errors=[];page.on('pageerror',lambda err: errors.append(str(err)))
  page.goto(url,wait_until='domcontentloaded', timeout=20000)
  daw=page.locator('.daw-workspace');expect(daw).to_be_visible()
  expect(daw.locator('.daw-channel')).to_have_count(5)
  dims=page.evaluate('({w:document.documentElement.scrollWidth, client:innerWidth})')
  print('viewport',vp,dims,flush=True);assert dims['w']<=vp['width']+1
  daw.locator('input[type=file]').first.set_input_files(wd/'Pista-QA.wav')
  expect(daw.locator('.daw-waveform')).to_have_count(1)
  daw.get_by_role('button',name='Reproducir sesión').click()
  page.wait_for_function("""()=>document.querySelector('.daw-channel.master .daw-level div').style.height !== '0%' && parseFloat(document.querySelector('.daw-channel.master .daw-level div').style.height)>0""",timeout=4500)
  daw.get_by_role('button',name='Pausar sesión').click()
  if not mobile:
   daw.locator('.daw-ruler').press('ArrowRight')
   daw.get_by_role('button',name='Cortar en cursor').click()
   expect(daw.locator('.daw-waveform')).to_have_count(2)
   daw.get_by_role('button',name='Deshacer').click()
   expect(daw.locator('.daw-waveform')).to_have_count(1)
  daw.get_by_role('button',name='Exportar mezcla').click()
  with page.expect_download() as d: page.get_by_role('button',name='Renderizar WAV').click()
  out=wd/('mobile.wav' if mobile else 'desktop.wav');d.value.save_as(out)
  with wave.open(str(out)) as w:
   assert w.getsampwidth()==3 and w.getframerate()==48000 and w.getnchannels()==2
   assert w.getnframes()==216000
   x=w.readframes(4800); peak=max(abs(int.from_bytes(x[i:i+3], 'little',signed=True)) for i in range(0,len(x),3))
   print('WAV',w.getnframes(),w.getframerate(),peak,flush=True);assert peak>100000
  expect(daw.locator('.daw-export-dialog')).not_to_be_visible()
  daw.get_by_role('tab',name='Piano roll').click()
  daw.get_by_role('button',name='Añadir nota').click()
  with page.expect_download() as d: daw.get_by_role('button',name='Descargar MIDI').click()
  mid=wd/'notes.mid';d.value.save_as(mid);assert mid.read_bytes().startswith(b'MThd')
  daw.get_by_role('tab',name='Arreglo').click()
  page.wait_for_timeout(900);page.reload(wait_until='domcontentloaded');expect(daw.locator('.daw-waveform')).to_have_count(1)
  page.screenshot(path=str(wd/('mobile.png' if mobile else 'desktop.png')))
  if mobile:
   bar=daw.locator('.daw-transport').bounding_box();nav=page.locator('.sidebar').bounding_box()
   assert bar['y']+bar['height']<=nav['y']+1, (bar,nav)
  nav=page.locator('.sb-nav')
  nav.get_by_role('button',name='Crear',exact=True).click()
  expect(page.locator('.composer-card')).to_be_visible()
  nav.get_by_role('button',name='Biblioteca & DSP Matrix').click()
  page.get_by_role('button',name='Sesiones DAW').click()
  expect(page.locator('.session-records button').first).to_be_visible()
  page.locator('.session-records button').first.click()
  expect(daw.locator('.daw-waveform')).to_have_count(1)
  nav.get_by_role('button',name='Mezcla & Now Playing').click()
  expect(daw.locator('.analog-meter')).to_have_count(2)
  nav.get_by_role('button',name='Piano roll / MIDI').click()
  daw.get_by_role('button',name='Insertar progresión en timeline').click()
  assert daw.locator('.velocity-lane button').count()>4
  nav.get_by_role('button',name='Exportación master').click()
  master=daw.locator('.daw-export-dialog')
  master.locator('select').select_option('stems')
  master.get_by_role('button',name='32-bit Float').click()
  with page.expect_download() as event:
   master.get_by_role('button',name='Exportar stems ZIP').click()
  bundle=wd/('mobile-stems.zip' if mobile else 'desktop-stems.zip')
  event.value.save_as(bundle)
  with zipfile.ZipFile(bundle) as z:
   assert len(z.namelist())==2
   wavs=[z.read(name) for name in z.namelist()]
   assert len(wavs[0])==len(wavs[1])
   for data in wavs:
    assert data[:4]==b'RIFF' and struct.unpack_from('<H',data,20)==(3,)
    assert struct.unpack_from('<H',data,34)==(32,)
    assert max(abs(value[0]) for value in struct.iter_unpack('<f',data[44:48000]))>.001
  page.goto(url.split('#')[0]+'#designs',wait_until='domcontentloaded')
  picker=page.get_by_label('Pantalla original')
  expect(picker.locator('option')).to_have_count(10)
  for idx in range(10):
   picker.select_option(str(idx))
   frame=page.frame_locator('iframe')
   landmarks=['Estilo Musical','Editor de Letra','CH. A/B REEL','Biblioteca & Proyectos','AUDIO BOUNCE ENGINE','NEURAL DSP GENERATOR','BANCO DSP','MÓDULO 01','MASTER BUS PROCESSOR','NOTE VELOCITY']
   expect(frame.locator('body')).to_contain_text(landmarks[idx],ignore_case=True)
   assert frame.locator('button').count()>0
  page.get_by_role('button',name='Ir a la estación').click()
  expect(daw.locator('.daw-piano')).to_be_visible()
  print('errors',errors,'PASS',wd,flush=True);assert not errors
  ctx.close()
 b.close()
