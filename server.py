from visual import *
import review,validation as rules
from brief import DEMO,parse
ROLES={'owner':'设计师'}
OPEN=[('','owner')]
READ=['home','get','check','preview','parse','drafts','resume','calibrate','suggest','inbox','thread','clientStatus','clientDoc']
def init(db):
    db.executescript("""
    create table if not exists sites(id text primary key,sample integer,credit text,photo blob,plan blob,created text);
    create table if not exists versions(id integer primary key,site text references sites,slug text,stamp text,config text,summary text);
    create table if not exists drafts(
      id text primary key, site text references sites(id), config text not null, total text not null, base integer, seq integer not null, at text not null);
    create table if not exists downloads(id integer primary key,version int references versions,at text,digest text);
    """)
    review.install(db)
def getsite(db,i):
    row=one(db,'select * from sites where id=?',i);need(row,'请先加载场地')
    if row['sample'] in (1,2):row['credit']=SOURCE[row['sample']-1]
    return row
def images(s):return dict(site=s['id'],photo=uri(s['photo']),plan=uri(s['plan']),sample=s['sample'],credit=s['credit'])
def load(db,i):
    a=one(db,'select * from versions where id=?',i);need(a,'没有这个版本')
    p=json.loads(a['config']);s=getsite(db,p['site']);return a,p,s
def calibrated(geo,plan,photo):
    try:return Room(geo,plan,photo)
    except Problem as err:
        key='image' if '照片' in err.msg or '共线' in err.msg else 'map'
        raise rules.Fields({key:err.msg}) from err

def validate(db,p):
    need(p.get('plannedBrief')==p.get('brief'),'简报已变更，请重新生成点位')
    rules.project(p)
    s=getsite(db,p['site'])
    p['source']=s['credit']
    for k,n in [('brief',600),('title',18),('basis',100),('note',500)]:p[k]=text(p.get(k),n)
    need(p['theme'] in ['海蓝','陶红'])
    plan=openpic(s['plan']);photo=openpic(s['photo'])
    r=calibrated(p['geo'],plan,photo)
    rules.collisions(r,p['items'])
    try:calc=r.calc(p)
    except Problem as err:
        if '预算' in err.msg:raise rules.Fields({'budget':err.msg}) from err
        raise
    return plan,photo,r,calc
def render(db,p,v):
    plan,photo,r,calc=validate(db,p)
    return r,calc,enc(draw_plan(plan,r,p,v),credit='设计平面'),enc(draw_photo(photo,r,p,v),credit=p['source'])
