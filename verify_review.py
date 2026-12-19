"""Independent SQLite, HTML, PNG and CSV checks for the isolated round-trip test."""
import sys, sqlite3, hashlib, csv, json, base64, re
from zipfile import ZipFile
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO, StringIO
from html.parser import HTMLParser
from PIL import Image

class Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables=[]
        self.cell=False
    def handle_starttag(self,tag,attrs):
        if tag=='table':self.tables.append([])
        if tag=='tr':self.tables[-1].append([])
        if tag in ('td','th'):
            self.tables[-1][-1].append('')
            self.cell=True
    def handle_data(self,data):
        if self.cell:self.tables[-1][-1][-1]+=data
    def handle_endtag(self,tag):
        if tag in ('td','th'):self.cell=False

def sha(b):
    return hashlib.sha256(b).hexdigest()

def verify(folder):
    db=sqlite3.connect((folder/'store.sqlite').as_uri()+'?mode=ro',uri=True)
    db.row_factory=sqlite3.Row
    states=dict(db.execute('select vid,state from rounds order by vid'))
    assert states=={1:'changes',2:'locked'},states
    events=[dict(r) for r in db.execute('select vid,actor,kind,point,seen is not null as seen from notices order by id')]
    assert [r['kind'] for r in events]==['sent','changes','sent','approved','locked']
    assert events[1]['point']=='P01' and all(r['seen'] for r in events),events
    reports=[]
    images=[]
    for n,total in enumerate(['1340.00','1540.00','3080.00','1665.00'],1):
        row=db.execute('select config,summary,content,sha from versions join bundles on vid=id where id=?',(n,)).fetchone()
        cfg=json.loads(row['config'])
        raw=row['content']
        assert sha(raw)==row['sha']
        if n>1:assert raw==(folder/f'v{n}.zip').read_bytes()
        with ZipFile(BytesIO(raw)) as z:
            assert len(z.namelist())==8 and z.testzip() is None
            version=f'V{n:03}'
            doc=z.read('01-布置方案.html')
            if n==2:assert doc==(folder/'client.html').read_bytes()==(folder/'designer.html').read_bytes()
            text=doc.decode()
            assert version in text and total in text and '<script' not in text and '/api/' not in text
            tabs=Tables();tabs.feed(text)
            coords,items,quotes=tabs.tables
            assert len(coords)==len(items)==len(quotes)-1==len(cfg['items'])+1
            for i,fn in enumerate(['03-物料清单','04-分项报价']):
                data=list(csv.reader(StringIO(z.read(fn+'.csv').decode('utf-8-sig'))))
                html=Tables();html.feed(z.read(fn+'.html').decode())
                assert data[0]==[version,fn]
                assert data[1:]==tabs.tables[i+1]==html.tables[0]
            amount=Decimal('0')
            for t,coord,line,q in zip(cfg['items'],coords[1:],items[1:],quotes[1:]):
                assert coord[0]==line[0]==q[0]==t['id']
                assert coord[1]==line[1]==q[1] and line[2]==t['mat']
                assert coord[2:4]==[str(t['x']),str(t['y'])] and coord[5]==str(t['angle'])
                dims=[Decimal(str(t[k])) for k in ('w','h','d')]
                assert line[3]==coord[4] and [Decimal(x) for x in line[3].split(' × ')]==[d*1000 for d in dims]
                assert int(line[4])==t['qty']
                count=t['qty']*(dims[0]*dims[1] if t['k']=='wall' else Decimal(1))
                rate=Decimal(str(cfg['rates'][t['k']]))
                cost=(count*rate).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP)
                assert [count,rate,cost]==[Decimal(q[i]) for i in (2,4,5)]
                amount+=cost
            assert str(amount)==quotes[-1][-1]==json.loads(row['summary'])['total']==total
            pictures=[z.read(fn) for fn in ['02-现场效果示意.png','01-点位图.png']]
            assert [base64.b64decode(x) for x in re.findall('src="data:image/png;base64,([^"]+)"',text)]==pictures
            for picture in pictures:
                im=Image.open(BytesIO(picture));im.load()
                assert '示意' in im.info['Description'] and json.loads(im.info['AIGC'])['Label']=='1'
            images.append(list(map(sha,pictures)))
            reports.append(dict(version=version,points=len(cfg['items']),total=total,proposal=sha(doc),zip=sha(raw),png=images[-1]))
    assert all(a!=b for a,b in zip(*images[:2]))
    downloads=[dict(r) for r in db.execute('select version,digest from downloads order by id')]
    assert all(r['digest'] in (reports[r['version']-1]['zip'],reports[r['version']-1]['proposal']) for r in downloads)
    db.close()
    return dict(events=events,versions=reports,downloads=len(downloads))
if __name__=='__main__':
    print(json.dumps(verify(Path(sys.argv[1]).resolve()),ensure_ascii=False))

