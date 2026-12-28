"""Run local recognition in a temporary copy with its own empty cache. Does not access the public site."""
import json,time,threading,sys,os,shutil,tempfile
from pathlib import Path
from urllib.request import Request,urlopen
from collections import Counter
from http.server import ThreadingHTTPServer
import platform
root=Path(__file__).resolve().parents[1]
app=root/'BuildingScore_v03'
os.environ.setdefault("MEDMLX_ASSET_CACHE",str(root/'.cache/models'))
os.environ['HF_HUB_OFFLINE']='1'
if not (Path(os.environ['MEDMLX_ASSET_CACHE'])/'sam3/mlx-community--sam3-image/model.safetensors').is_file(): raise SystemExit('需要先配置已授权的 SAM 3 权重')
lib=json.loads((app/'assets/library-0911.json').read_text())
res=[]
with tempfile.TemporaryDirectory() as d:
    folder=Path(d)/'BuildingScore_v03'
    folder.mkdir()
    for f in app.glob('*.py'):shutil.copy(f,folder)
    for f in app.glob('*.txt.gz'):shutil.copy(f,folder)
    (folder/'assets').symlink_to(app/'assets',target_is_directory=True)
    sys.path.insert(0,str(folder))
    import server
    with ThreadingHTTPServer(('127.0.0.1',0),server.Handler) as http:
        threading.Thread(target=http.serve_forever,daemon=True).start()
        base='http://127.0.0.1:%d/api/'%http.server_port
        print('Health',json.load(urlopen(base+'health')))
        for itemid in ['tsinghua','temple','fallingwater','guggenheim']:
            i=next(l for l in lib if l['id']==itemid)
            given=(app/i['image']).read_bytes()
            existing=json.loads((app/i.get('score','assets/'+i['id']+'.json')).read_text())
            row={'id':i['id'],'name':i['name'],'saved':len(existing['components']),'source':existing.get('source'),'bytes':len(given)}
            for hit in [False,True]:
                t=time.perf_counter()
                with urlopen(Request(base+'analyze',data=given,headers={'Content-Type':'application/octet-stream'}),timeout=620) as response:
                    j=json.load(response)
                duration=round(time.perf_counter()-t,3)
                assert j['cached']==hit
                cs=j['building']['components']
                if hit:assert row['candidates']==len(cs)
                else:
                    row.update(candidates=len(cs),types=dict(Counter(c['semanticLabel'] for c in cs)),exact=j.get('reference',{}).get('exact'),backend=j['building']['source'])
                row['cachedSec' if hit else 'firstSec']=duration
            res.append(row)
            print(row,flush=True)
        http.shutdown()
(root/'evidence').mkdir(exist_ok=True)
(root/'evidence/course-inference.json').write_text(json.dumps({'platform':platform.machine(),'system':platform.mac_ver()[0],'python':platform.python_version(),'rows':res},ensure_ascii=False,indent=2)+'\n')
