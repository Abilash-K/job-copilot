import unicodedata as u, json
def b36(n):
    s='';d='0123456789abcdefghijklmnopqrstuvwxyz'
    while True:
        s=d[n%36]+s;n//=36
        if not n: return s
def ranges(l):
    r=[]
    for c in l:
        if r and r[-1][1]==c-1: r[-1][1]=c
        else: r.append([c,c])
    return [b36(a)+('' if a==b else '+'+b36(b-a)) for a,b in r]
def chunk(toks,n=88):
    lines=[];cur=''
    for t in toks:
        if cur and len(cur)+len(t)+1>n: lines.append(cur);cur=''
        cur+=(' ' if cur else '')+t
    if cur: lines.append(cur)
    return '\n'.join('  "%s",'%l for l in lines)
cps=[c for c in range(0x110000) if not 0xD800<=c<=0xDFFF]
lossy=[c for c in cps if c>=128 and chr(c).isalpha() and not u.name(chr(c),"LATIN").startswith("LATIN")]
nd=[c for c in cps if u.category(chr(c))=='Nd']
ex=json.load(open('cfex.json'))
cf=[b36(int(k))+':'+'.'.join(b36(ord(ch)) for ch in v) for k,v in ex.items()]
out="const LOSSY_RANGES = [\n"+chunk(ranges(lossy))+"\n].join(\" \");\n\nconst DECIMAL_DIGIT_RANGES = [\n"+chunk(ranges(nd))+"\n].join(\" \");\n\nconst CASEFOLD_EXCEPTIONS = [\n"+chunk(cf)+"\n].join(\" \");\n"
open('tables.ts','w').write(out)
