"""Rebuild Markdown/HTML from the acceptance matrix. The default mode checks for drift."""
import csv
import html
import re
import sys
from collections import Counter
from pathlib import Path

import markdown

out=Path(__file__).resolve().parents[2]/'docs/reviews/assets/2026-12-27-saas'
def emit(file,text):
    if '--write' in sys.argv:
        file.write_text(text)
    elif file.read_text()!=text:
        raise SystemExit(f'{file.name} needs regeneration')

eng=out/'engineering.md'
doc=eng.read_text().split('<!-- backlog:start -->')[0].rstrip()+'\n\n<!-- backlog:start -->'
with (out/'backlog.csv').open(encoding='utf-8-sig',newline='') as f:
    rows=list(csv.reader(f))
assert len(rows)==32 and all(len(row)==15 for row in rows)
counts=Counter(row[11] for row in rows[1:])
# The offline brief and the architecture review must track the same source as the task table.
order=['待实施','部分实现','待验证','已验收']
assert set(counts)<=set(order),counts
summary='、'.join(f'{counts[key]} 项{key}' for key in order if counts[key])
for file in (out/'README.md', out.parents[1]/'2026-12-27-天枢房产产品总设计与AI选型.md'):
    view,changes=re.subn(r'(31 项(?:任务)?中 )[^。]+。',lambda m:m[1]+summary+'。',file.read_text())
    assert changes==1, file
    emit(file,view)
for code,name in zip('ABCD',['身份与顾问工作','团队协作、AI 与收费','公司与专属托管','集团与内网交付']):
    doc+=f'\n\n## {code} · {name}\n\n'
    if code=='A':
        doc+='**31 项验收清单**　'+'，'.join(f'{n} 项{key}' for key,n in counts.items())+'。以生产交付为准，原型操作与单元测试不等于业务验收。实际环境、证据和签认填入[研发验收表](backlog.csv)。\n\n'
    doc+='| 任务与状态 | P0 生产标准 | P1 放量前超标准目标 | 需提供的证据 |\n|---|---|---|---|'
    for row in rows[1:]:
        if row[1]!=code:
            continue
        number=int(row[0])
        scene,gate,required,extra,proof,status=[html.escape(s).replace('|','&#124;') for s in row[6:12]]
        doc+=f'\n| <span id="task-{number:02}" class="task-name">{number:02} · {scene}</span><br><span class="task-state">{status} · {gate}</span> | {required} | {extra} | {proof} |'
emit(eng,doc+'\n\n[返回运营中心](index.html) · [工作拆分与源码定位](backlog.csv) · [评审业务菜单](index.html#matrix)\n')
titles={'product':'产品与商业','ai':'模型与成本','engineering':'研发与交付','evaluation':'盲评操作'}
for name,label in titles.items():
    src=(out/(name+'.md')).read_text()
    page=markdown.markdown(src,extensions=['tables','sane_lists','fenced_code'])
    toc=[]
    def sect(m):
        toc.append(m[1]);return f'<h2 id="s{len(toc)}">{m[1]}</h2>'
    page=re.sub(r'<h2>(.*?)</h2>',sect,page)
    page=page.replace('<table>','<div class="scroll" tabindex="0"><table>').replace('</table>','</table></div>')
    def mobile_table(m):
        table=m[0]
        heads=re.findall(r'<th[^>]*?>([^<]*)</th>',table)
        def process(row):
            k=iter(heads)
            return re.sub(r'<td([^>]*)>',lambda td:'<td data-label="'+html.escape(next(k))+'"'+td[1]+'>',row[0])
        return re.sub(r'<tr>.*?</tr>',process,table,flags=re.S)
    page=re.sub(r'<table>.*?</table>',mobile_table,page,flags=re.S)
    at=''.join(f'<a href="#s{i}">{t}</a>' for i,t in enumerate(toc,1))
    links=''.join(f'<a href="{key}.html" class="{"active" if name==key else ""}">{val}</a>' for key,val in titles.items())
    emit(out/(name+'.html'),f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' file: 'unsafe-inline'; img-src 'self' file:; base-uri 'none'"><link rel="icon" href="brand.svg"><title>{label} · 天枢房产</title><link rel="stylesheet" href="read.css"></head><body><header><div><a href="index.html#design"><img src="brand.svg" alt="">天枢房产</a><nav>{links}</nav></div></header><main><aside>{at}<hr><a href="index.html">打开运营中心 ↗</a><a href="index.html#cost">成本试算 ↗</a><a href="workspace.html#compare">业务端原型 ↗</a></aside><article>{page}</article></main></body></html>''')
