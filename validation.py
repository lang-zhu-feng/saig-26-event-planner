"""Shared validation for uploaded projects, geometry and price sheets."""
from geometry import CAT, D, simple, dist, cross, num, rect
from base import Problem, re
from math import isfinite
from io import StringIO
import csv

class Fields(Problem):
    def __init__(self,fields):
        self.fields=fields
        super().__init__('；'.join(dict.fromkeys(fields.values())),400)

def check(errors):
    if errors:raise Fields(errors)

def string(x,n):
    return isinstance(x,str) and 0<len(x.strip())<=n

def number(x,lo,hi,decimals=3):
    return type(x) in (int,float) and lo<=x<=hi and isfinite(x) and D(str(x)).normalize().as_tuple().exponent>=-decimals

def prices(rates,errors):
    for k,v in CAT.items():
        if not isinstance(rates,dict) or not number(rates.get(k),.01,999999,2):
            errors['rate'+k]=v[0]+'单价须为 0.01–999999 元，最多两位小数'

def read_rates(raw):
    if not string(raw,16384):raise Fields({'priceFile':'请选择 16 KB 以内的 UTF-8 CSV 价格表'})
    out={};bad=[]
    try:lines=list(csv.reader(StringIO(raw.lstrip('\ufeff')),strict=True))
    except csv.Error:raise Fields({'priceFile':'CSV 引号未闭合，请按模板修改'})
    if not lines or [s.strip() for s in lines[0]]!=['物料','单位','单价']:
        raise Fields({'priceFile':'第一行须为 物料,单位,单价，请下载模板'})
    for i,row in enumerate(lines[1:],2):
        if not row:continue
        if len(row)!=3:bad.append(f'第 {i} 行应有三列');continue
        name,unit,rate=[s.strip() for s in row]
        k=next((k for k,v in CAT.items() if name==v[0]),None)
        if not k:bad.append(f'第 {i} 行物料名不在模板中');continue
        if k in out:bad.append(f'第 {i} 行重复填写{name}');continue
        out[k]=None
        if unit!=CAT[k][5]:bad.append(f'第 {i} 行{name}单位应为'+CAT[k][5])
        if not re.fullmatch(r'[0-9]{1,6}(?:\.[0-9]{1,2})?',rate) or not number(float(rate),.01,999999,2):
            bad.append(f'第 {i} 行{name}单价应为 0.01–999999，最多两位小数')
        else:out[k]=float(rate)
    bad.extend('缺少'+v[0] for k,v in CAT.items() if k not in out)
    if bad:raise Fields({'priceFile':'；'.join(bad)})
    return out

def venue(v,errors):
    if v is None:return
    if not isinstance(v,dict) or set(v)-{'address','lat','lon'}:errors['address']='请重新选择公开场地';return
    if not string(v.get('address'),120):errors['address']='请填写 1–120 字公开地点或清空坐标'
    for k,limit,label in [('lat',85,'纬度'),('lon',180,'经度')]:
        if v.get('lat') is None and v.get('lon') is None:break
        if not number(v.get(k),-limit,limit,5):errors[k]=f'{label}应在 −{limit} 至 {limit} 之间，最多 5 位小数'

def intake(a,errors):
    for key,label,size in [('title','活动主题',18),('brief','活动简报',600),('credit','图片来源与授权依据',320),('basis','尺寸依据',100)]:
        if not string(a.get(key),size):errors[key]=f'请填写 1–{size} 字{label}'
    if not number(a.get('metres'),.1,200):errors['metres']='已知长度须为 0.1–200 米，最多三位小数'
    prices(a.get('rates'),errors)
    venue(a.get('venue'),errors)
    if not number(a.get('clearance',.7),.1,10):errors['clearance']='入口单侧净空须为 0.1–10 米，最多三位小数'

def values(a,errors):
    if not isinstance(a,dict):raise Fields({'width':'请先核对简报'})
    if a.get('width') is not None and not number(a['width'],.2,35):errors['width']='背景宽应为 0.2–35 米，最多三位小数'
    for k in ('checks','stalls','signs'):
        if a.get(k) is not None and (type(a[k]) is not int or not 0<=a[k]<=12):errors[k]=CAT[k][0]+'应为 0–12 的整数'
    if not any(a.get(k) for k in ('checks','stalls','signs','width')):errors['width']='至少填写一项非零需求，可填背景宽或物料数量'

