import pathlib,re,urllib.request,json,concurrent.futures,shutil,hashlib
root=pathlib.Path('upstream')
web=root/'apps/web'
src=web/'src'
assets=web/'assets/realism'
assets.mkdir(parents=True,exist_ok=True)
shutil.copyfile('real-materials.js',src/'real-materials.js')
shutil.copyfile('architecture.js',src/'architecture.js')
ua={'User-Agent':'OpenWorldHD/2.0 (build-time texture importer; github.com/repsivgame-ship-it/Openworldhd)'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers=ua),timeout=30) as f:return f.read()
def material(pair):
    name,slug=pair
    try: meta=json.loads(get('https://api.polyhaven.com/files/'+slug))
    except Exception as e:
        print('Metadata fallback',slug,str(e));meta={}
    for kind,keys,scale,stem in [('diff',['diff','Diffuse'],'2k','diff'),('nor',['nor_gl','Normal','nor'],'1k','nor_gl'),('rough',['rough','Rough'],'1k','rough')]:
        urls=[]
        for key in keys:
            for k,v in meta.items():
                if k.lower()==key.lower() and isinstance(v,dict):
                    item=v.get(scale,{}).get('jpg',{})
                    if item.get('url'): urls.append((item['url'],item.get('md5')))
        urls.append((f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{scale}/{slug}/{slug}_{stem}_{scale}.jpg',None))
        for url,md5 in urls:
            try:
                data=get(url)
                if len(data)<1000 or not data.startswith(b'\xff\xd8'):raise ValueError('not a JPEG')
                if md5 and hashlib.md5(data).hexdigest()!=md5:raise ValueError('checksum mismatch')
                (assets/f'{name}-{kind}.jpg').write_bytes(data)
                print('Texture ready',name,kind,len(data));break
            except Exception as e: print('Texture download failed',name,kind,str(e))
pairs=[('asphalt','asphalt_02'),('pavement','concrete_pavement_02'),('facade','concrete_tile_facade'),('grass','leafy_grass')]
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(material,pairs))
# Do not publish a cosmetic update pretending the photographic materials are present.
for name in ['asphalt','pavement','grass']:
    if not (assets/f'{name}-diff.jpg').exists():raise RuntimeError('Required photo texture missing: '+name)
(assets/'CREDITS.txt').write_text('Poly Haven CC0 materials: asphalt_02, concrete_pavement_02, concrete_tile_facade, leafy_grass. https://polyhaven.com/our-api — Powered by Poly Haven.\n')
def edit(file,fn):
    path=web/file;s=path.read_text();t=fn(s)
    if t==s: raise RuntimeError('No changes in '+file)
    path.write_text(t)
def roads(s):
    s="import { upgradeRoadKit } from './real-materials.js';\n"+s
    s,n=re.subn(r'export function createRoadKit\s*\(', 'function createOriginalRoadKit(',s,count=1)
    if n!=1: raise RuntimeError('Road kit not found')
    return s+"\nexport function createRoadKit(...args){ return upgradeRoadKit(createOriginalRoadKit(...args)); }\n"
edit('src/roads.js',roads)
def mesh(s):
    s="import { upgradeGround } from './real-materials.js';\nimport { makeArchitecture } from './architecture.js';\n"+s
    s=s.replace('const group = new THREE.Group();','const group = new THREE.Group();\n  const architecture = makeArchitecture();',1)
    marker2='const shopTile = shopOk && kit.shop(shopPick, GROUND_FLOOR);'
    if marker2 not in s:raise RuntimeError('Facade hook missing')
    s=s.replace(marker2,marker2+'\n    architecture.wall(outer, gMin + (shopOk ? GROUND_FLOOR : 0), top, floorH, facade.bay, style, shopOk);',1)
    s=s.replace('// ---- trees\n','architecture.addTo(group);\n  // ---- trees\n',1)
    marker='terrain.sink(onRoad, 0.3);'
    if marker not in s:raise RuntimeError('Ground hook missing')
    return s.replace(marker,marker+"\n  if (!ortho) {\n    const greenAt = polygonIndex((nature?.vegetation || []).map(toLocalPoly).filter(p => p.outer.length >= 3));\n    upgradeGround(terrain.mesh, size, (x,n) => !onRoad(x,n) && greenAt(x,n));\n  }",1)
edit('src/mesh.js',mesh)
def app(s):
    s="import { loadRealMaterials, refineScene } from './real-materials.js';\n"+s
    s,n=re.subn(r'async function build\(\)\s*\{',lambda m:m.group(0)+'\n  await loadRealMaterials();',s,count=1)
    if n!=1:raise RuntimeError('Build hook missing')
    s,n=re.subn(r'(state\.model\s*=\s*group;)',r'refineScene(group);\n  \1',s,count=1)
    if n!=1:raise RuntimeError('Model hook missing')
    s=s.replace('if (o.material) { o.material.map?.dispose(); o.material.dispose(); }','if (o.material) { for(const m of (Array.isArray(o.material)?o.material:[o.material])) {m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose();} }')
    return s
edit('src/app.js',app)
def html(s):
    for id in ['genTrees']:
        s=re.sub(r'(<input\b[^>]*\bid="'+id+r'"[^>]*?)\schecked(?:="checked")?(?=[\s/>])',r'\1',s,count=1)
    s=re.sub(r'(<select\b[^>]*id="imagery"[^>]*>)(.*?)(</select>)',lambda m:m.group(1)+re.sub(r'\sselected(?:="selected")?(?=[\s>])','',m.group(2)).replace('value="none"','value="none" selected').replace('No imagery','Game ground (real materials, no aerial photo)')+m.group(3),s,count=1,flags=re.S)
    # Use the highest profile by default when the existing HD quality selector has an Ultra option.
    def select(m):
        v=m.group(0)
        if re.search(r'<option\b[^>]*value=["\']ultra["\']',v,re.I):
            v=re.sub(r'(<option\b[^>]*?)\sselected(?:="selected")?(?=[\s>])',r'\1',v)
            v=re.sub(r'(<option\b[^>]*value=["\']ultra["\'][^>]*)(>)',r'\1 selected\2',v,count=1,flags=re.I)
        return v
    s=re.sub(r'<select\b[^>]*>.*?</select>',select,s,flags=re.S|re.I)
    s=s.replace('Generated details','Optional generated details')
    s=s.replace('Build the 3D map','Build realistic 3D city')
    s=s.replace('<button id="build"', '<p class="realism-credit">Photographic street materials by <a href="https://polyhaven.com/" target="_blank" rel="noopener">Poly Haven (CC0)</a>. Building geometry is based on map data; facade appearance is estimated.</p><button id="build"',1)
    return s
edit('index.html',html)
with (src/'app.css').open('a') as f:f.write('\n.realism-credit{font-size:11px;color:#777;padding:8px 12px;line-height:1.4}.realism-credit a{color:inherit} @media(max-width:600px){button.primary{min-height:44px}.checks{gap:8px}}\n')
with (src/'app.css').open('a') as f:f.write("""
:root{--bg:#181b1c;--bg-2:#1d2122;--panel:#242829;--panel-2:#303637;--line:#3a4242;--line-2:#596160;--text:#f2f1e9;--muted:#b0b8b2;--accent:#557b6b;--accent-2:#416457;--cyan:#b8d7c6;--orange:#c2b89e;--radius:5px}
header{background:#1d2122}header::after{display:none}.wordmark{font-family:Inter,system-ui,sans-serif;font-weight:600;letter-spacing:-.02em}
.step.active{box-shadow:none;border-color:#78998b}.stepper,.stepper li,.stepper li button,.check{border-radius:5px}
#panel{gap:9px}.step{padding:12px}.step h2{font-size:15px}.realism-credit{color:var(--muted);font-size:12px;padding:0}
button.primary{color:#fff}.stepper{background:var(--bg-2)}
@media(max-width:600px){.check{white-space:normal;min-height:36px}.step-body{gap:11px}input[type=search],select{min-height:40px}}
""")
print('Realism upgrade prepared.')
