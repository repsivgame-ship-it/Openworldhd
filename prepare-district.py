from pathlib import Path
import urllib.request, re, json, concurrent.futures, struct, html
out=Path('upstream/apps/web/assets/district')
out.mkdir(parents=True,exist_ok=True)
ua={'User-Agent':'Mozilla/5.0 (compatible; OpenWorldHD asset importer)'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers=ua),timeout=45) as f:return f.read()
models={
 'car-sedan':('silver-sedan-car',None),
 'car-suv':('compact-suv',None),
 'house-florida':('florida-stucco-house',None),
 'house-ranch':('ranch-style-house',None),
 'house-bungalow':('modern-bungalow-house','https://cdn.mint.gg/owned-artifacts/dc9eb91b5df48312d60a1dbd2fb1105a8838f958b7a2be7b038fd2d1ed240b6e'),
 'house-family':('suburban-family-house',None),
 'house-mediterranean':('mediterranean-villa',None),
 'shop-grocery':('corner-grocery-store',None),
 'shop-diner':('fast-food-restaurant',None),
 'shop-retail':('small-retail-shop-building',None),
 'commercial':('modern-commercial-building','https://cdn.mint.gg/owned-artifacts/3094f93bea5b77c8ff2e29b1de8067310a795b3e6d4f00b5cfbdd3475c5809e5'),
 'office':('glass-office-building','https://cdn.mint.gg/owned-artifacts/b294bbcdb08936495831532c20e5e8ac2c2df669aba54d8dca862fe9159e0090'),
 'corner':('city-block-corner-building',None),
 'deco':('art-deco-apartment-building',None),
 'tower':('modern-office-skyscraper',None),
 'cafe':('corner-cafe-building',None),
 'apartments':('realistic-city-building',None),
}
def load(item):
    key,(slug,url)=item
    page='https://mint.gg/free-3d-models/'+slug
    try:
        if not url:
            s=html.unescape(get(page).decode('utf-8','replace')).replace(r'\/','/').replace(r'\"','"')
            matches=re.findall(r'<model-viewer[^>]*\bsrc=["\'](https://cdn\.mint\.gg/owned-artifacts/[a-f0-9]+)["\']',s,re.I)
            if not matches:
                matches=re.findall(r'https://cdn\.mint\.gg/owned-artifacts/[a-f0-9]{64}',s)
            for candidate in dict.fromkeys(matches):
                try:
                    data=get(candidate)
                    if data[:4]==b'glTF':url=candidate;break
                except Exception:pass
            if not url:raise ValueError('No valid GLB URL')
        data=get(url)
        if data[:4]!=b'glTF' or len(data)>25_000_000:raise ValueError('invalid GLB')
        magic,version,length=struct.unpack_from('<4sII',data)
        if version!=2 or length!=len(data):raise ValueError('invalid GLB length')
        (out/(key+'.glb')).write_bytes(data)
        print('DISTRICT_MODEL',key,len(data),flush=True)
        return {'id':key,'file':key+'.glb','source':page,'download':url,'license':'CC0 (as stated on source)','bytes':len(data)}
    except Exception as e:
        print('DISTRICT_MODEL_FAILED',key,str(e),flush=True);return None
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    records=[r for r in pool.map(load,models.items()) if r]
if len(records)<2:raise RuntimeError('At least two independent imported buildings are required')
(out/'manifest.json').write_text(json.dumps(records,indent=2))
# Environment lighting: separate from sky background, optional.
try:
    meta=json.loads(get('https://api.polyhaven.com/files/modern_buildings_2'))
    url=meta['hdri']['1k']['hdr']['url']
    data=get(url)
    if not data.startswith(b'#?'):raise ValueError('not HDR')
    (out/'environment.hdr').write_bytes(data)
    print('DISTRICT_HDRI',len(data))
except Exception as e:print('DISTRICT_HDRI_FAILED',str(e))
