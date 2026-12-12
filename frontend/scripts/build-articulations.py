"""Build attack-aware sample metadata and CC0 short-note recording banks.
Requires numpy and ffmpeg. Downloads only pinned upstream WAV files into /tmp.
The browser only downloads the banks used by its current instruments.
"""
from pathlib import Path
import concurrent.futures, json, re, subprocess, tempfile, urllib.request, urllib.parse
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'public/acoustic'
PIN='440300901dfe9275fd84e0b7763af1f8443ae62e'
CACHE=Path(tempfile.gettempdir())/'melodia-vsco-recordings';CACHE.mkdir(exist_ok=True)
TREE=json.load(urllib.request.urlopen('https://api.github.com/repos/sgossner/VSCO-2-CE/git/trees/'+PIN+'?recursive=1'))['tree']
paths={x['path'] for x in TREE}
RATE=32000
pc={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(path):
 m=re.search(r'_([A-G])(#?)(\d)_',path)
 return 24+int(m[3])*12+pc[m[1]]+(m[2]=='#')
def decode(path):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','f32le','-ar',str(RATE),'-ac','1','-']),np.float32).copy()
def metrics(a,instrument):
 windows=np.sqrt(np.mean(a[:len(a)//160*160].reshape(-1,160)**2,axis=1))
 if not len(windows) or max(windows)<1e-5:raise ValueError('Silent recording')
 # Retain a short pre-attack, removing the lead-in that consumed short notes.
 onset=next(i for i,v in enumerate(windows) if v>max(windows)*.16)*160
 trim=max(0,onset-384) if instrument not in ['percussion','claves','cowbell'] else 0
 active=windows[windows>max(windows)*.22]
 level=float(np.sqrt(np.mean(active*active)))
 gain=1 if instrument in ['percussion','claves','cowbell'] else float(np.clip(.12/max(level,.001),.25,2.5))
 return trim,round(gain,5)
regions={};sources={}
legacy=json.loads((ROOT/'src/acoustic/samples.json').read_text())
for instrument,rows in legacy.items():
 data=decode(PUBLIC/(instrument+'.mp3'));regions[instrument]=[]
 for pitch,layer,start,frames in rows:
  trim,gain=metrics(data[start:start+frames],instrument)
  regions[instrument].append(dict(pitch=pitch,layer=layer,start=start,frames=frames,trim=trim,gain=gain,take=0))
sets={
 'clarinet':('Woodwinds/Clarinet/susLong/',[53,58,62,65,70,74,77,82],[1,3]),
 'mutedTrumpet':('Brass/Trumpet/harmonM-sus/',[58,60,63,68,70,74,77,81],[1,3]),
 'clarinet-short':('Woodwinds/Clarinet/stac/',[58,62,65,70,74,77,82],[1,3]),
 'trumpet-short':('Brass/Trumpet/stac/',[57,60,63,65,67,70,74,77],[1,3]),
 'violin-short':('Strings/Solo Violin/spic/',[57,60,64,67,69,72,76,79,81],[1,2]),
 'flute-short':('Woodwinds/Flute/stac/',[69,72,76,81,84],[1,3]),
 'trombone-sustain':('Brass/Tenor Trombone/sus/',[41,46,50,53,60,63,65],[1,3]),
}
def fetch(path):
 target=CACHE/(path.replace('/','_'))
 if not target.exists():
  url='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/'+PIN+'/'+urllib.parse.quote(path,safe='/')
  target.write_bytes(urllib.request.urlopen(url,timeout=45).read())
 return path,target
for bank,(folder,pitches,layers) in sets.items():
 chosen=[]
 for path in sorted(paths):
  if not path.startswith(folder) or not path.endswith('.wav') or midi(path) not in pitches:continue
  match=re.search(r'_v(\d)_',path)
  if match and int(match[1]) in layers:chosen.append((path,layers.index(int(match[1]))))
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:downloaded=dict(pool.map(fetch,[p for p,_ in chosen]))
 packed=[];rows=[];cursor=0
 for path,layer in chosen:
  a=decode(downloaded[path]);a=a[:int((3.8 if 'sustain' in bank or bank in ['clarinet','mutedTrumpet'] else 1.05)*RATE)]
  trim,gain=metrics(a,bank.split('-')[0])
  # Declick only the last 15 ms; the recorded attack stays intact.
  fade=min(480,len(a));a[-fade:]*=np.linspace(1,0,fade)
  take=re.search(r'_rr(\d)',path)
  rows.append(dict(pitch=midi(path),layer=layer,start=cursor,frames=len(a),trim=trim,gain=gain,take=int(take[1])-1 if take else 0))
  packed.extend([a,np.zeros(1600,np.float32)]);cursor+=len(a)+1600
  sources.setdefault(bank,[]).append(path)
 data=np.concatenate(packed)
 subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(RATE),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','192k',str(PUBLIC/(bank+'.mp3'))],input=data.tobytes(),check=True)
 regions[bank]=rows
 if bank in legacy:legacy[bank]=[[r['pitch'],r['layer'],r['start'],r['frames']] for r in rows]
 print(bank,len(rows),'recordings',round(len(data)/RATE,2),'seconds',flush=True)
(ROOT/'src/acoustic/samples.json').write_text(json.dumps(legacy,separators=(',',':'))+'\n')
(ROOT/'src/acoustic/regions.json').write_text(json.dumps(regions,separators=(',',':'))+'\n')
(PUBLIC/'ARTICULATIONS.json').write_text(json.dumps({'source':'sgossner/VSCO-2-CE','commit':PIN,'license':'CC0-1.0','files':sources},indent=2)+'\n')
