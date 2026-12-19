"""One local capability per client and project. Frozen files share a version number."""
from base import *
from visual import b64, archive, BytesIO, zipfile

def install(db):
    db.executescript("""
    create table if not exists bundles(
      vid integer primary key references versions(id), content blob not null, sha text not null);
    create table if not exists clients(
      id integer primary key, site text not null references sites(id), access text unique);
    create index if not exists clients_site on clients(site,id);
    create table if not exists rounds(
      vid integer primary key references versions(id), client integer not null references clients(id),
      state text not null check(state in ('waiting','changes','approved','locked')));
    create index if not exists rounds_client on rounds(client,vid);
    create table if not exists notices(
      id integer primary key, vid integer not null references rounds(vid), actor text not null,
      kind text not null, point text not null, body text not null, at text not null, seen text);
    create index if not exists notices_vid on notices(vid,id);
    """)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def proposal(z):
    with zipfile.ZipFile(BytesIO(z)) as f:
        return f.read('01-布置方案.html')

def freeze(db,vid,p,r,c,plan,pic):
    z=archive(p,r,c,plan,pic,f'V{vid:03}')
    db.execute('insert into bundles values(?,?,?)',(vid,z,digest(z)))
    return z

def bundle(db,vid):
    b=one(db,'select * from bundles where vid=?',vid)
    if b:
        need(digest(b['content'])==b['sha'],'归档校验异常，请从受控备份恢复',409)
        return b['content']

def download(db,vid,z,html):
    data=proposal(z) if html else z
    sha=digest(data)
    db.execute('insert into downloads values(null,?,?,?)',(vid,stamp(),sha))
    return dict(data=b64(data),sha=sha,name=f'SAIG26-V{vid:03}'+('.html' if html else '.zip'))

def current(db,where,*args):
    return one(db,'''select c.id as client,c.site,c.access,r.vid,r.state,v.slug,v.stamp,
        json_extract(v.summary,'$.total') total from clients c join rounds r on r.client=c.id
        join versions v on r.vid=v.id where '''+where+' order by r.vid desc limit 1',*args)

def by_site(db,site):
    return current(db,'c.site=?',site)

def push(db,vid,actor,kind,body,point=''):
    db.execute('insert into notices values(null,?,?,?,?,?,?,null)',(vid,actor,kind,point,body,stamp()))

def timeline(db,cur,actor):
    events=rows(db,'''select n.* from notices n join rounds r on r.vid=n.vid
        where r.client=? order by n.id''',cur['client'])
    unread=[e['id'] for e in events if not e['seen'] and e['actor']!=actor]
    return dict(events=events, unread=unread)

def seen(db,cur,actor,a):
    db.execute("""update notices set seen=? where seen is null and actor<>? and id<=?
      and vid in (select vid from rounds where client=?)""",
      (stamp(),actor,integer(a['through']),cur['client']))
    return {}

def details(db,cur,actor):
    obj={k:cur[k] for k in ('vid','state','slug','total','stamp','client')}
    if actor=='owner':obj.update(access=cur['access'],site=cur['site'])
    return obj|timeline(db,cur,actor)

def points(db,vid):
    data=one(db,'select config,summary from versions where id=?',vid)
    return {t['id']:dict(t,name=l['name'],cost=l['cost'],price=l['price'],amount=l['amount'],unit=l['unit'])
        for t,l in zip(json.loads(data['config'])['items'],json.loads(data['summary'])['lines'])}

def differences(db,cur):
    prev=one(db,'select max(vid) vid from rounds where client=? and vid<?',cur['client'],cur['vid'])['vid']
    if not prev:return []
    before,after=points(db,prev),points(db,cur['vid'])
    changes=[]
    for key in sorted(set(before)|set(after)):
        a,b=before.get(key),after.get(key)
        if a==b:continue
        name=key+' '+(b or a)['name']
        if not a or not b:
            changes.append(name+(' 新增 ¥'+b['cost'] if b else ' 移除 ¥'+a['cost']))
            continue
        fields=[f'{label} {a[k]} → {b[k]}' for k,label in [('name','物料'),('x','X/m'),('y','Y/m'),('w','宽/m'),
            ('h','高/m'),('d','深/m'),('angle','朝向/°'),('mat','材质'),('qty','件数'),('price','单价/元'),('cost','小计/元')] if a[k]!=b[k]]
        changes.append(name+'　'+'，'.join(fields))
    old=one(db,'select config,summary from versions where id=?',prev)
    new=one(db,'select config from versions where id=?',cur['vid'])
    a,b=json.loads(old['config']),json.loads(new['config'])
    changes.extend(label+'已更新' for key,label in [('title','活动主题'),('note','布置建议'),('venue','活动地点'),('geo','场地标注'),('theme','配色'),('basis','尺寸依据'),('brief','简报')] if a.get(key)!=b.get(key))
    return [f"对比 V{prev:03}　¥{json.loads(old['summary'])['total']} → ¥{cur['total']}"]+changes

def expected(cur,a):
    need(a.get('vid')==cur.get('vid'),'版本已更新，请重新查看最新提案',409)

