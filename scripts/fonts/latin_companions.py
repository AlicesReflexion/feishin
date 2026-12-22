"""Build the Latin companions for Noto Serif JP and the locally installed Rangai.

    pip install fonttools brotli
    # SourceSerif4.ttf: google/fonts ofl/sourceserif4 (variable)    Playpen.ttf: ofl/playpensans (variable)
    python latin_companions.py serif   # NotoSerifJP-LatinExt.woff2
    python latin_companions.py hand    # PlaypenSans-Slanted.woff2
"""
import sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.varLib import instancer
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
ext=[*range(0x100,0x250),0x259,0x254,0x25b,0x253,0x257,0x199,0x2bb,0x2bc,0x2be,0x2bf,*range(0x1e00,0x1f00)]
def sub(f,u,out):
    o=subset.Options(); o.flavor='woff2'; o.hinting=False; o.layout_features=['kern','ccmp','mark','mkmk','locl']
    s=subset.Subsetter(o); s.populate(unicodes=u); s.subset(f); subset.save_font(f,out,o)
if sys.argv[1]=='serif':
    f=instancer.instantiateVariableFont(TTFont('SourceSerif4.ttf'),{'opsz':20,'wght':(200,380,900)})
    # relabel weights so stems match Noto Serif JP at 107%: 400>380, 500>440, 600>520, 700>620
    from fontTools.varLib.models import piecewiseLinearMap
    ax=f['fvar'].axes[0]; old=f['avar'].segments['wght'] if 'avar' in f else {-1:-1,0:0,1:1}
    f['avar'].segments['wght']={-1.0:-1.0,0.0:0.0,**{(u-400)/500:round(piecewiseLinearMap((d-380)/520,old),4) for u,d in ((500,440),(600,520),(700,620))},1.0:1.0}
    ax.defaultValue=400
    for r in list(f['name'].names):
        if r.nameID in (1,3,4,6,16): f['name'].setName('SerifJPLatinExt' if r.nameID in(3,6) else 'Serif JP Latin Ext',r.nameID,r.platformID,r.platEncID,r.langID)
    if 'STAT' in f: del f['STAT']
    sub(f,ext,'NotoSerifJP-LatinExt.woff2')
    print([r.toUnicode()[:160] for r in f['name'].names if r.nameID==0])
else:
    w,skew,sx,sy=180,.2,1.02,.87
    f=TTFont('Playpen.ttf'); print([r.toUnicode()[:160] for r in f['name'].names if r.nameID==0])
    f=instancer.instantiateVariableFont(f,{'wght':w}); 
    o=subset.Options(); o.layout_features=[]; o.hinting=False; s=subset.Subsetter(o); s.populate(unicodes=[*range(0x20,0x7f),*range(0xa0,0x100),*range(0x2010,0x2027),0x20ac,*ext]); s.subset(f)
    gs=f.getGlyphSet(); new={}
    for n in f.getGlyphOrder():
        r=DecomposingRecordingPen(gs); gs[n].draw(r); p=TTGlyphPen(None); t=TransformPen(p,(sx,0,skew,sy,-30,0))
        for op,a in r.value: getattr(t,op)(*a)
        new[n]=p.glyph()
    for n,x in new.items():
        f['glyf'][n]=x; x.recalcBounds(f['glyf']); a,_=f['hmtx'][n]; f['hmtx'][n]=(round(a*sx),getattr(x,'xMin',0))
    f.flavor='woff2'; f.save('PlaypenSans-Slanted.woff2')
