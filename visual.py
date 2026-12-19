from geometry import *
from PIL import Image,ImageDraw,ImageFont,ImageOps,ImageFilter,PngImagePlugin
from functools import lru_cache
from io import BytesIO,StringIO
import base64,html,csv,zipfile
SOURCE=[
 'Erik Drost · Cleveland Convention Center · CC BY 2.0 · 缩放、加绘示意\nhttps://commons.wikimedia.org/wiki/File:Empty_convention_center.jpg\nhttps://creativecommons.org/licenses/by/2.0/',
 'Cory Doctorow · Morial Convention Center, New Orleans · CC BY-SA 2.0 · 缩放与加绘，衍生效果图同许可\nhttps://commons.wikimedia.org/wiki/File:Empty_exhibits_hall,_ALA_Liblearnx,_convention_center,_warehouse_district,_New_Orleans,_Louisiana,_USA.jpg\nhttps://creativecommons.org/licenses/by-sa/2.0/']
@lru_cache(64)
def font(size=24,bold=False):
    name=('msyhbd.ttc' if bold else 'msyh.ttc') if os.name=='nt' else '/usr/share/fonts/opentype/noto/NotoSansCJK-'+('Bold' if bold else 'Regular')+'.ttc'
    return ImageFont.truetype(os.getenv('FONT_BOLD' if bold else 'FONT_REGULAR',name),int(size),index=0 if os.name=='nt' or os.getenv('FONT_BOLD' if bold else 'FONT_REGULAR') else 2)
def label(d,pt,s,color='white',size=20,bold=False,anchor='mm',width=0):
    while width and d.textlength(s,font(size,bold))>width and size>9:size-=1
    d.text(pt,s,color,font(size,bold),anchor=anchor)
def enc(im,jpg=False,credit=''):
    b=BytesIO()
    if jpg:im.convert('RGB').save(b,'JPEG',quality=92)
    else:
        meta=PngImagePlugin.PngInfo()
        if credit:
            meta.add_itxt('Description','布置示意 · AI 辅助生成 · '+credit)
            meta.add_itxt('AIGC',pack(dict(Label='1',ContentProducer='SAIG 26',ProduceID=hashlib.sha256(im.tobytes()).hexdigest()[:20],ReservedCode1='',ContentPropagator='',PropagateID='',ReservedCode2='')))
        im.save(b,'PNG',pnginfo=meta)
    return b.getvalue()
def b64(raw):return base64.b64encode(raw).decode('ascii')
def uri(raw):return 'data:image/'+('png' if raw.startswith(b'\x89') else 'jpeg')+';base64,'+b64(raw)
def openpic(raw):
    try:
        im=Image.open(BytesIO(raw));need(im.format in ['JPEG','PNG'] and im.width*im.height<=16000000 and min(im.size)>=300,'请上传宽高至少 300 像素、最多 1600 万像素的 PNG 或 JPG')
        im=ImageOps.exif_transpose(im);im.thumbnail((1800,1500))
        need(min(im.size)>=300,'图片过窄，缩放到 1800 × 1500 像素以内后短边应至少为 300 像素，请裁剪长边')
        out=Image.new('RGB',im.size,'white')
        if 'A' in im.getbands():out.paste(im,mask=im.getchannel('A'))
        else:out.paste(im)
        return out
    except (OSError,Image.DecompressionBombError):raise Problem('图片损坏或过大，请换图')
