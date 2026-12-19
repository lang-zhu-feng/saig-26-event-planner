"""Offline assertions, using only purpose-made fixtures and a disposable database."""
import json, hashlib, sys, sqlite3, csv, base64, re
from unittest.mock import patch
from zipfile import ZipFile
from pathlib import Path
from io import BytesIO, StringIO
from decimal import Decimal
from PIL import Image
from brief import parse, DEMO
from visual import example
from settings import STORE, DB

def inputs():
    plan,_,g=example(1)
    (STORE/'plan.png').write_bytes(plan)
    with patch('brief.simulate',side_effect=RuntimeError('offline')) as mocked:
        for s in DEMO:
            res=parse(s,True)
            assert res['meta']['provider']=='本地规则' and res['meta']['warning']
        parse('公开展览，签到台 1 个',False)
        assert mocked.call_count==2
    print(json.dumps(g))

def inspect():
    db=sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True)
    db.row_factory=sqlite3.Row
    assert db.execute("select count(*) from sites where sample is not null").fetchone()[0]==0
    assert db.execute("select count(*) from drafts").fetchone()[0]==0
    row=db.execute('select * from versions v join bundles b on b.vid=v.id where v.id=2').fetchone()
    cfg=json.loads(row['config'])
    assert cfg['venue']==dict(address='武汉 · 黄鹤楼',lat=30.5446,lon=114.3025)
    assert cfg['geo']['clearance']==1 and cfg['items'][0]['w']==5
    assert json.loads(row['summary'])['width']==18 and json.loads(row['summary'])['depth']==10
    assert json.loads(row['summary'])['scale']==60
    assert cfg['rates']['wall']==90
    msgs=[r[0] for r in db.execute('select kind from notices order by id')]
    assert msgs==['sent','changes','sent','approved','locked']
    raw=(STORE/'locked.zip').read_bytes()
    doc=(STORE/'locked.html').read_bytes()
    assert raw==row['content'] and hashlib.sha256(raw).hexdigest()==row['sha']
    with ZipFile(BytesIO(raw)) as z:
        assert z.testzip() is None and z.read('01-布置方案.html')==doc
        assert len(z.namelist())==8
        html=doc.decode()
        for word in ['V002','黄鹤楼','30.54460','114.30250','5000 × 2500','1665.00','入口四周各留 1 m','示意']:
            assert word in html,word
        assert all(s not in html for s in ['owner.key','/review#','/api/','<script','模拟需求'])
        for name in ['01-点位图.png','02-现场效果示意.png']:
            b=z.read(name)
            assert base64.b64encode(b) in doc
            im=Image.open(BytesIO(b));im.load()
            assert '示意' in im.info['Description'] and 'AIGC' in im.info
        data=list(csv.reader(StringIO(z.read('04-分项报价.csv').decode('utf-8-sig'))))
        assert data[2][2:] == ['12.5','㎡','90.00','1125.00']
        assert all(Decimal(r[2])*Decimal(r[4])==Decimal(r[5]) for r in data[2:-1])
        assert sum(Decimal(r[5]) for r in data[2:-1])==Decimal('1665.00')
    assert db.execute("select state from rounds where vid=2").fetchone()[0]=='locked'
    print(json.dumps(dict(total='1665.00',events=msgs,proposal=hashlib.sha256(doc).hexdigest(),archive=row['sha'],files=8)))
    db.close()
if __name__=='__main__':
    if sys.argv[1]=='inputs':inputs()
    else:inspect()

