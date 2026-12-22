"""Build ShipporiMinchoB1-{Latin,JP}*.woff2.

The upstream font stops at Latin-1, so accented letters are assembled from its own marks and pen strokes.

    pip install fonttools brotli
    # Regular.ttf and Medium.ttf: google/fonts ofl/shipporiminchob1/ShipporiMinchoB1-*.ttf
    python shippori_latin.py Regular && python shippori_latin.py Medium
"""
import sys,math,unicodedata as U
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.reverseContourPen import ReverseContourPen
W=sys.argv[1]; suf={'Regular':'','Medium':'-Medium'}[W]; B=0 if W=='Regular' else 9
JP=[(0x2E80,0x2FDF),(0x3000,0x30FF),(0x31F0,0x31FF),(0x3400,0x4DBF),(0x4E00,0x9FFF),(0xF900,0xFAFF),(0xFF01,0xFF9F),(0xFFE0,0xFFE6),(0x20000,0x323AF)]
isjp=lambda c: any(a<=c<=b for a,b in JP)
f=TTFont(W+'.ttf'); o=subset.Options(); o.flavor='woff2'; o.hinting=False
o.layout_features=['kern','liga','ccmp','locl','mark','mkmk','calt']
if len(sys.argv)<3:   # compressing the Japanese file is slow; add "latin" to skip it
    s=subset.Subsetter(o); s.populate(unicodes=[c for c in f.getBestCmap() if isjp(c)]); s.subset(f)
    subset.save_font(f,f'ShipporiMinchoB1-JP{suf}.woff2',o)
f=TTFont(W+'.ttf'); o=subset.Options(); o.layout_features=['kern','liga','ccmp','locl','mark','mkmk']; o.hinting=False
s=subset.Subsetter(o); s.populate(unicodes=[c for c in f.getBestCmap() if not isjp(c)]); s.subset(f)
g=f['glyf']; cm=dict(f.getBestCmap()); gs=f.getGlyphSet(); hm=f['hmtx'].metrics; vm=f['vmtx'].metrics
def rec(ch):
    r=DecomposingRecordingPen(gs); gs[cm[ord(ch)]].draw(r); return r.value
def contours(v):
    out=[];cur=[]
    for op in v:
        cur.append(op)
        if op[0] in('closePath','endPath'): out.append(cur);cur=[]
    return out
def ys(c): return [p[1] for _,a in c for p in a if p]
def xs(c): return [p[0] for _,a in c for p in a if p]
def tx(v,sx=1,sy=1,dx=0,dy=0):
    r=RecordingPen(); t=TransformPen(ReverseContourPen(r) if sx*sy<0 else r,(sx,0,0,sy,dx,dy))
    for op,a in v: getattr(t,op)(*a)
    return r.value
def box(v): return min(xs(v)),min(ys(v)),max(xs(v)),max(ys(v))
def at(v,cx=None,bottom=None,top=None,sx=1,sy=1):
    v=tx(v,sx,sy); a,b,c,d=box(v)
    return tx(v,1,1,0 if cx is None else cx-(a+c)/2,(bottom-b if bottom is not None else top-d if top is not None else 0))
def stroke(pts,w,n=9):
    """Tapered pen stroke along a quadratic spline; w = widths, start to end."""
    P=[]
    for i in range(0,len(pts)-2,2):
        for k in range(n+(i+3==len(pts))):
            t=k/n; a,b,c=pts[i:i+3]
            P.append(tuple((1-t)**2*a[j]+2*t*(1-t)*b[j]+t*t*c[j] for j in(0,1)))
    L=[];R=[]
    for i,p in enumerate(P):
        q,r=P[max(i-1,0)],P[min(i+1,len(P)-1)]; dx,dy=r[0]-q[0],r[1]-q[1]; h=math.hypot(dx,dy) or 1
        u=i/(len(P)-1)*(len(w)-1); j=min(int(u),len(w)-2); half=(w[j]+(w[j+1]-w[j])*(u-j))/2
        L.append((p[0]-dy/h*half,p[1]+dx/h*half)); R.append((p[0]+dy/h*half,p[1]-dx/h*half))
    pts=[tuple(map(round,p)) for p in L+R[::-1]]
    area=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(pts,pts[1:]+pts[:1]))
    if area>0: pts=pts[::-1]   # TrueType outer contours run clockwise
    return [('moveTo',(pts[0],))]+[('lineTo',(p,)) for p in pts[1:]]+[('closePath',())]
