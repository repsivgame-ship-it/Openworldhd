from pathlib import Path
import urllib.request,json,concurrent.futures,urllib.parse
out=Path('upstream/apps/web/assets/facade-kit')
out.mkdir(parents=True,exist_ok=True)
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'OpenWorldHD asset importer'}),timeout=45) as f:return f.read()
slug='modular_urban_apartments_facade'
meta=json.loads(get('https://api.polyhaven.com/files/'+slug))
fmt=meta['gltf']['1k']['gltf']
url=fmt['url']
data=get(url);doc=json.loads(data)
included=fmt.get('include',{})
def dep(entry):
    uri=entry.get('uri','')
    if not uri or uri.startswith('data:'):return 0
    rel=Path(urllib.parse.unquote(uri))
    if rel.is_absolute() or '..' in rel.parts or urllib.parse.urlparse(uri).scheme:raise ValueError(uri)
    cand=included.get(uri) or included.get(str(rel)) or included.get(rel.name)
    if not cand:cand=next((v for k,v in included.items() if k.endswith('/'+rel.name) or k==rel.name),None)
    u=cand.get('url') if isinstance(cand,dict) else cand if isinstance(cand,str) else None
    d=get(u or urllib.parse.urljoin(url,uri))
    p=out/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(d);return len(d)
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    size=sum(pool.map(dep,doc.get('buffers',[])+doc.get('images',[])))
(out/'kit.gltf').write_bytes(data)
(out/'CREDITS.txt').write_text('Modular Urban Apartments Facade by James Ray Cock, Poly Haven, CC0. https://polyhaven.com/a/modular_urban_apartments_facade\n')
print('FACADE_KIT_BYTES',size+len(data))
for i,n in enumerate(doc.get('nodes',[])):
    if 'mesh' in n:
        print('KIT_NODE',i,n.get('name',''),n.get('translation'),n.get('rotation'),n.get('scale'),n['mesh'])
