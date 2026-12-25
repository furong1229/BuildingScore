"""Produce a double-clickable, network-independent teaching copy from the current player."""
import base64, json, mimetypes, re, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'BuildingScore_v03'
read = lambda f: (root/f).read_text(encoding='utf-8')
encode = lambda b: base64.b64encode(b).decode('ascii')
# Same six physical scores and audio engine as the site. No model or relay is embedded.
selected = ['temple','tsinghua','suzhou','tulou','fallingwater','guggenheim']
catalog = {e['id']:e for e in json.loads(read('assets/library-0911.json'))}
cards = json.loads(read('assets/cards-097.json'))
data = {}
def put(key, body):
    data[key] = ['application/json',encode(json.dumps(body,ensure_ascii=False).encode())]
put('assets/library-0911.json',[catalog[k] for k in selected])
put('assets/cards-097.json',{k:cards[k] for k in selected})
put('/api/health',{'modelReady':False})
for name in selected:
    i = catalog[name]
    for path in [i['image'],i.get('score','assets/'+name+'.json')]:
        data[path] = [mimetypes.guess_type(path)[0] or 'application/octet-stream',encode((root/path).read_bytes())]
app = read('app.mjs')
def change(s,a,b):
    assert a in s,a
    return s.replace(a,b)
app = change(app,'const query=new URLSearchParams(location.search);',"const query=new URLSearchParams('mode=listen&sample=temple');")
app = change(app,"$('uploadPurpose').textContent=ready?uploadPurpose:'音乐生成暂时离线';","$('uploadPurpose').textContent='6 首作品 · 无需联网';")
app = change(app,"$('newPhoto').onclick=()=>$('photo').click();","""$('uploadLabel').textContent='离线曲库';
$('newPhoto').onclick=()=>{setEdition(true);document.querySelector('.collection').scrollIntoView()};""")
app = change(app, "if(window.BUILDINGSCORE_STANDALONE)status('照片已载入。启动本地网页可自动识别，也可在此手工标注。');\n    else recognizePhoto('auto');", "status('照片已载入。请在专业版手工标注构件，或启动本地识别服务。');")
app = change(app,"for(const area of ['全部','中国',...continents])","for(const area of ['全部','中国',...continents.filter(a=>catalog.some(e=>e.region===a))])")
app = change(app,"if(window.BUILDINGSCORE_STANDALONE)return;\n  const keys=", "if(!Object.keys(localAssets).includes('assets/samples/manifest.json'))return;\n  const keys=")
app = change(app,"$('demo').onclick=()=>demo();","""$('demo').onclick=()=>{$('building').value='temple';$('building').onchange()};""")
app = change(app,"$('dropTarget').textContent='松开上传建筑照片，手动标注构件';","$('dropTarget').textContent='请在专业版手工标注构件';")
app = change(app,"const query=new URLSearchParams('mode=listen&sample=temple');",
             "$('dropTarget').textContent='离线版可在专业版手动标注照片';const query=new URLSearchParams('mode=listen&sample=temple');")
def inline_import(m):
    source = read(m[1])
    return "from 'data:text/javascript;base64,"+encode(source.encode())+"'"
app,n=re.subn(r"from '\./([a-z-]+\.mjs)\?[^']+'",inline_import,app)
assert n==4
shim="""const localAssets="""+json.dumps(data)+""";
async function fetch(key) {
  const a=localAssets[key];
  if(!a)return new Response('{}',{status:404});
  return new Response(Uint8Array.from(atob(a[1]), c=>c.charCodeAt(0)),{headers:{'Content-Type':a[0]}});
}
"""
css=re.sub(r'@font-face\{[^}]*\}', '', read('interface.css'))+"""
#revertBar,#studioShare,#share,#demoPlay,#segment,#analyze,#newPhoto .addPhoto{display:none!important}
#player .transport{justify-content:space-around}
"""
html = re.sub(r'<link href="interface.css[^"]*" rel="stylesheet">',lambda m:'<style>'+css+'</style>',read('index.html'))
html = re.sub(r'<script type="module" src="app.mjs[^"]*"></script>',lambda m:'<script type="module">'+shim+app+'</script>',html)
html=html.replace('>上传建筑照片</button>','>手动标注照片</button>')
html=html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src data: \'unsafe-inline\'; media-src data: blob:; font-src data:; connect-src \'none\'">')
dest=Path(sys.argv[1] if len(sys.argv)>1 else 'BuildingScore-离线演示.html')
dest.write_text(html,encoding='utf-8')
print(dest.name,len(html),len(selected))
