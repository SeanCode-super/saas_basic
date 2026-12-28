"""Local review evidence, link/CSV verification and allowlisted packaging. No production writes."""
import argparse
import collections
import csv
import json
import os
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

from money import verify as decimal_checks, PACK

ROOT = PACK.parents[3]
HERE = Path(__file__).resolve().parent
QA = Path(os.getenv('QA', ROOT/'output/playwright/saas-strategy-1227'))
ARCHIVE = PACK.parent/'2026-12-27-天枢房产产品与AI评审包.zip'
INCLUDE = set("""README.md ai.html ai.md app.js backlog.csv brand.svg cases.js engineering.html
engineering.md evaluation.html evaluation.md evaluation.py index.html ledger.js menus.csv menus.js
pilot-admin.js pilot-flows.css pilot-flows.js pilot-policy.js product.html product.md questions.csv
read.css scorecard.csv style.css telemetry.csv test_evaluation.py walk.json workspace.html""".split())

def read(name):
    return (PACK/name).read_text(encoding='utf-8-sig')

class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.links=[]
        self.ids=set()
        self.feed(read(name))
        self.close()
    def handle_starttag(self, tag, attrs):
        for k,v in attrs:
            if k=='id':
                assert v and v not in self.ids,('duplicate id',v)
                self.ids.add(v)
            if k in ('href','src'):
                self.links.append(v)

def links():
    pages={f:Page(f) for f in INCLUDE if f.endswith('.html')}
    assert all('<p>|' not in read(f) for f in pages)
    links={f:p.links for f,p in pages.items()}
    for f in INCLUDE:
        if f.endswith('.md'):
            links[f]=re.findall(r'\]\(([^)]+)\)',read(f))
    # Resolve JS routes from the real navigation definitions, never by reading the referring text.
    nav = read('app.js').split('const pages=')[0]
    js = read('menus.js')+'\n'+nav+'\nconsole.log(JSON.stringify([Object.keys(MENU.jobs),map.flatMap(group=>group.slice(1).map(r=>r[0]))]))'
    roles,views=json.loads(subprocess.check_output(['node','-e',js]))
    pages['workspace.html'].ids.update(roles+['menus','catalog','compare'])
    pages['index.html'].ids.update(views)
    assert len(roles)==16 and len(views)==12
    hits=0
    # Static jumps from the operations UI, including the links into engineering and AI.
    links['index.html'].extend(re.findall(r"""jump\(['"]([a-z.]+\.html(?:#[\w-]+)?)['"]""",read('app.js')))
    for name,targets in links.items():
        for t in targets:
            url=urlsplit(t)
            if url.scheme in ('http','https','data'):
                continue
            file=unquote(url.path) or name
            if not url.path and name.endswith('.md') and name!='README.md':
                file=name[:-3]+'.html'
            assert file in INCLUDE and (PACK/file).is_file(),(name,t)
            if url.fragment:
                assert file in pages and unquote(url.fragment) in pages[file].ids,(name,t)
            hits+=1
    print('Internal links and fragments',hits)
    return hits

def schemas():
    specs={'menus':(102,26),'backlog':(31,15),'questions':(30,4),'scorecard':(60,8),'telemetry':(0,26)}
    data={}
    for name,(n,width) in specs.items():
        with (PACK/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f: rows=list(csv.reader(f))
        assert len(rows)==n+1 and len(set(rows[0]))==width and all(len(r)==width for r in rows),name
        data[name]=rows[1:]
    tasks=data['backlog']
    for i,r in enumerate(tasks,1):
        assert int(r[0])==i and all(r[:12]) and (r[2]=='新增' or (ROOT/r[4]).is_file()),(i,r[4])
        assert f'id="task-{i:02}"' in read('engineering.html')
        assert r[7] in ('首轮试点','选用前','企业启用前','集团或内网启用前'),r[7]
    assert [r[0] for r in tasks if r[7]=='首轮试点']==[str(i) for i in range(1,23) if i!=13]
    assert not any(v=='页内待核' for row in data['menus'] for v in row)
    assert all(r[22] in ('直达','—','页内') for r in data['menus'])
    assert collections.Counter(r[1] for r in data['questions'])=={'提取':10,'生成':6,'拦截':14}
    assert all(not any(r[2:]) for r in data['scorecard'])
    assert tasks[7][4].endswith('RealEstateSecurityService.java')
    for item in ('102 个','16 个','30 道','8,640','31 项'):
        assert item in read('README.md'),item
    assert '1,870.65' in read('ai.md') and '240 元' in read('product.md')
    for file in INCLUDE:
        if file.endswith(('.md','.js','.html','.csv')):
            assert not re.search('页内待核|97 个入口|24 道合成|2,122.81|27 项待实施|42 个方案入口|2 元和 4 元|最小实现',read(file)),file
    print('CSV',specs)
    return specs

def results(count,specs,targets):
    walk=json.loads((QA/'walk.json').read_text())
    flows=json.loads((QA/'pilot-flows-walk.json').read_text())
    roles=json.loads((QA/'roles.json').read_text())
    assert not any([walk['errors'],walk['findings'],flows['outbound'],flows['errors'],roles['errors'],roles['network']])
    assert walk['views']==200 and len(flows['pages'])==35
    checks=walk['checks']+flows['checks']+roles['checks']
    assert len(checks)==142,len(checks)
    return {**walk,'checks':checks,'advisorLayouts':flows['pages'],'totals':{
        'layoutChecks':walk['views']+len(flows['pages']),'interactionChecks':len(checks),
        'core':len(walk['checks']),'advisor':len(flows['checks']),'roles':len(roles['checks']),
        'decimalCases':count,'valuesPerCase':23,'localLinks':targets,'csvRowsAndColumns':specs},
        'scope':'离线原型、合成题和本地试算。未进行真实用户验收、模型效果测试、支付或外部发送。'}

def package():
    # Never include exported customer data, local logs, browser profiles or the blind evaluation key.
    with tempfile.TemporaryDirectory(dir=PACK.parent) as stage:
        dest=Path(stage)/ARCHIVE.name
        with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for f in sorted(INCLUDE):
                src=PACK/f
                assert src.is_file() and not src.is_symlink()
                z.write(src,'天枢房产评审/'+f)
        with zipfile.ZipFile(dest) as z:
            assert not z.testzip() and len(z.namelist())==len(INCLUDE)
            for f in INCLUDE:
                assert (PACK/f).read_bytes()==z.read('天枢房产评审/'+f)
        os.replace(dest,ARCHIVE)
    print('Verified review archive:',len(INCLUDE),'files')

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Do not disable assertions')
    parser=argparse.ArgumentParser()
    parser.add_argument('--pack',action='store_true')
    args=parser.parse_args()
    evidence=results(decimal_checks(),schemas(),links())
    if args.pack:
        (PACK/'walk.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
        package()
    else:
        with zipfile.ZipFile(ARCHIVE) as z:
            assert len(z.namelist())==len(INCLUDE)
            for f in INCLUDE:
                assert (PACK/f).read_bytes()==z.read('天枢房产评审/'+f), ('archive out of date',f)
        assert json.loads(read('walk.json'))==json.loads(json.dumps(evidence)),'更新后的本地走查记录尚未打包'
    print(evidence['totals'])
