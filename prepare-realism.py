import pathlib,re,urllib.request,json,concurrent.futures,shutil,hashlib
root=pathlib.Path('upstream')
web=root/'apps/web'
src=web/'src'
assets=web/'assets/realism'
assets.mkdir(parents=True,exist_ok=True)
shutil.copyfile('real-materials.js',src/'real-materials.js')
shutil.copyfile('architecture.js',src/'architecture.js')
shutil.copyfile('urban-props.js',src/'urban-props.js')
shutil.copyfile('asset-buildings.js',src/'asset-buildings.js')
shutil.copyfile('facade-modules.js',src/'facade-modules.js')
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
pairs=[('asphalt','asphalt_04'),('pavement','concrete_pavement'),('parking','clean_asphalt'),('facade','concrete_tile_facade'),('grass','leafy_grass')]
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(material,pairs))
# Do not publish a cosmetic update pretending the photographic materials are present.
for name in ['asphalt','pavement','grass','parking']:
    if not (assets/f'{name}-diff.jpg').exists():raise RuntimeError('Required photo texture missing: '+name)
(assets/'CREDITS.txt').write_text('Poly Haven CC0 materials: asphalt_04, concrete_pavement, clean_asphalt, concrete_tile_facade, leafy_grass. https://polyhaven.com/our-api — Powered by Poly Haven.\n')
# Genuine cloud panorama and image-based lighting (CC0, no city backdrop).
sky_slug='kloofendal_48d_partly_cloudy_puresky'
sky_meta=json.loads(get('https://api.polyhaven.com/files/'+sky_slug))
sky=get(sky_meta['hdri']['2k']['hdr']['url'])
if not sky.startswith(b'#?'):raise RuntimeError('Invalid HDR sky')
(assets/'sky.hdr').write_bytes(sky)
with (assets/'CREDITS.txt').open('a') as f:f.write('Kloofendal 48d Partly Cloudy (Pure Sky), Greg Zaal and Jarod Guest, Poly Haven CC0.\\n')
print('SKY_HDR_READY',len(sky))
# Real, separately downloaded 3D props (not primitive placeholder meshes).
from urllib.parse import urljoin,unquote,urlparse
props=assets/'props'
props.mkdir(exist_ok=True)
def download_palm():
    url='https://cdn.mint.gg/owned-artifacts/0a2d550bda23727dbfe230ea8859ae7fe8587d850e653f1fe4bcbc9f9b60f25f'
    data=get(url)
    if data[:4]!=b'glTF' or len(data)>16_000_000:raise ValueError('palm not a usable GLB')
    (props/'palm.glb').write_bytes(data)
    print('MODEL_READY palm',len(data))
def download_lamp():
    slug='street_lamp_01'
    meta=json.loads(get('https://api.polyhaven.com/files/'+slug))
    fmt=meta['gltf']['1k']['gltf']
    url=fmt['url']
    data=get(url);doc=json.loads(data)
    base=props/'lamp';base.mkdir(exist_ok=True)
    for entry in doc.get('buffers',[])+doc.get('images',[]):
        uri=entry.get('uri','')
        if not uri or uri.startswith('data:'):continue
        rel=pathlib.PurePosixPath(unquote(uri))
        if rel.is_absolute() or '..' in rel.parts or urlparse(uri).scheme:raise ValueError('unexpected model dependency path')
        target=base.joinpath(*rel.parts);target.parent.mkdir(parents=True,exist_ok=True)
        included=fmt.get('include',{})
        candidate=included.get(uri) or included.get(unquote(uri)) or included.get(rel.name)
        if not candidate:
            candidate=next((v for k,v in included.items() if k.endswith('/'+rel.name) or k==rel.name),None)
        dep_url=candidate.get('url') if isinstance(candidate,dict) else candidate if isinstance(candidate,str) else None
        try: target.write_bytes(get(dep_url or urljoin(url,uri)))
        except Exception as e:raise RuntimeError('lamp dependency '+uri+': '+str(e))
    (base/'street_lamp_01_1k.gltf').write_bytes(data)
    print('MODEL_READY street_lamp_01',sum(p.stat().st_size for p in base.rglob('*') if p.is_file()))
for fn in [download_palm,download_lamp]:
    try:fn()
    except Exception as e:print('MODEL_UNAVAILABLE',fn.__name__,str(e))