def example(i):
    need(i in [1,2])
    w,h=(18,10) if i==1 else (16,12)
    box=corners((0,0,w,h));g=lambda x,y:[int(100+60*x),int(110+60*y)]
    im=Image.new('RGB',(w*60+200,h*60+210),'#f8f9fc');d=ImageDraw.Draw(im)
    border=box if i==1 else [(0,0),(16,0),(16,12),(4,12),(4,9),(0,9)]
    door=[(9,10)] if i==1 else [(9,12),(16,7)]
    blocks=[[(15.5,0),(18,10)]] if i==1 else [[(7.4,4.8),(8.6,6)],[(10,10),(14,12)]]
    poly=[g(*a) for a in border]
    d.polygon(poly,'white')
    for x in range(w+1):d.line([g(x,0),g(x,h)],'#dee4eb',1)
    for y in range(h+1):d.line([g(0,y),g(w,y)],'#dee4eb',1)
    d.line(poly+poly[:1],'#384862',4)
    label(d,(98,36),('A    ·    长厅' if i==1 else 'B    ·    折角厅')+'     /     自绘模拟平面   ·   1 米网格   ·   现场待测','#25344b',23,True,'lm')
    for x,y in door:
        xx,yy=g(x,y);d.ellipse((xx-10,yy-10,xx+10,yy+10),'#0a8a78');label(d,(xx+20,yy+25),'入口','#087665',18)
    for a,b in blocks:
        x,y=g(*a);u,v=g(*b);d.rectangle((x,y,u,v),'#ffe6e2','#bd5b45',2)
        label(d,((x+u)/2,(y+v)/2),'通道' if i==1 else ('柱' if u-x<110 else '留空'),'#933524',18)
    label(d,(im.width//2,80),f'←     {w} m     →','#3d5676')
    label(d,(49,im.height//2),f'{h} m','#3d5676')
    label(d,(im.width-92,im.height-34),'▲ 北     ·     方案推演，非实测','#56667f',18,False,'rm')
    pic=(ROOT/'samples'/f'{i}.jpg').read_bytes();img=openpic(pic)
    a=[(.27,.62),(.70,.62),(.88,.97),(.13,.97)] if i==1 else [(.25,.50),(.585,.50),(.628,.807),(.451,.807)]
    if i==2:a=[(.26,.505),(.538,.505),(.663,.77),(.398,.77)]
    geo=dict(border=poly,m=w,ref=poly[:2],door=[g(*p) for p in door],blocks=[[g(*p),g(*q)] for p,q in blocks],anchors=[[round(x*img.width),round(y*img.height)] for x,y in a],ratio=1.15 if i==1 else 1.1)
    return enc(im),pic,geo
def location_strip(im,p):
    venue=p.get('venue')
    if not venue:return im
    address=venue['address'].strip()
    address=address if len(address)<=33 else address[:32]+'…'
    coord='' if venue.get('lat') is None else f"    WGS84 {venue['lat']:.5f}, {venue['lon']:.5f}"
    out=Image.new('RGB',(im.width,im.height+58),'#12384d')
    out.paste(im)
    label(ImageDraw.Draw(out),(18,im.height+29),'活动地点    '+address+coord,'#f1f8fa',20,False,'lm',im.width-36)
    return out
def draw_plan(plan,r,p,version):
    img=plan.copy();d=ImageDraw.Draw(img,'RGBA')
    d.line([r.px(*q) for q in r.poly+[r.poly[0]]],'#172a48',4)
    for v in r.blocks:
        d.polygon([r.px(*q) for q in corners(v)],(217,63,34,45),'#ba3419',3)
    for region in r.exits():
        d.polygon([r.px(*pt) for pt in corners(region)],(14,130,108,42),'#078573',2)
    for x,y in r.door:
        a,b=r.px(x,y);d.ellipse((a-10,b-10,a+10,b+10),'#008572','white',3)
    for it in p['items']:
        x,y,w,h=rect(it);a,b=r.px(x,y);u,v=r.px(x+w,y+h);color=CAT[it['k']][-1]
        d.rounded_rectangle((a,b,u,v),3,color)
        s=it['id']+' '+str(it['w'])+'m'
        if u-a<82 or v-b<21:
            d.rounded_rectangle((a-2,b-25,a+82,b),4,color)
            label(d,(a+40,b-12),s,'white',15,True,width=78)
        else:label(d,((u+a)/2,(v+b)/2),s,'white',17,True,width=u-a-4)
    footer=Image.new('RGB',(img.width,img.height+103),'#152d49');footer.paste(img)
    d=ImageDraw.Draw(footer)
    label(d,(28,img.height+27),f'{p["title"]}    ·    {version}    /    {r.w:g} × {r.h:g} m    /    绿框为入口净空，红区禁摆    ·    AI 辅助生成',size=20,anchor='lm',width=img.width-54)
    s=img.width/4.2
    for j,v in enumerate(CAT.values()):
        x=27+j*s;y=img.height+71
        d.ellipse((x,y-9,x+18,y+9),v[-1],'white')
        label(d,(x+30,y),v[0],size=19,anchor='lm')
    return location_strip(footer,p)
def artwork(it,p):
    k=it['k'];w=700;h=max(220,min(1100,int(w*it['h']/it['w'])))
    dark,accent,ivory=('#123f57','#efad5d','#fcf0cd') if p['theme']=='海蓝' else ('#813528','#ec9653','#fff1cd')
    img=Image.new('RGB',(w,h),dark);d=ImageDraw.Draw(img)
    if k=='wall':
        for l in range(5):
            y=h*.88+l*23
            d.ellipse((-160,y-44,530,y+240),['#cb7548',accent,ivory,accent,dark][l])
        d.ellipse((544,h*.12,624,h*.12+80),accent)
        for a in range(5):d.arc((385+a*14,h*.22,900,h*1.7),160,296,ivory,3)
        label(d,(45,h*.18),'W E L C O M E',accent,21,True,'lm')
        label(d,(45,h*.45),p['title'],ivory,min(92,h*.26),True,'lm',475)
        label(d,(48,h*.68),it['id']+'     活 动 主 会 场',ivory,25,False,'lm')
    elif k=='stalls':
        d.rectangle((0,0,w,h),ivory)
        d.rectangle((28,28,w-28,h-28),dark)
        d.rectangle((54,h*.36,w-54,h*.78),ivory)
        for j in range(10):
            x=j*70;d.rectangle((x,h*.26,x+70,h*.36),accent if j%2 else ivory)
        label(d,(350,h*.15),'市集  /  '+it['id'],ivory,80,True)
        label(d,(350,h*.56),p['title'],dark,68,True,width=540)
        label(d,(350,h*.87),'M A R K E T',accent,32,True)
    elif k=='checks':
        d.rectangle((0,0,w,25),accent)
        label(d,(350,h*.42),'活动签到',ivory,102,True)
        label(d,(350,h*.76),it['id']+'    /    W E L C O M E',accent,36,True)
    else:
        d.rectangle((0,0,w,h),accent);label(d,(350,h*.17),it['id'],dark,98,True)
        label(d,(350,h*.46),'主会场',dark,177,True)
        label(d,(350,h*.74),'↑',dark,278,True)
    return img
def draw_photo(photo,r,p,version):
    out=photo.copy()
    mask=Image.new('L',out.size);d=ImageDraw.Draw(mask)
    for t in p['items']:
        d.polygon([r.proj(x+.24,y+.16) for x,y in corners(rect(t))],115)
    out.paste((24,17,22),(0,0,*out.size),mask.filter(ImageFilter.GaussianBlur(10)))
    for t in sorted(p['items'],key=lambda i:sum(rect(i)[1::2])):
        k=t['k'];z=t['h'];base=corners(rect(t))
        # Use near-facing edge for the printable face. Rotation swaps width/depth.
        j={0:3,90:0,180:1,270:2}[t['angle']]
        ua,ub=base[j],base[(j-1)%4]
        backA,backB=base[(j+1)%4],base[(j+2)%4]
        tl,tr,br,bl=[r.proj(*xy,zz) for xy,zz in [(ua,z),(ub,z),(ub,0),(ua,0)]]
        top=[r.proj(*xy,z) for xy in base]
        d=ImageDraw.Draw(out)
        d.polygon(top+[r.proj(*xy) for xy in reversed(base)],'#88634a')
        for a,b in [(ua,backA),(ub,backB)]:
            d.polygon([r.proj(*a),r.proj(*b),r.proj(*b,z),r.proj(*a,z)],'#604c40')
        d.polygon(top,'#d1ad81','#f0d5b4')
        pos=[tl,tr,br,bl]
        if cross(tl,tr,br)<4:continue
        card=artwork(t,p)
        m=project(pos,corners((0,0,*card.size)))
        layer=card.convert('RGBA').transform(out.size,Image.Transform.PERSPECTIVE,m.ravel()[:8],Image.Resampling.BICUBIC)
        clip=Image.new('L',out.size);ImageDraw.Draw(clip).polygon(pos,255)
        out.paste(layer,(0,0),clip)
    d=ImageDraw.Draw(out,'RGBA')
    if photo.width>=1000:
        for t in p['items']:
            x,y,w,h=rect(t);u,v=r.proj(x+w/2,y+h,t['h'])
            sign=-1 if x+w/2 < r.w/2 else 1
            tx,ty=u+sign*min(170,photo.width*.107),v-19
            if not (58<tx<photo.width-58 and 135<ty<photo.height-70):continue
            d.line((u,v-4,tx,ty),fill='#fff6e4',width=2)
            d.ellipse((u-4,v-8,u+4,v),'#fff6e4')
            d.rounded_rectangle((tx-32,ty-17,tx+32,ty+17),6,(14,32,55,214),'#fff2d5')
            label(d,(tx,ty-1),t['id'],'white',19,True)
    size=max(17,int(out.width*.024))
    d.rectangle((0,0,out.width,2.7*size),(9,22,39,213))
    label(d,(size,1.32*size),p['title']+'    /    '+version,'white',size,True,'lm',out.width*.48)
    label(d,(out.width-size,1.32*size),'布置示意 · AI 辅助生成','#ffe1a1',size,True,'rm',out.width*.44)
    d.rectangle((0,out.height-size*1.65,out.width,out.height),(9,22,39,206))
    label(d,(size,out.height-size*.83),' '.join(p['source'].split(' · ')[0].splitlines())+'   /   '+('CC BY-SA 2.0   /   ' if 'Cory Doctorow' in p['source'] else 'CC BY 2.0   /   ' if 'Erik Drost' in p['source'] else '')+'合成视图，尺寸及搭建条件待现场确认','#ffffff',size*.57,False,'lm',out.width*.93)
    return location_strip(out,p)
@lru_cache(1)
def covers():
    cards=[]
    for i in (1,2):
        im=openpic((ROOT/'samples'/f'{i}.jpg').read_bytes())
        im.thumbnail((750,480))
        cards.append(uri(enc(im,True)))
    return cards

def concept(p):
    by={k:[t['id'] for t in p['items'] if t['k']==k] for k in CAT}
    hints={'checks':'从入口引至签到区，排队朝场内延伸','signs':'沿动线确认导视朝向，避免遮挡视线','stalls':'依次参观展位，复核展位间净距','wall':'以主题背景收束视线，预留合影距离'}
    return [f"{'、'.join(by[k])}　{v}" for k,v in hints.items() if by[k]]

def specification(p):
    result=[]
    for key in CAT:
        items=[i for i in p['items'] if i['k']==key]
        if not items:continue
        if key=='wall':
            result.extend(f"{i['id']} 背景宽 {i['w']:g} 米" for i in items)
        else:result.append(f"{CAT[key][0]} {len(items)} 处")
    return '，'.join(result)
def archive(p,r,calc,plan,pic,v):
    t=BytesIO();esc=html.escape
    with zipfile.ZipFile(t,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('01-点位图.png',plan);z.writestr('02-现场效果示意.png',pic)
        dark='#123f57' if p['theme']=='海蓝' else '#813528'
        head="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>布置方案</title>
<style>body{font:16px/1.7 "Microsoft YaHei UI",sans-serif;color:#172d45;max-width:1040px;margin:3% auto;padding:0 18px;overflow-wrap:anywhere}img,table{width:100%}img{border-radius:10px}table{border-collapse:collapse}div{overflow:auto}td,th{padding:9px;text-align:left;border-bottom:1px solid #ccd6dd;white-space:nowrap}th{background:#edf4f7}article{background:var(--tone);padding:22px;color:white;border-radius:10px}article h1{margin:0;font-size:clamp(22px,4vw,34px)}h2,a{color:var(--tone)}nav{display:flex;gap:14px;flex-wrap:wrap;margin:18px 0}small{font-size:13px}h2{margin:1.4em 0 .6em}li{margin:6px 0}aside{padding:16px;background:#f6f0e4;color:#483d2a}@media screen and (max-width:680px){body{padding:0 10px;font-size:15px}nav{gap:11px;font-size:14px}article{padding:16px}table,tbody,tr,td{display:block}tr{margin:10px 0;border:1px solid #dce5eb;padding:7px 12px;border-radius:10px}tr:first-child,td:empty{display:none}td{white-space:normal;display:flex;gap:8px;justify-content:space-between;padding:5px 0;text-align:right}td:before{content:attr(data-label);color:#52677b;font-size:13px;text-align:left}td:first-child,td:last-child{font-weight:bold;color:var(--tone)}td:last-child{border:none}small{font-size:12px}}@media screen and (prefers-color-scheme:dark){body{background:#132330;color:#e8f1f6;color-scheme:dark}h2,a,td:first-child,td:last-child{color:#91dcd4}th,aside{background:#223b49;color:#f2f7fb}td:before{color:#bdccd5}td,th,tr{border-color:#49616d}}@media print{td,th{white-space:normal;font-size:11px;padding:4px}article{color:black}nav{display:none}div{overflow:visible}h2{break-after:avoid}}</style>"""
        head+=f'<body style="--tone:{dark}"><article>空间提案　/　{v}　·　{esc(p["theme"])}<h1>{esc(p["title"])}</h1>{r.w:g} × {r.h:g} m 外框　·　{len(p["items"])} 个点位　·　物料合计 ¥{calc["total"]}</article>'
        venue=p.get('venue')
        if venue:
            point='' if venue.get('lat') is None else f"　·　WGS84 纬度 {venue['lat']:.5f}，经度 {venue['lon']:.5f}"
            head+='<p>公开活动地点　'+esc(venue['address'])+point+'</p>'
        head+=f'<p>室内标尺 {r.scale:.3f} px/m　·　入口四周各留 {r.clearance:g} m 方形净空，搭建前按现场要求复核。</p>'
        desc='<aside>本版采用　'+esc(specification(p))+'<br>尺寸依据　'+esc(p['basis'])+'</aside><details><summary>查看最初需求（可能与本版不同）</summary>'+esc(p['brief'])+'</details><p>'+esc(p['note'])+'</p><p>由绿点入场，按点位编号布置。保留红色区域，安装后核对通道和视线。坐标以场地边界外包矩形左上角为原点，向右、向下为正。按宽、高、深展开，同点多件为同规格备件。仅供设计沟通，安全条件待现场确认。</p>'
        def tab(body):return '<div><table>'+''.join('<tr>'+''.join(f'<{tag} data-label="{esc(str(body[0][i]))}">{esc(str(c))}</{tag}>' for i,c in enumerate(row))+'</tr>' for row,tag in zip(body,['th']+['td']*len(body)))+'</table></div>'
        coords=[['点位','物料','X 米','Y 米','宽 × 高 × 深 / mm','朝向 °']]+[[a['id'],b['name'],a['x'],a['y'],b['dims'],a['angle']] for a,b in zip(p['items'],calc['lines'])]
        contents=head+'<nav><a href="#look">效果示意</a><a href="#plan">布置点位</a><a href="#03">物料清单</a><a href="#04">分项报价</a></nav>'
        contents+=f'<img id="look" alt="02-现场效果示意.png · AI 辅助生成" src="{uri(pic)}"><small>{esc(p["source"])}</small><h2>入场与参观建议</h2>'
        contents+='<ol>'+''.join('<li>'+esc(t)+'</li>' for t in concept(p))+'</ol>'+desc
        contents+=f'<h2 id="plan">布置点位</h2><p>{r.scale:.3f} 像素/米　·　{esc(p["basis"])}　·　AI 辅助生成</p><img alt="01-点位图.png" src="{uri(plan)}">'+tab(coords)
        for label0,heads,fields in [('03-物料清单',['点位','物料','材质','宽 × 高 × 深 / mm','件数'],'id name mat dims qty'),('04-分项报价',['点位','物料','计价量','单位','单价 / 元','金额 / 元'],'id name amount unit price cost')]:
            lines=[heads]+[[row[a] for a in fields.split()] for row in calc['lines']]
            if label0.startswith('04'):lines.append(['合计','','','','',calc['total']])
            contents+='<h2 id="'+label0[:2]+'">'+label0[3:]+'</h2>'+tab(lines)
            z.writestr(label0+'.html',head+'<h2>'+label0[3:]+'</h2>'+tab(lines)+'<p>按设计师确认的参考价，以元计价，逐项四舍五入至分。仅含列明物料，不含运输及现场施工。</p>')
            b=StringIO();wr=csv.writer(b);wr.writerow([v,label0])
            for row in lines:wr.writerow(["'"+str(val) if str(val).lstrip().startswith(('=','+','-','@')) else val for val in row])
            z.writestr(label0+'.csv',b.getvalue().encode('utf-8-sig'))
        contents+='<aside>背景以宽 × 高 × 件数计平方米，其他物料按件计。仅含列明物料，单项四舍五入到分，不含运输及施工。请按编号核对位置、数量及单价后反馈。示意图中的竖向比例为估算。</aside></body></html>'
        z.writestr('01-布置方案.html',contents)
        z.writestr('照片来源与授权.txt',p['source'])
    return t.getvalue()