def client_api(db,op,a,ctx):
    cur=current(db,'c.access=?',ctx['token'])
    need(cur,'审阅入口无效或已停用，请向设计师索取新入口',403)
    if op=='clientStatus':return details(db,cur,'client')
    expected(cur,a)
    vid=cur['vid']
    if op=='clientSeen':return seen(db,cur,'client',a)
    if op=='clientDoc':
        html=proposal(bundle(db,vid))
        return dict(html=html.decode(),sha=digest(html),changes=differences(db,cur),
                    points={k:{f:t[f] for f in 'name x y w h d angle qty mat unit amount price cost'.split()} for k,t in points(db,vid).items()})
    if op=='clientDownload':
        need(cur['state']=='locked','锁版后才可下载成品',409)
        return download(db,vid,bundle(db,vid),a.get('type')!='zip')
    if op=='clientReply':
        need(cur['state']=='waiting','本轮已回复，请等待设计师处理',409)
        action=a['action']
        need(action in ('changes','approved'))
        point=text(a.get('point',''),5,True)
        need(not point or point in points(db,vid),'请选择本版点位')
        approved=action=='approved'
        if not approved:
            need(isinstance(a.get('body'),str) and 1<=len(a['body'].strip())<=400,'请填写 1–400 字修改意见')
        body='已核对两图、清单及报价，同意本版。' if approved else text(a.get('body'),400)
        if approved:need(a.get('confirmed') is True,'请先核对本版内容')
        db.execute('update rounds set state=? where vid=?',(action,vid))
        push(db,vid,'client',action,body,'' if approved else point)
        return {}
    raise Problem('无此客户操作',404)

def desk(db,op,a):
    if op=='inbox':
        listing=rows(db,'''select c.id client,c.site,r.vid,r.state,v.slug,v.stamp,
          json_extract(v.summary,'$.total') total,
          (select count(*) from notices n join rounds o on n.vid=o.vid
            where o.client=c.id and n.actor='client' and n.seen is null) unread,
          (select max(n.id) from notices n join rounds o on n.vid=o.vid where o.client=c.id) last
          from clients c join rounds r on r.vid=(select max(vid) from rounds where client=c.id)
          join versions v on v.id=r.vid join sites s on s.id=c.site where s.sample is null or ? order by last desc''',ACCEPTANCE)
        return dict(list=listing)
    cur=current(db,'c.id=?',integer(a['client']))
    need(cur,'该提案不存在',404)
    if op=='thread':return details(db,cur,'owner')|dict(changes=differences(db,cur))
    expected(cur,a)
    if op=='ownerSeen':return seen(db,cur,'owner',a)
    if op=='withdraw':
        need(cur['state']=='waiting','本轮已有回复，请刷新查看',409)
        db.execute("update rounds set state='changes' where vid=?",(cur['vid'],))
        push(db,cur['vid'],'owner','withdraw','本轮已收回，更新后请重新核对。')
        return {}
    if op=='access':
        secret=uid() if a.get('enable') is True else None
        db.execute('update clients set access=? where id=?',(secret,cur['client']))
        return {}
    raise Problem('未知操作',404)

def same(a,b):
    # Only proposal inputs count. Never trust a client-supplied summary or image.
    keys='site title brief plannedBrief note basis theme geo items rates budget venue'.split()
    return all(a.get(k)==b.get(k) for k in keys)

def submit(db,a,p,c,make,review):
    cur=by_site(db,p['site'])
    active=cur and cur['state']!='locked'
    if cur and cur['state']=='locked' and a.get('vid') is not None:
        expected(cur,a)
        old=json.loads(one(db,'select config from versions where id=?',cur['vid'])['config'])
        need(not same(old,p),'此版本已经锁定，请打开已锁版本',409)
    if active:
        expected(cur,a)
        old=json.loads(one(db,'select config from versions where id=?',cur['vid'])['config'])
        if not review:
            need(cur['state']=='approved','客户尚未确认本版，请先完成审阅',409)
            need(same(old,p),'已确认稿与当前数据不同，请重新送审',409)
            need(bundle(db,cur['vid']),'缺少已审归档',409)
            db.execute("update rounds set state='locked' where vid=?",(cur['vid'],))
            db.execute('update versions set stamp=? where id=?',(stamp(),cur['vid']))
            push(db,cur['vid'],'owner','locked','设计师已锁定确认稿，现可下载离线提案和完整包。')
            return dict(id=cur['vid'],summary=c)
        need(cur['state']!='waiting','客户正在核对，请等待回复或收回本轮',409)
        need(not same(old,p) or cur['state']=='changes','本版内容没有变化，可直接锁定确认稿',409)
    if review:
        expected(cur,a)
        note=text(a.get('message',''),400,not active) or '请按点位核对位置、规格与报价。'
    vid=db.execute('insert into versions values(null,?,?,?,?,?)',(p['site'],p['title'],stamp(),pack(p),pack(c))).lastrowid
    r,plan,pic=make(vid)
    freeze(db,vid,p,r,c,plan,pic)
    if review:
        cid=cur['client'] if active else db.execute('insert into clients(site,access) values(?,?)',(p['site'],uid())).lastrowid
        db.execute("insert into rounds values(?,?,'waiting')",(vid,cid))
        push(db,vid,'owner','sent',note)
        return dict(id=vid,client=cid)
    return dict(id=vid,summary=c)

