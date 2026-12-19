from deepseek_local import simulate
import re
DEMO=['周六读书会，1个签到台，背景宽4米，两块导视牌。保留右侧通道。','手工市集，四个展位，一个签到台，主题背景宽五米。避开中柱。']
PROMPT="""读取活动需求与可用物料编码。输出 JSON，字段 purpose (简短活动名)、zones (区域列表)、required_items (对象，checks 为签到台数量、stalls 为展位数量、signs 为导视牌数量、width 为背景宽度米，四个值都只能是数字或 null)、constraints (限制列表)、unknowns (待确认列表)、evidence (对应字段逐条附输入原文)。未提供的尺寸、数量、报价、承载能力留 null。禁止猜测测量值。"""
def local(s):
    s=re.sub(r'\s+','',s).replace('十二','12').replace('十一','11').replace('十个','10个')
    def num(p):
        m=re.search(p,s)
        if m:
            v=m.group(1)
            if v=='两':return 2
            if v in '一二三四五六七八九十':return '一二三四五六七八九十'.index(v)+1
            return int(v) if v.isdigit() else float(v)
    n=r'(?<![0-9一二两三四五六七八九十])(\d+(?:\.\d+)?|[一二两三四五六七八九十])'
    d={k:num(n+r'(?:个|处|块|组|张|套|座)?'+p) for k,p in [('checks','签到'),('stalls','(?:摊位|展位)'),('signs','(?:导视|指示)')]}
    d['width']=num(r'背景(?:板|墙)?(?:宽度|宽|为|约|是)*'+n+'米')
    if d['width'] is None:d['width']=num(n+'米(?:宽的?|的)?背景')
    mm=num(r'背景(?:板|墙)?(?:宽度|宽|为|约|是)*'+n+'(?:毫米|mm)') or num(n+'(?:毫米|mm)(?:宽的?|的)?背景')
    if mm is not None:d['width']=mm/1000
    return d
def parse(s,ask):
    v=local(s);meta={'provider':'本地规则'};detail={'purpose':re.split('[。，,]',s)[0][:18],'constraints':[],'unknowns':[]}
    if ask:
        if s not in DEMO:raise ValueError('非内置文本禁止外发')
        try:
            out,m=simulate(PROMPT,s,fictional=True)
            raw=out['required_items']
            if not isinstance(raw,dict) or not isinstance(out.get('purpose'),str):raise ValueError()
            new={}
            for k in v:
                x=raw.get(k)
                if x is not None and (type(x) not in [int,float] or not (0<=x<=12) or k!='width' and x!=int(x)):raise ValueError()
                if (x or None)!=(v[k] or None):raise ValueError()
                new[k]=int(x) if k!='width' and x is not None else x
            detail=out;meta=m;v=new
        except (KeyError,RuntimeError,ValueError,TypeError,OSError) as e:
            meta['warning']='DeepSeek 不可用或字段未通过原文校验，已改用本地规则。'
    missing=[{'width':'背景宽度','checks':'签到台','stalls':'展位','signs':'导视牌'}[k] for k in v if v[k] is None]
    return dict(values=v,detail=detail,meta=meta,missing=missing)

