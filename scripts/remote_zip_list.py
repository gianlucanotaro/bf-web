import re
import sys, io, zipfile, subprocess, collections
class RangeFile(io.RawIOBase):
    def __init__(s, url):
        s.url=url; s.pos=0
        h=subprocess.run(["curl","-sI",url],capture_output=True,text=True).stdout; s.size=int(re.search(r"(?i)content-length: *(\d+)",h).group(1))
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s, off, wh=0):
        s.pos = off if wh==0 else s.pos+off if wh==1 else s.size+off; return s.pos
    def read(s, n=-1):
        if n<0: n=s.size-s.pos
        if n==0 or s.pos>=s.size: return b""
        end=min(s.pos+n, s.size)-1
        d=subprocess.run(["curl","-s","-r",f"{s.pos}-{end}",s.url],capture_output=True).stdout
        s.pos+=len(d); return d
z=zipfile.ZipFile(RangeFile(sys.argv[1]))
infos=z.infolist()
print("entries:", len(infos))
tops=collections.Counter(); sizes=collections.Counter()
for i in infos:
    p=i.filename.split("/"); k="/".join(p[:2]) if len(p)>2 else p[0]
    tops[k]+=1; sizes[k]+=i.file_size
for k,c in sorted(tops.items(), key=lambda x:-sizes[x[0]])[:25]: print(f"{c:7d} files {sizes[k]/1e6:9.1f} MB  {k}")
mst=[i for i in infos if "/mst/" in "/"+i.filename and not i.is_dir()]
print("sample mst:", [ (i.filename, i.file_size) for i in mst[:12]])
