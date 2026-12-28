"""Independent, fixed-seed review of cent precision and both sides of the break-even boundary."""
from money import PACK
from decimal import Decimal as D, ROUND_HALF_UP
from random import Random
from collections import Counter
from itertools import product
import json,subprocess
def cash(d):return D(d).quantize(D('.01'),rounding=ROUND_HALF_UP)
models=[(D('.2'),D('.8')),(D(2),D(8)),(D(2),D(8)),(D(1),D(4)),(D(9),D(27)),(D('4.5'),D('13.5'))]
def cost(route,in_,out,n=1):
 a,b=models[route];return D(n)*(a*in_+b*out)/1000000
params=[(1,99,0,20,0,28),(5,399,59,50,10,100),(10,1299,69,120,12,400),(20,4999,89,400,20,1750)]
cases=[]
for i in range(4):
 default,base,e,g,sg,serve=params[i]
 for seats in ({1} if i==0 else {1, default-1, default,default+1,20,25,5000}):
  for t,m,o,d,a in [(120,20,10,10,10),(0,0,0,0,0),(300,30,30,0,0),(301,31,31,0,0),(800,350,110,40,1),(50000,5000,5000,5000,1488),(0,0,0,0,3),(5,1,1,0,0)]:
   for v,l,h,free in product(range(2),range(6),range(6),range(2)):
    cases.append((i,seats,t,m,o,d,a,v,l,h,free,base,g,serve,0,0,10,0.002,.6))
r=Random(500)
for _ in range(4096):
 i=r.randrange(4);seats=1 if not i else r.randint(1,5000)
 cases.append((i,seats,r.randint(0,50000),r.randint(0,5000),r.randint(0,5000),r.randint(0,5000),r.randint(0,1488),r.randrange(2),r.randrange(6),r.randrange(6),r.randrange(2),*[r.randint(0,100000000)*.01 for j in range(5)],r.randint(0,1000)/10,r.randint(0,100000)/1000,r.randint(0,200)/10))
cases=[tuple(round(v,3) if type(v)==float else v for v in case) for case in cases]
js=(PACK/'pilot-policy.js').read_text()+'\n'+(PACK/'ledger.js').read_text()+"""
const test=JSON.parse(require('fs').readFileSync(0,'utf8'))
for (let [i,seats,text,memo,ocr,deep,audio,voice,lite,high,free,base,gift,serve,host,ops,reserve,storage,fee] of test) {
 let q=quote({i,seats,text,memo,ocr,deep,audio,free,base,gift,serve,host,ops,reserve,storage,fee},{voice,lite,deep:high});
 console.log(JSON.stringify([q.quota.gift,q.quota.count,q.seatFee,q.accepted.text,q.accepted.ocr,q.accepted.memo,q.stopped,q.list,q.credit,q.extra,q.revenue,q.buy,q.direct,q.margin,q.floor]))
}
"""
chk=subprocess.run(['node','-e',js],input=json.dumps(cases),text=True,capture_output=True,check=True)
errors=Counter(); one={};n_floor=0
for case,out in zip(cases,chk.stdout.splitlines(),strict=True):
 i,s,t,m,o,d,a,v,l,h,free,base,gift,serve,host,ops,reserve,storage,fee=case
 base,gift,serve,host,ops,reserve,storage,fee=map(lambda x: D(str(x)),(base,gift,serve,host,ops,reserve,storage,fee))
 n,_,e,_,sg,_=params[i]
 count=max(s,n);plus=s-n if s>n else 0
 monthly=gift+plus*sg
 at,ao,am=min(t*s,300*count),min(o*s,30*count),min(m*s,30*count)
 cut=s*(t+m+o)-at-ao-am
 listprice=s*(d*D('.30')+a*D(3))
 credit=min(monthly,listprice)
 over=0 if free else listprice-credit
 revenue=base+plus*e+host+over
 asr=[D('.00022'),D('.00008')][v]
 buy=sum(map(cash,[cost(l,3000,500,at),cost(h,12000,1500,d*s),asr*1800*a*s,cost(l,10000,1000,a*s),D('.00085')*ao,am*(asr*120+cost(l,1000,300))]))
 direct=serve+ops+cash(buy*reserve/100)+buy+cash(storage*(30*a*s+2*am))+cash(revenue*fee/100)
 expected=(monthly,count,plus*e,at,ao,am,cut,listprice,credit,over,revenue,buy,direct,revenue-direct)
 got=json.loads(out,parse_float=D)
 for field,x,y in zip('gift count seat_fee text ocr memo cut listprice credit over revenue buy cost margin'.split(),expected,got[:-1],strict=True):
  if x!=y:
   errors[field]+=1;one.setdefault(field,(case,x,y))
 minimum=got[-1]
 alt=lambda z:(revenue-base+z)-direct+cash(revenue*fee/100)-cash((revenue-base+z)*fee/100)
 if alt(minimum)<0:errors['floor_too_low']+=1;one.setdefault('floor_too_low',(case,minimum,alt(minimum)))
 elif minimum>0 and alt(minimum-D('.01'))>=0:
  n_floor+=1;one.setdefault('floor_high_1cent',(case,minimum,alt(minimum-D('.01'))))
print('cases',len(cases),'mismatches',errors,'floor_high',n_floor, 'consoles',chk.stderr[:80])
for k,v in one.items():print(k,v)

if errors or n_floor or chk.stderr or len(cases)!=28288:raise SystemExit(1)