if not (props/'palm.glb').exists() and not (props/'lamp/street_lamp_01_1k.gltf').exists():raise RuntimeError('No real street prop model could be downloaded')
(props/'CREDITS.txt').write_text('Palm tree: Mint, https://mint.gg/free-3d-models/palm-tree (CC0). Street lamp 01: Poly Haven, https://polyhaven.com/a/street_lamp_01 (CC0). Placements are generated, not mapped.\n')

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
    s="import { upgradeGround } from './real-materials.js';\nimport { makeArchitecture } from './architecture.js';\nimport { addUrbanProps } from './urban-props.js';\nimport { makeAssetBuildings } from './asset-buildings.js';\nimport { makeFacadeModules } from './facade-modules.js';\n"+s
    s=s.replace('const group = new THREE.Group();','const group = new THREE.Group();\n  const architecture = makeArchitecture();\n  const facadeModules = makeFacadeModules(group);',1)
    # Regional styles: do not cover Miami towers with European shutters or cloned restaurants.
    s=s.replace('const { style, house, material, pick, shopPick, shop, heritage, wallColour, roofKind, roofColour } = chooseStyle(', 'let { style, house, material, pick, shopPick, shop, heritage, wallColour, roofKind, roofColour } = chooseStyle(',1)
    s=s.replace('    const facade = kit.facade(style, pick, wallColour, material);',"    if(proj.lat0>18 && proj.lat0<32 && proj.lon0>-88 && proj.lon0<-75 && !heritage && !house && style!=='industrial') { if(!/glass|brick|stone/.test(String(b.tags?.['building:material']||''))) {style=eavesH>24 ? (pick<.58?'modern':'concrete') : (pick<.4?'modern':'concrete');material=null;} shop=/retail|commercial|mixed/.test(String(b.tags?.building||b.tags?.usage||'')); }\n    const facade = kit.facade(style, pick, wallColour, material);",1)
    s=s.replace('  const terrain = buildTerrain(', '  const assetBuildings = makeAssetBuildings(group, localRoads, radius);\n  const terrain = buildTerrain(',1)
    # Allocate the limited high-detail mesh budget at the player area first.
    s=s.replace('for (const [bi, b] of buildings.entries()) {','for (const [bi, b] of [...buildings.entries()].map(([i,b])=>[i,b,Math.hypot(...centroid(ringToLocal(b.outer,proj)))]).sort((a,b)=>a[2]-b[2])) {',1)
    marker_asset='    const facade = kit.facade(style, pick, wallColour, material);'
    if marker_asset not in s:raise RuntimeError('Asset hook missing')
    s=s.replace(marker_asset,"    if(assetBuildings.add({ring:outer, holes, height:eavesH, ground:gMin, style, heritage, house, minH})) { footprints.push(outer); kept++; continue; }\n"+marker_asset,1)
    marker2='const shopTile = shopOk && kit.shop(shopPick, GROUND_FLOOR);'
    if marker2 not in s:raise RuntimeError('Facade hook missing')
    s=s.replace(marker2,marker2+'\n    const moduleHeight = !minH && !heritage && !house && !holes.length && eavesH > 5 && style!==\'industrial\' ? facadeModules.add(outer,gMin,top,floorH,pick,style) : 0;\n    if (!moduleHeight) architecture.wall(outer, gMin + (shopOk ? GROUND_FLOOR : 0), top, floorH, facade.bay, style, shopOk);',1)
    s=s.replace('      if (shopOk) {\n        const split = gMin + GROUND_FLOOR;', '      if (moduleHeight && ri===0) {\n        addWalls(ring,base,gMin,gMin,floorH,facade.bay,part(facade.material));\n        if (top > gMin+moduleHeight+.01) addWalls(ring,gMin+moduleHeight,top,gMin+moduleHeight,floorH,facade.bay,part(facade.material),r);\n      } else if (shopOk) {\n        const split = gMin + GROUND_FLOOR;',1)
    s=s.replace('// ---- trees\n','architecture.addTo(group);\n  assetBuildings.finish();\n  facadeModules.finish();\n  // ---- trees\n',1)
    marker='terrain.sink(onRoad, 0.3);'
    if marker not in s:raise RuntimeError('Ground hook missing')
    s=s.replace(marker,marker+"\n  if (!ortho) {\n    const greenAt = polygonIndex((nature?.vegetation || []).map(toLocalPoly).filter(p => p.outer.length >= 3));\n    const mostlyResidential = buildings.filter(b=>b.height<10 || /house|residential|detached|semidetached|apartments/.test(String(b.tags?.building||b.tags?.usage||''))).length > buildings.length*.45;\n    const nearStreet = corridorIndex(localRoads.filter(r=>!r.bridge),r=>roadReach(r,.45));\n    upgradeGround(terrain.mesh, size, (x,n) => !onRoad(x,n) && (greenAt(x,n) || (mostlyResidential && !nearStreet(x,n))));\n  }",1)
    marker3='  return {\n    group,\n    count: kept,'
    if marker3 not in s:raise RuntimeError('Street prop hook missing')
    return s.replace(marker3,"  const noProps = polygonIndex(footprints.map(outer => ({outer, holes: []})));\n  const carriageway = carriagewayIndex(localRoads);\n  addUrbanProps(group, {roads: localRoads, radius, terrainAt, blocked:(x,n)=>noProps(x,n)||!!waterAt(x,n)||carriageway(x,n), lat:proj.lat0, lon:proj.lon0});\n"+marker3,1)
