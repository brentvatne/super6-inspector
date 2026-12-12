import {describe, test, expect} from 'bun:test';
import {readdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {parsePatch, value, compare, byteDifferences, jsonReport, markdownReport, FILE_SIZE} from './patch.ts';
const root=resolve(import.meta.dir,'../../patch_banks');
const factoryFiles:string[]=[];
try {for(const bank of await readdir(root)) if(/^[a-h][12]$/i.test(bank)) for(const file of await readdir(join(root,bank))) if(file.endsWith('.s6')) factoryFiles.push(`${bank}/${file}`);} catch(error) {if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
const read=async(path:string)=>new Uint8Array(await Bun.file(join(root,path)).arrayBuffer());
function synthetic() {
  const b=new Uint8Array(FILE_SIZE),v=new DataView(b.buffer),enc=new TextEncoder();
  b.set(enc.encode('Synthetic patch'));b.set(enc.encode('SUPER6'),64);
  v.setUint32(36,4,true);v.setUint32(40,FILE_SIZE,true);v.setUint32(44,3200,true);
  for(let i=0;i<6;i++)b.set(enc.encode('SUPER6 PATCH'),96+i*3200);
  return b;
}
describe('reader',()=>{
  test('validates signatures, supported revision and complete size',()=>{
    const good=synthetic();expect(parsePatch(good).bytes.length).toBe(FILE_SIZE);
    expect(()=>parsePatch(good.slice(0,-1))).toThrow('file size');
    expect(()=>parsePatch(new Uint8Array(FILE_SIZE))).toThrow('signature');
    const future=good.slice();new DataView(future.buffer).setUint32(36,6,true);expect(()=>parsePatch(future)).toThrow('revision 6');
    const corrupt=good.slice();corrupt[3296]=0;expect(()=>parsePatch(corrupt)).toThrow('block header 2');
    const badSize=good.slice();badSize[40]=0;expect(()=>parsePatch(badSize)).toThrow('header layout');
  });
  test('preserves bytes independently, unknowns, and out-of-range values',()=>{
    const b=synthetic(),v=new DataView(b.buffer);v.setUint16(0x910,65535,true);b[0x8c6]=255;
    const p=parsePatch(b,'patch_banks/b2/p8_<Long & Name>.s6');
    expect(p.bank).toBe('B2');expect(p.slot).toBe('8');expect(p.name).toBe('<Long & Name>');
    expect(value(p,'mix.balance').normalized).toBeNull();expect(value(p,'dds2.wave').text).toBe('Unknown (255)');
    expect(value(p,'filter.hpf').raw).toBeNull();expect(p.warnings).toHaveLength(1);
    b[0]=0;expect(p.bytes[0]).not.toBe(0);
    const report=jsonReport(p);expect(report.parameters.find(v=>v.id==='filter.hpf')?.raw).toBeNull();
    expect(markdownReport(p)).toContain('Unknown');
  });
  test('conflicting delay words remain visible in comparisons and reports',()=>{
    const b=synthetic();
    const first=parsePatch(b);
    new DataView(b.buffer).setUint16(0x4b84,30459,true);
    const patch=parsePatch(b);
    expect(value(patch,'delay.feedback')).toMatchObject({raw:0,mirror:30459,confidence:'unknown',normalized:null});
    expect(compare(first,patch)).toHaveLength(1);
    expect(jsonReport(patch).parameters.find(p=>p.id==='delay.feedback')?.alternateRaw).toBe(30459);
  });
  test('comparison includes exact raw differences hidden by rounded values',()=>{
    const a=synthetic(),b=a.slice();new DataView(b.buffer).setUint16(0x910,1,true);
    const p=parsePatch(a),q=parsePatch(b);expect(value(p,'mix.balance').text).toBe(value(q,'mix.balance').text);
    expect(compare(p,q)).toHaveLength(1);expect(byteDifferences(p,q)).toBe(1);expect(byteDifferences(p,p)).toBe(0);
  });
});
describe.skipIf(!factoryFiles.length)('supplied factory corpus',()=>{
  test('all 64 files parse without out-of-range mappings; stored waves have 4096 samples',async()=>{
    expect(factoryFiles).toHaveLength(64);
    for(const file of factoryFiles) {
      const input=await read(file),p=parsePatch(input,file);
      expect(p.bytes).toEqual(input);expect(p.warnings).toEqual([]);expect(p.waves[0]).toHaveLength(4096);expect(p.waves[1]).toHaveLength(4096);
      expect(p.values.filter(v=>v.confidence==='inferred').length).toBeGreaterThan(20);
      expect(p.values.every(v=>v.normalized===null || (v.normalized>=0&&v.normalized<=1))).toBe(true);
    }
  });
  // Independent published readouts, rounded to one decimal. Their author reports approximate scales.
  const references=[
    {file:'e1/p2_Sporty_Bass_MJ.s6', values:{'filter.cutoff':2.1,'arp.tempo':8.4,'mix.balance':3.9,'dds.env':0,'dds.pwm':4,'filter.resonance':0,'filter.env':10,'filter.lfo':0,'env1.attack':0,'env1.decay':4.2,'env1.sustain':4.4,'env1.release':8.1,'env2.attack':1.5,'env2.decay':10,'env2.sustain':.5,'env2.release':5.8,'lfo1.rate':0,'lfo1.phase':0,'delay.time':3.8,'delay.level':4.9,'voice.glide':.7,'voice.bend':7.7}},
    {file:'c1/p3_Starburst_Keys_DZ.s6', values:{'filter.cutoff':2.9,'arp.tempo':3.1,'mix.balance':4.5,'dds.env':1,'dds.pwm':0,'filter.resonance':3,'filter.env':8.4,'filter.lfo':0,'env1.attack':0,'env1.decay':5.2,'env1.sustain':8.4,'env1.release':10,'env2.attack':1.5,'env2.decay':6.7,'env2.sustain':3.5,'env2.release':7.2,'lfo1.rate':6.9,'lfo1.phase':2.6,'delay.time':3.5,'delay.level':3.8,'voice.glide':0,'voice.bend':0}},
    {file:'g1/p3_Crickets_BC.s6', values:{'filter.cutoff':2.1,'arp.tempo':1.3,'mix.balance':4.6,'dds.env':0,'dds.pwm':0,'filter.resonance':1.1,'filter.env':5.9,'filter.lfo':1.9,'env1.attack':1.3,'env1.decay':2.9,'env1.sustain':7.4,'env1.release':.4,'env2.attack':6.5,'env2.decay':7.5,'env2.sustain':10,'env2.release':7.9,'lfo1.rate':4.3,'lfo1.phase':1.7,'delay.time':10,'delay.level':9.2,'voice.glide':0,'voice.bend':0}},
  ];
  for(const r of references)test(`continuous readings match ${r.file}`,async()=>{
    const p=parsePatch(await read(r.file));
    for(const [id,expected]of Object.entries(r.values))expect(Math.abs(value(p,id).normalized!*10-expected)).toBeLessThan(.06);
  });
  test('enumerations match all three detailed reference screenshots',async()=>{
    const expected=[['32′','2′','Saw','Normal','I','Solo','On','Off','Wave 8','Half'],['8′','8′','Saw','Normal','I + II','Poly 1','On','Off','Wave 7','On'],['16′','32′','Triangle','Loop','I + II','Poly 1','Off','Off','Wave B','Off']];
    const ids=['dds1.range','dds2.range','dds2.wave','env1.mode','chorus.mode','voice.mode','voice.binaural','arp.on','dds1.wave','dds1.super'];
    for(let i=0;i<references.length;i++){const p=parsePatch(await read(references[i]!.file));expect(ids.map(id=>value(p,id).text)).toEqual(expected[i]!);}
  });
  test('drive and dynamics match the published switch settings',async()=>{
    const actual=await Promise.all(references.map(async r=>{
      const p=parsePatch(await read(r.file));
      return [value(p,'filter.drive').text,value(p,'amp.dynamics').text];
    }));
    expect(actual).toEqual([['Off','Off'],['1','Half'],['1','Off']]);
  });
  test('signed modulation amounts match the detailed readouts',async()=>{
    const expected=[[6.2,-.5,3.3,4.7,5,4.3,-4.8,-1.2,4.3,-6.5],[6.4],[-7.8,-5.8,3.2,5.8,4.3]];
    for(const [i,r] of references.entries()) {
      const p=parsePatch(await read(r.file));
      expect(p.amounts.map(a=>Number(a.amount.toFixed(1)))).toEqual(expected[i]!);
    }
  });
  test('unestablished DDS 1 wave codes remain unknown',()=>{
    const b=synthetic(); b[0x8c0]=41;
    expect(value(parsePatch(b),'dds1.wave').text).toBe('Unknown (41)');
    b[0x8c1]=3;
    expect(value(parsePatch(b),'dds1.super').confidence).toBe('unknown');
  });
});
