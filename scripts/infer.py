from pathlib import Path
from collections import defaultdict
root=Path(__file__).resolve().parents[2]/'patch_banks'
# Transcribed from MOOGelPackung's factory overview; edited yellow cells excluded.
rows={
'a1':['p1 b -','p1 b - a','p1 - -','leg b -','p1 - 12','p1 b - a','p1 b -','leg b -'],
'b1':['p1 b 12','u2 b 2','p1 - -','u3 b 2','p1 b - a','u4 b 1','p1 b - a','p1 b 12'],
'c1':['p1 b 12','leg b -','p1 b 12','p1 b 12','p1 b 1','u2 b 2 a','p1 b 2','u2 b 2 a'],
'd1':['p1 b 1',None,'p1 b 1','solo b 1','p1 b 2','p1 b -','p1 b 2','u2 b 1'],
'e1':['p1 b 2','solo b 1','p1 b 12','p2 b 2','p1 b -','p1 b 2','p1 b 2','solo b 1'],
'f1':['solo b -','p1 b 12','p1 b 2','p1 b 12','p1 b -','p1 b 2',None,'p1 b 2'],
'g1':['p1 b 2','p1 - 2','p1 - 12','u2 b 1','p2 - 1','leg b 2','p1 - 2','p1 - 1'],
'h1':['p1 b 12','u2 b -','p1 b - a','p1 - 2','p1 - 2','p1 - 12','u3 b - a','u5 b 1']}
records=[]
for bank,items in rows.items():
 for i,t in enumerate(items):
  if t:records.append((next((root/bank).glob(f'p{i+1}_*')).read_bytes(),t.split()))
for field in range(4):
 matches=[]
 for off in range(192,19840):
  pairs=defaultdict(list)
  for b,vs in records:pairs[b[off]].append((vs[field][0] if field==0 and vs[field].startswith('u') else vs[field]) if field<len(vs) else '-')
  score=sum(max(v.count(x) for x in set(v)) for v in pairs.values())
  if len(pairs)<=6 and score>=len(records)-3: matches.append((score,hex(off),{k:sorted(set(v)) for k,v in pairs.items()}))
 print(field, sorted(matches,reverse=True)[:8])