bar=lambda x0,x1,y,h=0: stroke([(x0,y),((x0+x1)/2,y+4),(x1,y+2)],[34+B,30+B,36+B],4)
circ=rec('ˆ'); dier=contours(rec('¨')); acute=rec('´'); dot=dier[0]
# marks at capital height; lower case sits 246 units lower, as in the font's own á é ü
A={0x301:acute,0x300:rec('`'),0x302:circ,0x303:rec('˜'),0x304:rec('¯'),0x308:rec('¨'),0x30a:rec('˚'),
   0x307:at(dot,300,803),0x30c:tx(circ,1,-1,0,802+961),
   0x306:stroke([(160,945),(180,828),(300,828),(420,828),(440,945)],[30,44+B,58+B,44+B,30]),
   0x311:stroke([(160,815),(180,932),(300,932),(420,932),(440,815)],[30,44+B,58+B,44+B,30]),
   0x30b:at(acute,212,802,sx=.86)+at(acute,392,802,sx=.86),0x30f:at(rec('`'),208,802,sx=.86)+at(rec('`'),388,802,sx=.86),
   0x309:stroke([(238,925),(262,985),(322,962),(392,925),(308,868),(290,850),(292,812)],[44+B,30,50+B,32,26])}
comma=rec(','); per=rec('.')
Z={0x323:at(per,300,top=-85),0x324:at(per,215,top=-85)+at(per,385,top=-85),0x325:at(rec('˚'),300,top=-60,sx=.85,sy=.85),
   0x326:at(comma,300,top=-62,sx=.9,sy=.9),0x327:rec('¸'),0x331:at(rec('¯'),300,top=-95),0x32d:at(circ,300,top=-70,sy=.8),
   0x32e:at(A[0x306],300,top=-70),0x330:at(rec('˜'),300,top=-80),
   0x328:stroke([(330,18),(238,-60),(250,-132),(262,-196),(362,-172)],[22,46+B,62+B,48+B,22])}
low=lambda c: c.islower() and c not in 'bdfhklt'
CX={'a':258,'h':300,'b':300,'d':300,'l':162,'L':200,'k':300,'r':215,'f':215,'t':170,'g':265,'j':140,'i':160,'E':360,'F':340,'T':371,'D':370,'P':310,'R':330,'B':330,'K':390}
def noDot(ch): return [op for c in contours(rec(ch)) if min(ys(c))<550 for op in c]
def draw(base,marks):
    v=noDot(base) if base in 'ij' and any(m in A for m in marks) else rec(base)
    x0,y0,x1,y1=box(v); cx=CX.get(base,(x0+x1)/2); lift=0; prev=None; side=0
    dy=-246 if low(base) else (0 if y1>700 else -40)
    for m in marks:
        if m in A:
            q=A[m]; mx=(box(q)[0]+box(q)[2])/2; sx=.82 if base in 'ijlI' and m in(0x304,0x303,0x306,0x308,0x302,0x30c) else 1
            ddx,ddy=0,lift
            if prev==0x302 and m in(0x301,0x309): ddx,ddy,q=150,62,at(q,mx,802,sx=.8,sy=.8)
            elif prev==0x302 and m==0x300: ddx,ddy,q=-150,62,at(q,mx,802,sx=.8,sy=.8)
            elif prev: q=at(q,mx,802,sx=.86,sy=.8)
            v=v+tx(q,sx,1,cx-mx*sx+ddx,dy+ddy)
            a=box(A[m]); lift+=a[3]-802+22; prev=m
        elif m==0x31b:
            X=x1-(40 if base in 'uU' else 62); Y=(470 if base.islower() else 700)-(0 if base in 'uU' else 60)
            v=v+stroke([(X,Y-8),(X+112,Y+12),(X+100,Y+118)],[26,40+B,62+B])
        elif m==0x328: v=v+tx(Z[m],1,1,(x1-(98 if base in 'aAuUeE' else 0)-300 if base not in 'oOiIqQ' else cx-300+(0 if base in 'iI' else 20)),0)
        elif m==0x326 and base=='g' or (m==0x327 and base=='g'):
            v=v+at(rec('‘'),cx,bottom=560,sx=.95,sy=.9)
        else:
            q=Z[m]
            if m==0x327 and base in 'KkLlNnRrGg': q=Z[0x326]   # Latvian and Livonian use a comma
            ddy=-245 if base in 'pqgj' else 0; bx=(x1-120 if base=='y' else cx)
            v=v+tx(q,1,1,bx-300,ddy)
    return v
new={}
def width(ch): return hm[cm[ord(ch)]][0]
def join(a,b,dx): return a+tx(b,1,1,dx,0)
have=set(cm)
for c in [*range(0xc0,0x250),*range(0x1e00,0x1f00)]:
    if c in have or U.category(chr(c))=='Cn': continue
    d=U.normalize('NFD',chr(c)); base,marks=d[0],[ord(x) for x in d[1:]]
    if marks and ord(base) in have and all(m in A or m in Z or m==0x31b for m in marks):
        if base in 'dtlL' and marks==[0x30c]:
            q=at(rec('’'),None,top=745); a=box(q); x=box(rec(base))[2]
            if base=='L': x-=170
            new[c]=(rec(base)+tx(q,1,1,x+(24 if base!='t' else 6)-a[0],0), width(base)+(0 if base=='L' else 110)); continue
        v=draw(base,marks); new[c]=(v,width(base)+(70 if 0x31b in marks else 0))