edit('src/mesh.js',mesh)
def app(s):
    s="import { loadRealMaterials, refineScene, setupOutdoorLight } from './real-materials.js';\nimport { loadUrbanProps } from './urban-props.js';\nimport { loadBuildingAssets } from './asset-buildings.js';\nimport { loadFacadeModules } from './facade-modules.js';\n"+s
    s,n=re.subn(r'async function build\(\)\s*\{',lambda m:m.group(0)+'\n  await Promise.all([loadRealMaterials(), loadUrbanProps(), loadBuildingAssets(), loadFacadeModules(), setupOutdoorLight(scene, renderer, sun)]);',s,count=1)
    if n!=1:raise RuntimeError('Build hook missing')
    s,n=re.subn(r'(state\.model\s*=\s*group;)',r'refineScene(group);\n  \1',s,count=1)
    if n!=1:raise RuntimeError('Model hook missing')
    s=s.replace('group.userData = {','group.userData = {\n    ...group.userData,',1)
    s=s.replace('scene.background = new THREE.Color(0xbfd1e5);','scene.background = new THREE.Color(0xbfd1e5);\nscene.fog = new THREE.FogExp2(0xc5d5e0,.0013);',1)
    s=s.replace('0x887563,1.35','0x807d72,.8').replace('0xffefd6, 2.65','0xfff0da, 2.35').replace('toneMappingExposure=1.05','toneMappingExposure=.92')
    s=s.replace('camera, controls, scene, renderer };','camera, controls, scene, renderer, focusShadows };',1)
    s=s.replace('const need = VISIBLE[o.name];',"if (o.name === 'street-props') o.visible = $('genProps').checked;\n    const need = VISIBLE[o.name];",1)
    s=s.replace("'genSidewalks', 'genMarkings'", "'genSidewalks', 'genMarkings', 'genProps'")
    s=s.replace('if (o.material) { o.material.map?.dispose(); o.material.dispose(); }','if (o.material) { for(const m of (Array.isArray(o.material)?o.material:[o.material])) {m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose();} }')
    return s
edit('src/app.js',app)
def html(s):
    for id in []:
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
    s=s.replace('<button id="build"', '<label class="check"><input type="checkbox" id="genProps" checked> 3D street props (estimated placement)</label><button id="build"',1)
    s=s.replace('id="radius" type="range" min="100" max="1000" step="50" value="300"','id="radius" type="range" min="100" max="1000" step="50" value="1000"')
    s=s.replace('Generated details','Optional generated details')
    s=s.replace('Build the 3D map','Build realistic 3D city')
    s=s.replace('<button id="build"', '<p class="realism-credit">Photographic street materials by <a href="https://polyhaven.com/" target="_blank" rel="noopener">Poly Haven (CC0)</a>. Map footprints and height estimates are matched to imported CC0 building models where proportions fit; other buildings use the original generator.</p><button id="build"',1)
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
hd=src/'hd.js'
ht=hd.read_text().replace('if (!p.normal || !mat.map','if (mat.normalMap || !p.normal || !mat.map',1)
hd.write_text(ht)
vendor=web/'vendor.mjs'
v=vendor.read_text()
v=v.replace("export const VENDOR = {","export const VENDOR = {\n  'vendor/three/addons/loaders/GLTFLoader.js': join(nm, 'three/examples/jsm/loaders/GLTFLoader.js'),\n  'vendor/three/addons/loaders/RGBELoader.js': join(nm, 'three/examples/jsm/loaders/RGBELoader.js'),",1)
vendor.write_text(v)
print('Sky and real materials ready.')
print('Realism upgrade prepared.')
