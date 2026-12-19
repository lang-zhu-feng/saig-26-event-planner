from base import *
from decimal import Decimal as D,ROUND_HALF_UP
from math import hypot,isfinite,ceil
from itertools import combinations
import numpy as np
CAT={'wall':['主题背景','哑光喷绘与桁架',4,2.5,.45,'㎡',80,'#214d84'],
     'checks':['签到台','木构覆膜',1.8,1,.7,'件',280,'#087e71'],
     'stalls':['展位','木框、帆布及台面',2,2.2,1.4,'件',450,'#a75232'],
     'signs':['导视牌','铝架与展板',.7,1.6,.4,'件',130,'#6a509c']}
def num(x,lo=0,hi=1000,msg='尺寸或位置超出范围，请核对单位'):
    need(type(x) in (int,float) and isfinite(x) and lo<=x<=hi,msg)
    return float(x)
def dist(p,q):return hypot(p[0]-q[0],p[1]-q[1])
def cross(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def edges(poly):return list(zip(poly,poly[1:]+poly[:1]))
def hit(a,b,c,d):
    return cross(a,b,c)*cross(a,b,d)<-1e-10 and cross(c,d,a)*cross(c,d,b)<-1e-10
def simple(poly):
    # Adjacent edges may share their endpoint, but cannot double back.
    if len(set(poly))!=len(poly):return False
    for i,(a,b) in enumerate(edges(poly)):
        for j,p in enumerate(poly):
            if j in (i,(i+1)%len(poly)):continue
            if abs(cross(a,b,p))<1e-7 and all(min(a[k],b[k])<=p[k]<=max(a[k],b[k]) for k in (0,1)):return False
    return not any(hit(*a,*b) for a,b in combinations(edges(poly),2))
def inside(p,poly):
    x,y=p;odd=False
    for a,b in edges(poly):
        if abs(cross(a,b,p))<1e-7 and all(min(a[i],b[i])-1e-7<=p[i]<=max(a[i],b[i])+1e-7 for i in [0,1]):return True
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:odd=not odd
    return odd
def corners(r):
    x,y,w,h=r
    return [(x,y),(x+w,y),(x+w,y+h),(x,y+h)]
def overlap(a,b):
    return all(max(a[i],b[i])+1e-7<min(a[i]+a[i+2],b[i]+b[i+2]) for i in (0,1))
def rect(it):
    w,h=it['w'],it['d']
    if it['angle']%180:w,h=h,w
    return (it['x'],it['y'],w,h)
def project(src,dst):
    A=[];b=[]
    for (x,y),(u,v) in zip(src,dst):
        A.extend([[x,y,1,0,0,0,-x*u,-y*u],[0,0,0,x,y,1,-x*v,-y*v]]);b.extend([u,v])
    try:return np.append(np.linalg.solve(A,b),1).reshape(3,3)
    except np.linalg.LinAlgError:raise Problem('四点不能共线，请重新标定')
class Room:
    def __init__(self,p,plan,photo):
        def pts(a,img,minn,maxn):
            need(minn<=len(a)<=maxn,'请补齐标尺、边界、入口和照片四角')
            return [(num(x,0,img.width),num(y,0,img.height)) for x,y in a]
        ref=pts(p['ref'],plan,2,2)
        need(dist(*ref)>5,'标尺两点过近')
        self.scale=dist(*ref)/num(p['m'],.1,200,'请提供已知长度，单位为米')
        b=pts(p['border'],plan,3,30)
        need(all(dist(a,c)>1 for a,c in edges(b)) and simple(b),'边界交叉或顶点重复，请重画')
        self.x0=min(x for x,y in b);self.y0=min(y for x,y in b)
        self.poly=[self.m(*a) for a in b]
        self.w=max(x for x,y in self.poly);self.h=max(y for x,y in self.poly)
        need(1<self.w<=160 and 1<self.h<=160,'请检查平面标尺和边界，支持 1 至 160 米')
        self.clearance=num(p.get('clearance',.7),.1,10,'入口单侧净空须为 0.1–10 米')
        self.door=[self.m(*a) for a in pts(p['door'],plan,1,10)]
        need(all(inside(q,self.poly) for q in self.door),'请把入口标注在边界上或内部')
        self.blocks=[]
        for z in p['blocks']:
            (x,y),(u,v)=[self.m(*a) for a in pts(z,plan,2,2)]
            need(abs(x-u)>.001 and abs(y-v)>.001,'禁摆区不能为零面积，请标出矩形对角')
            self.blocks.append((min(x,u),min(y,v),abs(x-u),abs(y-v)))
        need(len(self.blocks)<=32)
        a=pts(p['anchors'],photo,4,4)
        need(all(cross(a[j-2],a[j-1],a[j])>80 for j in range(4)) and a[0][0]<a[1][0] and a[0][1]<a[3][1],'照片从左上开始顺时针标出地面四角')
        self.matrix=project(corners((0,0,self.w,self.h)),a)
        self.ratio=num(p['ratio'],.3,2.5,'竖向比例需在 0.3 到 2.5 之间')
    def m(self,x,y):return ((x-self.x0)/self.scale,(y-self.y0)/self.scale)
    def px(self,x,y):return (self.x0+x*self.scale,self.y0+y*self.scale)
    def proj(self,x,y,z=0):
        def tr(xx):
            u,v,w=self.matrix@[xx,y,1]
            return (u/w,v/w)
        a=tr(x)
        return (a[0],a[1]-z*dist(a,tr(x+.01))*100*self.ratio)
    def exits(self):
        m=self.clearance
        return [(x-m,y-m,2*m,2*m) for x,y in self.door]
    def reason(self,r,earlier):
        c=corners(r)
        if (not inside((r[0]+r[2]/2,r[1]+r[3]/2),self.poly) or not all(inside(p,self.poly) for p in c) or any(hit(*a,*b) for a in edges(c) for b in edges(self.poly)) or
            any(r[0]<x<r[0]+r[2] and r[1]<y<r[1]+r[3] for x,y in self.poly)):return '超出边界或进入凹角，请往场内移'
        if any(overlap(z,r) for z in self.blocks):return '占用通道或柱区，请避开红色区域'
        if any(overlap(d,r) for d in self.exits()):return f'堵住入口，需留出入口单侧 {self.clearance:g} 米净空'
        for it in earlier:
            if overlap(rect(it),r):return '与 '+it['id']+' 重叠，请移位'
    def suggest(self,p,code):
        pts=p['items']
        selected=next((t for t in pts if t['id']==code),None)
        need(selected,'请先选中需要移位的点位')
        x,y,w,h=rect(selected)
        for a in (x,y,w,h):num(a,-200,200)
        need(0<w<=self.w and 0<h<=self.h,'尺寸超出场地，请先缩小物料')
        rest=[i for i in pts if i is not selected]
        obstacles=self.blocks+[rect(i) for i in rest]+self.exits()
        xs={x,0,self.w-w};ys={y,0,self.h-h}
        for u,v,a,b in obstacles:
            xs.update([u-w,u+a]);ys.update([v-h,v+b])
        for u,v in self.poly:
            xs.update([u,u-w]);ys.update([v,v-h])
        choices={(round(a,3),round(b,3)) for a in xs for b in ys if 0<=a<=self.w-w and 0<=b<=self.h-h}
        choices.update((round(i*(self.w-w)/40,3),round(j*(self.h-h)/40,3)) for i in range(41) for j in range(41))
        for a,b in sorted(choices,key=lambda pair:(dist(pair,(x,y)),pair)):
            if not self.reason((a,b,w,h),rest):return dict(x=a,y=b)
        raise Problem('未找到可用位置，请减小尺寸或调整其他点位')
    def layout(self,values):
        out=[];w,h=self.w,self.h
        for k in CAT:
            name,mat,W,H,L,unit,rate,col=CAT[k]
            if k=='wall' and values.get('width') is not None:W=num(values['width'],.2,35)
            n=1 if k=='wall' and values.get('width') else integer(values.get(k) or 0,0,12)
            for j in range(n):
                if k=='wall':a,b=(w-W)/2,.7
                if k=='checks':a,b=self.door[j%len(self.door)];a=a-W-1;b=b-L-1
                if k=='stalls':a,b=w*.24+(j%2)*w*.34,h*.28+(j//2)*2.4
                if k=='signs':a,b=(w*.14 if j%2==0 else w*.74),h*.64
                step=max(w,h)/50
                options=[(round(a,3),round(b,3))]+sorted(((round(x*step,2),round(y*step,2)) for x in range(51) for y in range(51)),key=lambda p:dist((a,b),p))
                for x,y in options:
                    if x>=0 and y>=0 and not self.reason((x,y,W,L),out):break
                else:raise Problem(name+'没有可用位置，请减小尺寸、减少数量或调整禁摆区')
                out.append(dict(id='P%02d'%(1+len(out)),k=k,mat=mat,x=x,y=y,w=W,h=H,d=L,angle=0,qty=1))
        need(out,'请提供背景宽度或至少一件物料数量')
        return out
    def calc(self,p):
        pts=p['items'];need(1<=len(pts)<=40,'请放置 1 至 40 个点位')
        total=D(0);lines=[];seen=set()
        for j,t in enumerate(pts):
            id=t['id'];k=t['k']
            need(k in CAT and re.fullmatch('P[0-9]{2,4}',id) and id not in seen,'点位编码异常或重复')
            seen.add(id);text(t['mat'],50)
            for a in ('w','h','d'):num(t[a],.01,80)
            for a in ('x','y'):num(t[a],0,160,id+' 超出边界，请调整坐标')
            for a in ('x','y','w','h','d'):
                need(D(str(t[a]))==D(str(t[a])).quantize(D('.001')),id+' 尺寸与坐标最多保留三位小数（毫米）')
            need(type(t['angle']) is int and t['angle'] in [0,90,180,270])
            error=self.reason(rect(t),pts[:j]);need(not error,id+' '+str(error))
            mult=integer(t['qty'],1,1000)
            name,_,_,_,_,unit,_,col=CAT[k]
            rate=p['rates'].get(k);num(rate,.01,999999,name+'缺少有效单价，请填写价格表')
            price=D(str(rate));need(price==price.quantize(D('.01')),'价格最多保留两位小数')
            amount=(D(str(t['w']))*D(str(t['h'])) if unit=='㎡' else D(1))*mult
            cost=(amount*price).quantize(D('.01'),rounding=ROUND_HALF_UP)
            total+=cost
            lines.append(dict(id=id,name=name,mat=t['mat'],dims=' × '.join(f"{D(str(t[a]))*1000:f}".rstrip('0').rstrip('.') if '.' in f"{D(str(t[a]))*1000:f}" else str(t[a]*1000) for a in ('w','h','d')),qty=mult,unit=unit,amount=format(amount.normalize(),'f'),price=f'{price:.2f}',cost=f'{cost:.2f}'))
        if p.get('budget') is not None:
            need(total<=D(str(num(p['budget'],.01,1e9))),f'合计 {total:.2f} 元，超预算，请调整数量或核实单价')
        return dict(lines=lines,total=f'{total:.2f}',width=round(self.w,3),depth=round(self.h,3),scale=round(self.scale,4))