new.update({
 0x110:(rec('Ð'),width('Ð')),
 0x253:(rec('b')+stroke([(112,690),(118,800),(222,778)],[56+B,50+B,34]),width('b')),0x257:(rec('d')+stroke([(462,690),(468,800),(572,778)],[56+B,50+B,34]),width('d')+40),0x199:(rec('k')+stroke([(112,690),(118,800),(222,778)],[56+B,50+B,34]),width('k')),
 0x111:(rec('d')+bar(300,585,628),width('d')),0x127:(rec('h')+bar(10,320,610),width('h')),
 0x180:(rec('b')+bar(5,300,610),width('b')),0x126:(rec('H')+bar(18,box(rec('H'))[2]+37,560),width('H')),
 0x142:(rec('l')+stroke([(18,262),(160,372),(302,476)],[26,50+B,26]),width('l')),
 0x141:(rec('L')+stroke([(22,250),(195,362),(372,470)],[26,52+B,26]),width('L')),
 0x167:(rec('t')+bar(18,292,262),width('t')),0x166:(rec('T')+bar(170,574,350),width('T')),
 0x197:(rec('I')+bar(60,348,363),width('I')),0x268:(rec('i')+bar(30,290,240),width('i')),0x131:(rec('ı'),width('ı')),
 0x14b:(rec('n')+stroke([(505,60),(520,-215),(372,-222),(318,-222),(300,-172)],[60+B,58+B,42,40+B,46+B]),width('n')),
 0x14a:(rec('N')+stroke([(712,60),(728,-195),(590,-208),(535,-208),(512,-160)],[44,52+B,42,40+B,50+B]),width('N')),
 0x259:(tx(rec('e'),-1,-1,width('e'),475),width('e')),0x1dd:(tx(rec('e'),-1,-1,width('e'),475),width('e')),
 0x18f:(tx(rec('e'),-1.42,-1.49,width('e')*1.42,714),round(width('e')*1.42)),0x18e:(tx(rec('E'),-1,-1,width('E'),726),width('E')),
 0x254:(tx(rec('c'),-1,-1,width('c'),475),width('c')),0x186:(tx(rec('C'),-1,-1,width('C'),721),width('C')),
 0x190:(at(rec('3'),(box(rec('3'))[0]+box(rec('3'))[2])/2,-14,sx=-1),width('3')),
 0x25b:(at(rec('3'),(box(rec('3'))[0]+box(rec('3'))[2])*.38,-14,sx=-.76,sy=.68),round(width('3')*.76)),
 0x237:(noDot('j'),width('j')),0x138:(at(rec('K'),None,0,sx=.72,sy=.67),round(width('K')*.72)),
 0x140:(join(rec('l'),rec('·'),width('l')-60),width('l')+width('·')-90),0x13f:(join(rec('L'),rec('·'),330),width('L')),
 0x149:(join(rec('’'),rec('n'),width('’')-10),width('’')+width('n')-10),
 0x2bb:(rec('‘'),width('‘')),0x2bc:(rec('’'),width('’')),0x2bf:(rec('‘'),width('‘')),0x2be:(rec('’'),width('’')),
})
for c,p in {0x132:'IJ',0x133:'ij',0x1c4:'DŽ',0x1c5:'Dž',0x1c6:'dž',0x1c7:'LJ',0x1c8:'Lj',0x1c9:'lj',0x1ca:'NJ',0x1cb:'Nj',0x1cc:'nj',0x1f1:'DZ',0x1f2:'Dz',0x1f3:'dz'}.items():
    a,b=p; bv,bw=new[ord(b)] if ord(b) in new else (rec(b),width(b)); new[c]=(join(rec(a),bv,width(a)),width(a)+bw)
# bare combining marks: HarfBuzz composes known pairs and positions the rest by glyph bounds
for m,v in {**A,**Z}.items(): new[m]=(tx(v,1,1,-520 if m in A else -500,-246 if m in A else 0),0)
for c,(v,w) in new.items():
    if c in have: continue
    pen=TTGlyphPen(None)
    for op,a in v: getattr(pen,op)(*a)
    n=f'uni{c:04X}'; g[n]=pen.glyph(); x=g[n]; x.recalcBounds(g); hm[n]=(w,x.xMin); vm[n]=vm[cm[0x6f]]
    for t in f['cmap'].tables:
        if t.isUnicode(): t.cmap[c]=n
if 'GDEF' in f: del f['GDEF']
out=f'ShipporiMinchoB1-Latin{suf}.woff2'; f.flavor='woff2'; f.save(out); print(out,len(f.getGlyphOrder()))
