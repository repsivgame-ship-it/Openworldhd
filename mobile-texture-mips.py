from pathlib import Path
import struct
# Retain the original compressed mip chain, skipping only the oversized top levels.
# No resampling or texture-format changes. Handle BasisLZ image descriptors explicitly.
magic=b'\xabKTX 20\xbb\r\n\x1a\n'
def compact(p,cap=1024):
    b=bytearray(p.read_bytes())
    if b[:12]!=magic or len(b)<104:return None
    fmt,typ,w,h,d,layers,faces,levels,scheme=struct.unpack_from('<9I',b,12)
    if d>1 or layers>1 or faces!=1 or levels<2 or scheme not in (0,1,2,3):return None
    skip=0
    while max(w>>skip,h>>skip)>cap and skip<levels-1:skip+=1
    if not skip:return None
    idx=[struct.unpack_from('<3Q',b,80+24*i) for i in range(levels)]
    keep=idx[skip:]
    if any(off+n>len(b) or off<80+24*levels for off,n,raw in idx):return None
    dfd_off,dfd_len,kvd_off,kvd_len=struct.unpack_from('<4I',b,48)
    sgd_off,sgd_len=struct.unpack_from('<2Q',b,64)
    if scheme==1:
        if sgd_len<20+20*levels or sgd_off+sgd_len>len(b):return None
        a=bytes(b[sgd_off:sgd_off+sgd_len])
        sgd=a[:20]+a[20+20*skip:20+20*levels]+a[20+20*levels:]
        b[sgd_off:sgd_off+len(sgd)]=sgd
        struct.pack_into('<Q',b,72,len(sgd))
        sgd_len=len(sgd)
    struct.pack_into('<II',b,20,max(1,w>>skip),max(1,h>>skip))
    struct.pack_into('<I',b,40,len(keep))
    for i,rec in enumerate(keep):struct.pack_into('<3Q',b,80+24*i,*rec)
    # Repack the kept payloads with conservative 16-byte alignment, retaining metadata.
    end=max(80+24*levels,dfd_off+dfd_len,kvd_off+kvd_len,sgd_off+sgd_len)
    if any(off<end for off,n,raw in idx):return None
    result=bytearray(b[:end])
    for i in reversed(range(len(keep))):
        off,n,raw=keep[i]
        result.extend(bytes((-len(result))%16))
        newoff=len(result);result.extend(b[off:off+n])
        struct.pack_into('<3Q',result,80+24*i,newoff,n,raw)
    if len(result)>=len(b):return None
    p.write_bytes(result)
    return len(b),len(result),skip
root=Path('bistro-site/assets')
before=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
n=0
for p in root.rglob('*.ktx2'):
    result=compact(p)
    if result:n+=1
after=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
print('BISTRO_MOBILE_TEXTURES',n,'before',before,'after',after)
