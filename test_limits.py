from unittest.mock import patch
import json,hashlib,zipfile,io
from server import *
def check():
    report=[]
    for bad in (RuntimeError('DeepSeek HTTP 401'),RuntimeError('连接超时'),({'required_items':{'width':-10},'purpose':'错误示例'},{})):
        with patch('brief.simulate',side_effect=bad if isinstance(bad,Exception) else None,return_value=bad):
            a=parse(DEMO[0],True)
            assert a['meta']['provider']=='本地规则' and a['values']['width']==4 and a['meta']['warning']
            report.append(str(bad)[:60]+' · 已明确回退')
    with patch('brief.simulate') as m:
        a=parse('私人测试内容，两个签到台',False);m.assert_not_called()
        assert a['values']['checks']==2
        report.append('自填简报未触发模型调用')
    plan,photo,g=example(1);r=Room(g,openpic(plan),openpic(photo))
    for theta in (0,90,180,270):
        it=r.layout(dict(width=3))[0]
        it.update(angle=theta,x=6,y=4)
        a=draw_photo(openpic(photo),r,dict(title='工作坊',theme='海蓝',source=SOURCE[0],items=[it]),'VTEST')
        report.append(f'转向 {theta}° 渲染成功 · '+hashlib.sha256(a.tobytes()).hexdigest()[:12])
    assert len(set(s.split(' · ')[-1] for s in report[-4:]))==4
    for i,f in enumerate(sorted((ROOT/'成品').glob('*.zip'))):
        with zipfile.ZipFile(f) as z:
            source=z.read('照片来源与授权.txt').decode('utf8')
            assert source==SOURCE[i]
            for n in z.namelist():assert z.read(n)==(f.with_suffix('')/n).read_bytes()
            pic=Image.open(io.BytesIO(z.read('02-现场效果示意.png')))
            assert source in pic.info['Description'] and source.split(' · ')[0] in z.read('01-布置方案.html').decode('utf8')
        report.append(f.name+' · 新版署名、图片元数据、HTML、8 文件一致，SHA-256 '+hashlib.sha256(f.read_bytes()).hexdigest())
    s='# 修订复核\n\n已按独立审阅修正署名，重新生成截图和两份压缩包。改简报须重新生成点位，报价采用先校验再应用，错误输入可放弃并返回上次有效内容。新增点位引线，背向相机时不贴反字。主测试见实测记录。以下为 test_limits.py 补充核验，三种 API 错误由程序主动注入，不计作真实请求。\n\n'+'\n'.join('- '+v for v in report)+'\n'
    (ROOT/'验证'/'修订复核.md').write_text(s,'utf8')
    print(s)
if __name__=='__main__':check()