def api(db,op,a,ctx):
    if op.startswith('client'):return review.client_api(db,op,a,ctx)
    role(ctx,'owner')
    if op in ('inbox','thread','ownerSeen','access','withdraw'):return review.desk(db,op,a)
    if op=='home':
        listing=rows(db,'''select v.id,v.slug,v.stamp,r.client,json_extract(summary,'$.total') total
          from versions v join sites s on s.id=v.site left join rounds r on v.id=r.vid
          where (r.vid is null or r.state='locked') and (s.sample is null or ?) order by v.id desc''',ACCEPTANCE)
        result=dict(cat=CAT,history=listing,public=PUBLIC,acceptance=ACCEPTANCE)
        if ACCEPTANCE:result.update(demo=DEMO,covers=covers(),sources=SOURCE)
        return result
    if op=='rates':return dict(rates=rules.read_rates(a.get('csv')))
    if op=='drafts':
        return dict(list=rows(db,"select id,json_extract(config,'$.title') as title,total,at from drafts where site in (select id from sites where sample is null or ?) order by at desc",ACCEPTANCE))
    if op=='resume':
        row=one(db,'select * from drafts where id=?',a['id'])
        need(row,'已送审或草稿不存在，请检查版本记录',404)
        cur=review.by_site(db,row['site'])
        cfg=json.loads(row['config'])
        return dict(config=cfg,images=images(getsite(db,row['site'])),seq=row['seq'],vid=row['base'],
                    client=cur.get('client'),latest=cur.get('vid'))
    if op=='saveDraft':
        key=text(a['id'],32);need(re.fullmatch('[0-9a-f]{32}',key))
        seq=integer(a['seq'],0,999999)
        cfg=a['config'];need(len(pack(cfg))<128000,'草稿过大')
        if a.get('stage')=='setup':
            need(not cfg.get('items') and not review.by_site(db,cfg['site']),'该项目已有审阅稿，请打开最新版本',409)
            need(one(db,"select id from drafts where id=? and site=? and total=''",key,cfg['site']),'标注已进入排布，请重新载入',409)
            errors={}
            rules.intake(dict(cfg,credit='已保留原授权',metres=cfg['geo'].get('m'),clearance=cfg['geo'].get('clearance',.7)),errors)
            rules.check(errors)
            c={'total':''}
        else:c=validate(db,cfg)[-1]
        review.expected(review.by_site(db,cfg['site']),a)
        if seq:need(one(db,'select id from drafts where id=?',key),'该草稿已提交，请查看版本记录',409)
        saved=db.execute('''insert into drafts values(?,?,?,?,?,?,?)
          on conflict(id) do update set config=excluded.config,total=excluded.total,seq=excluded.seq,at=excluded.at
          where drafts.seq=? and drafts.site=excluded.site''',
          (key,cfg['site'],pack(cfg),c['total'],a.get('vid'),seq+1,stamp(),seq)).rowcount
        need(saved,'草稿已被其他窗口修改，请从草稿列表恢复',409)
        return dict(seq=seq+1)
    if op=='site':
        n=a.get('sample')
        if n is not None:
            need(ACCEPTANCE and type(n) is int and n in (1,2),'仅独立验收库可载入样例',403)
            plan,pic,g=example(n);credit=SOURCE[n-1]
        else:
            errors={};pics={}
            rules.intake(a,errors)
            for k,label in [('photo','现场照片'),('plan','平面图')]:
                try:
                    raw=base64.b64decode(a.get(k,'').split(',')[-1],validate=True)
                    need(0<len(raw)<=5500000,'请选择 5.5 MB 以内的 JPG 或 PNG')
                    pics[k]=openpic(raw)
                except Problem as e:errors[k]=label+' · '+e.msg
                except (ValueError,AttributeError):errors[k]=label+'格式错误，请重新选择图片'
            rules.check(errors)
            plan=enc(pics['plan']);pic=enc(pics['photo'],True)
            credit=a['credit'].strip()
            g=dict(border=[],door=[],ref=[],m=a['metres'],blocks=[],anchors=[],ratio=1,clearance=a.get('clearance',.7))
        sid=uid();db.execute('insert into sites values(?,?,?,?,?,?)',(sid,n,credit,pic,plan,stamp()))
        result=images(getsite(db,sid))|dict(geo=g)
        if n is None:
            draft_id=secrets.token_hex(16)
            cfg={k:a.get(k) for k in ('title','brief','rates','venue','basis')}
            cfg.update(site=sid,geo=g,items=[],theme='海蓝',note='')
            db.execute('insert into drafts values(?,?,?,?,?,?,?)',(draft_id,sid,pack(cfg),'',None,1,stamp()))
            result.update(draftId=draft_id)
        return result
    if op=='parse':
        if not rules.string(a.get('brief'),600):raise rules.Fields({'brief':'请填写 1–600 字活动简报'})
        s=getsite(db,a['site']);req=text(a['brief'],600)
        ext=bool(a.get('cloud'))
        need(not ext or (ACCEPTANCE and s['sample'] in [1,2] and req==DEMO[s['sample']-1]),'只允许内置模拟需求联调。已编辑和客户材料请走本地解析。')
        return parse(req,ext)
    if op in ('layout','calibrate'):
        errors={}
        if op=='layout':rules.values(a.get('values'),errors)
        rules.marks(a.get('geo'),errors)
        rules.venue(a.get('venue'),errors)
        rules.check(errors)
        s=getsite(db,a['site']);r=calibrated(a['geo'],openpic(s['plan']),openpic(s['photo']))
        if op=='calibrate':return dict(scale=r.scale)
        return dict(items=r.layout(a['values']),scale=r.scale)
    if op=='suggest':
        s=getsite(db,a['site'])
        r=Room(a['geo'],openpic(s['plan']),openpic(s['photo']))
        need(1<=len(a['items'])<=40)
        return r.suggest(a,a['code'])
    if op=='check':return validate(db,a)[-1]
    if op=='preview':
        r,c,plan,pic=render(db,a,'设计草稿')
        return dict(plan=uri(plan),pic=uri(pic),summary=c,concept=concept(a))
    if op in ('lock','publish'):
        send=op=='publish'
        p={k:v for k,v in a.items() if k not in ('vid','message','confirmed','draftKey','draftSeq')}
        plan,photo,r,c=validate(db,p)
        if not send and a.get('confirmed') is not True:raise rules.Fields({'ok':'锁版前请核实投影、点位和单价'})
        if send and (not isinstance(a.get('message',''),str) or len(a.get('message','').strip())>400):raise rules.Fields({'message':'送审说明最多 400 字'})
        def make(vid):
            label=f'V{vid:03}'
            return r,enc(draw_plan(plan,r,p,label),credit='设计平面'),enc(draw_photo(photo,r,p,label),credit=p['source'])
        if a.get('draftKey') and a.get('draftSeq'):
            need(one(db,'select id from drafts where id=? and site=? and seq=?',a['draftKey'],p['site'],a['draftSeq']),
                 '此草稿已更新或提交，请打开最新草稿或版本',409)
        result=review.submit(db,a,p,c,make,send)
        if a.get('draftKey'):
            db.execute('delete from drafts where id=? and site=? and seq=?',(a['draftKey'],p['site'],a.get('draftSeq')))
        return result
    if op=='get':
        v,p,s=load(db,a['id'])
        cur=review.by_site(db,p['site'])
        state=one(db,'select state,client from rounds where vid=?',v['id'])
        return dict(config=p,summary=json.loads(v['summary']),images=images(s),record=state,latest=cur.get('vid'))
    if op in ('zip','proposal'):
        v,p,s=load(db,a['id'])
        state=one(db,'select state from rounds where vid=?',v['id'])
        need(not state or state['state']=='locked','本轮未锁定，不能作为成品下载',409)
        z=review.bundle(db,v['id'])
        if not z:
            # Preserve pre-upgrade snapshots. Freeze once after checking the old arithmetic.
            r,c,plan,pic=render(db,p,f"V{v['id']:03}")
            need(c==json.loads(v['summary']),'核算规则已更改，请另存新版本')
            z=review.freeze(db,v['id'],p,r,c,plan,pic)
        return review.download(db,v['id'],z,op=='proposal')
    raise Problem('未知操作',404)
if __name__=='__main__':run(sys.modules[__name__])
