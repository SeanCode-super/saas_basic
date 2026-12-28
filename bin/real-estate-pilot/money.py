"""独立十进制试算基准。按已核对的整月报价计算，不读取前端的单价和赠额作为期望值。"""
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from itertools import product
import json
import subprocess

PACK = Path(__file__).resolve().parents[2]/'docs/reviews/assets/2026-12-27-saas'
PLANS = [(99,1,0,20,0,28),(399,5,59,50,10,100),(1299,10,69,120,12,400),(4999,20,89,400,20,1750)]
PRICES = [('0.2','0.8'),('2','8'),('2','8'),('1','4'),('9','27'),('4.5','13.5')]
def cents(x):
    return D(x).quantize(D('0.01'),rounding=ROUND_HALF_UP)
def tokens(i,a,b):
    inp,out=PRICES[i]
    return (D(inp)*a+D(out)*b)/1_000_000

def calculate(v,l,d,a,free,n,profile):
    fee,included,seat_price,base_gift,increment,serve=PLANS[v]
    s,text,ocr,memo,deep,host,ops=[
        (1,0,0,0,0,0,0),
        ((1,5,20,20)[v],120,10,20,10,0,0),
        (included,300,30,30,0,0,0),
        (1 if not v else included+1,301,31,31,7,0,0),
        (1 if not v else included*2,510,33,45,17,2800,2100),
    ][profile]
    count=max(s,included)
    gift=(D("1.12") if profile==3 else base_gift)+(count-included)*increment
    subscription=fee+(count-included)*seat_price
    t,o,m=min(s*text,count*300),min(s*ocr,count*30),min(s*memo,count*30)
    stopped=(text+ocr+memo)*s-t-o-m
    rate=D(('0.00022','0.00008')[a])
    lines=[cents(t*tokens(l,3000,500)),cents(s*deep*tokens(d,12000,1500)),
           cents(s*n*1800*rate),cents(s*n*tokens(l,10000,1000)),cents(o*D('0.00085')),
           cents(m*(120*rate+tokens(l,1000,300)))]
    buy=sum(lines)
    billed=D(s*n)*3+D(s*deep)*D('0.3')
    offset=min(billed,gift)
    additional=0 if free else billed-offset
    revenue=subscription+additional+host
    storage=cents((n*s*30+2*m)*D('0.002'))
    channel=cents(revenue*D('0.006'))
    reserve=cents(buy/10)
    direct=buy+reserve+storage+channel+serve+ops
    # Independent cent check on the rounded bill at and immediately below break-even.
    fixed=direct-channel
    floor=max(D(0),cents(fixed/D('0.994')-(revenue-fee)))
    def covers(amount):
        gross=revenue-fee+amount
        return gross-cents(gross*D('0.006'))>=fixed
    if not covers(floor): floor+=D('0.01')
    if floor and covers(floor-D('0.01')): floor-=D('0.01')
    assert covers(floor) and (floor==0 or not covers(floor-D('0.01')))
    return [gift,subscription,stopped,t,o,m,*lines,buy,billed,offset,additional,
            storage,reserve,channel,revenue,direct,revenue-direct,floor]

def verify():
    script='\n'.join((PACK/f).read_text() for f in ['pilot-policy.js','ledger.js'])+"""
const fs=require('node:fs')
const boundary=quote({i:2,seats:1992,text:19009,memo:3911,ocr:724,deep:2081,audio:619,free:0,
 base:678874.57,gift:866204.63,serve:344062.95,host:877841.96,ops:33956.59,reserve:12.2,storage:48.004,fee:15},{voice:0,lite:5,deep:5})
require('node:assert/strict').equal(boundary.floor,2092394587.58)
const args=JSON.parse(fs.readFileSync(0,'utf8'))
for(const [i,lite,deep,voice,free,audio,k] of args){
 const x=preset(i), base=plans[i].n
 const override=[
  {seats:1,text:0,ocr:0,memo:0,deep:0},{},
  {seats:base,text:300,ocr:30,memo:30,deep:0},
  {seats:i?base+1:1,gift:1.12,text:301,ocr:31,memo:31,deep:7},
  {seats:i?base*2:1,text:510,ocr:33,memo:45,deep:17,host:2800,ops:2100}][k]
 const q=quote({...x,...override,free,audio},{lite,deep,voice})
 console.log(JSON.stringify([q.quota.gift,q.sub,q.stopped,q.accepted.text,q.accepted.ocr,q.accepted.memo,
    ...q.lines.map(r=>r[4]),q.buy,q.list,q.credit,q.extra,q.storage,q.reserve,q.channel,q.revenue,q.direct,q.margin,q.floor]))
}
"""
    args=list(product(range(4),range(6),range(6),range(2),range(2),(0,10,156),range(5)))
    result=subprocess.run(['node','-e',script],input=json.dumps(args),capture_output=True,text=True,check=True)
    assert not result.stderr,result.stderr
    lines=result.stdout.splitlines()
    assert len(lines)==len(args)
    for inputs,line in zip(args,lines):
        actual=json.loads(line,parse_float=D)
        expected=calculate(*inputs)
        assert expected==actual,(inputs,expected,actual)
    print('Decimal',len(args),'cases ×',len(expected),'values')
    return len(args)

if __name__=='__main__':
    verify()