def marks(g,errors):
    if not isinstance(g,dict):raise Fields({'map':'请重新导入平面图'})
    if not number(g.get('m'),.1,200):errors['metres']='标尺长度须为 0.1–200 米，最多三位小数'
    if not number(g.get('ratio'),.3,2.5):errors['ratio']='竖向比例须为 0.3–2.5，最多三位小数'
    if not number(g.get('clearance',.7),.1,10):errors['clearance']='入口单侧净空须为 0.1–10 米，最多三位小数'
    issues=[]
    for key,lo,hi,msg in [('ref',2,2,'标尺点选两端'),('border',3,30,'按顺序画 3–30 个边界顶点'),('door',1,10,'标记 1–10 个入口'),('anchors',4,4,'请从左上起顺时针点选四个地面角')]:
        pts=g.get(key)
        if not isinstance(pts,list) or not lo<=len(pts)<=hi or not all(isinstance(p,list) and len(p)==2 and all(number(v,0,1800) for v in p) for p in pts):
            if key=='anchors':errors['image']=msg
            else:issues.append(msg)
        elif key=='ref' and dist(*pts)<=5:issues.append('标尺点距离须大于 5 像素')
        elif key=='border' and not simple(list(map(tuple,pts))):issues.append('边界交叉或顶点重复，请重画')
        elif key=='anchors' and not (all(cross(pts[j-2],pts[j-1],pts[j])>80 for j in range(4)) and pts[0][0]<pts[1][0] and pts[0][1]<pts[3][1]):
            errors['image']='请清除四角，从左上起顺时针重新点选'
    if not isinstance(g.get('blocks'),list) or len(g['blocks'])>32:issues.append('禁摆矩形最多 32 个')
    if issues:errors['map']='，'.join(issues)

def project(p):
    errors={}
    marks(p.get('geo'),errors)
    for k,label,n in [('brief','活动简报',600),('title','活动主题',18),('note','布置建议',500),('basis','尺寸依据',100)]:
        if not string(p.get(k),n):errors['name' if k=='title' else k]=f'请填写 1–{n} 字{label}'
    if p.get('theme') not in ('海蓝','陶红'):errors['theme']='请选择已有配色'
    prices(p.get('rates'),errors)
    venue(p.get('venue'),errors)
    if p.get('budget') is not None and not number(p['budget'],.01,1e9,2):errors['budget']='预算为 0.01–10 亿，最多两位小数，或留空'
    if not isinstance(p.get('items'),list) or not 1<=len(p['items'])<=40:errors['add']='请放置 1 至 40 个点位'
    else:
        for t in p['items']:
            if not isinstance(t,dict) or not isinstance(t.get('id'),str) or not re.fullmatch('P[0-9]{2,4}',t['id']):raise Fields({'add':'请重新排布，点位编号不合法'})
            prefix=t['id']+'.'
            for k,label in [('w','宽'),('h','高'),('d','深')]:
                if not number(t.get(k),.01,80):errors[prefix+k]=t['id']+f' {label}须为 0.01–80 米，最多三位小数'
            for k in ('x','y'):
                if not number(t.get(k),0,160):errors[prefix+k]=t['id']+' '+k.upper()+' 超出边界，坐标须在 0–160 米内，最多三位小数'
            if type(t.get('qty')) is not int or not 1<=t['qty']<=1000:errors[prefix+'qty']=t['id']+' 件数须为 1–1000 的整数'
            if not string(t.get('mat'),50):errors[prefix+'mat']=t['id']+' 请填写 1–50 字材质'
            if type(t.get('angle')) is not int or t['angle'] not in (0,90,180,270):errors[prefix+'angle']=t['id']+' 请选择四个方向之一'
    check(errors)

def collisions(room,items):
    errors={}
    for i,t in enumerate(items):
        x,y,w,h=rect(t)
        msg=room.reason((x,y,w,h),items[:i])
        if not msg:continue
        limits=f'外框 X 0–{max(0,room.w-w):.3f}，Y 0–{max(0,room.h-h):.3f} 米，另避开禁区和入口'
        if w>room.w or h>room.h:limits=f'请将占地缩小至 {room.w:g} × {room.h:g} 米以内'
        k='y' if y+h>room.h else 'x'
        errors[t['id']+'.'+k]=t['id']+' '+msg+'。'+limits
        if y+h>room.h and x+w>room.w:errors[t['id']+'.x']=errors[t['id']+'.y']
    check(errors)

