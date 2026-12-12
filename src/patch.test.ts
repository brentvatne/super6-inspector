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
    b[0x8fa]=b[0x8fb]=1;
    const p=parsePatch(b,'patch_banks/b2/p8_<Long & Name>.s6');
    expect(p.bank).toBe('B2');expect(p.slot).toBe('8');expect(p.name).toBe('<Long & Name>');
    expect(value(p,'mix.balance').normalized).toBeNull();expect(value(p,'dds2.wave').text).toBe('Unknown (255)');
    expect(value(p,'filter.hpf')).toMatchObject({raw:257, confidence:'unknown'});expect(p.warnings).toHaveLength(1);
    b[0]=0;expect(p.bytes[0]).not.toBe(0);
    const report=jsonReport(p);expect(report.parameters.find(v=>v.id==='filter.hpf')).toMatchObject({raw:257,byteLength:2});
    expect(markdownReport(p)).toContain('Unknown');
  });
  test('flag pairs preserve byte order, polarity and invalid states',()=>{
    const b=synthetic(), v=new DataView(b.buffer);
    const cases: [string, number, (string|null)[]][]=[
      ['filter.hpf',0x8fa,['Off','Fix','Track',null]],
      ['dds.target',0x8d6,[null,'DDS 1','DDS 2','Both']],
      ['dds.pwmSource',0x8d8,[null,'LFO 1','ENV 1','Both']],
      ['filter.source',0x8dc,[null,'ENV 1','ENV 2','1 + 2']],
      ['voice.bendTarget',0x8fc,['Both','DDS 2','DDS 1',null]],
      ['lfo2.dds',0x8fe,['Both','DDS 2','DDS 1',null]],
    ];
    for(const [id,offset,labels] of cases) for(const [i,raw] of [0,1,256,257,2].entries()){
      v.setUint16(offset,raw,true);
      const reading=value(parsePatch(b),id);
      expect(reading.raw).toBe(raw);
      expect(reading.text).toBe(labels[i]??`Unknown (${raw})`);
      if(!labels[i]) expect(reading.code).toBeUndefined();
    }
  });
  test('older revisions expose only the LFO 2 filter coefficient and omit the fixed cutoff',()=>{
    const b=synthetic();
    new DataView(b.buffer).setUint16(0x5c4,800,true);
    for(const rev of [2,3]) {
      b[36]=rev;
      const p=parsePatch(b);
      expect(value(p,'filter.hpfCutoff').raw).toBeNull();
      expect(jsonReport(p).parameters.find(v=>v.id==='filter.hpfCutoff')).toMatchObject({raw:null,offset:null,byteLength:0});
      expect(value(p,'lfo2.vcf')).toMatchObject({raw:800,text:'Raw 800',normalized:null,definition:{kind:'raw',offset:0x5c4}});
    }
    b[36]=4;
    expect(value(parsePatch(b),'lfo2.vcf')).toMatchObject({raw:0,normalized:0,definition:{offset:0x932}});
  });
  test('warns about unmapped modulation words without inventing a route',()=>{
    const b=synthetic();
    new DataView(b.buffer).setInt16(0x9f4,-123,true);
    const p=parsePatch(b);
    expect(p.amounts).toHaveLength(0);
    expect(jsonReport(p).warnings[0]).toContain('0x9F4 (raw -123)');
    expect(markdownReport(p)).toContain('0x9F4 (raw -123)');
  });
  test('range and clock settings change the meaning of unchanged controls',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    b[0x8c7]=2; b[0x8cd]=3;
    v.setUint16(0x924,7<<11,true); v.setUint16(0x926,10<<11,true);
    const free=parsePatch(b);
    expect(value(free,'dds2.mode').text).toBe('Sync');
    expect(value(free,'dds.cross').text).toContain('DDS 1 → DDS 2');
    b[0x8cd]=0; b[0x8e8]=1;
    const synced=parsePatch(b);
    expect(value(synced,'dds2.mode').text).toBe('Audio in');
    expect(value(synced,'dds.cross').text).toContain('DDS 2 → DDS 1');
    expect(value(synced,'delay.time').text).toContain('Dotted 1/8');
    expect(value(synced,'lfo1.rate').text).toContain('1/4');
    expect(compare(free,synced).map(v=>v.left.definition.id)).toEqual(['dds2.range','dds2.mode','dds.cross','lfo1.rate','delay.time','arp.sync']);
    b[0x8f5]=4; b[0x8cd]=255;
    expect(value(parsePatch(b),'lfo1.rate').text).toBe(value(free,'lfo1.rate').text);
    expect(value(parsePatch(b),'dds2.mode').confidence).toBe('unknown');
  });
  test('conflicting delay words remain visible in comparisons and reports',()=>{
    const b=synthetic();
    const first=parsePatch(b);
    new DataView(b.buffer).setUint16(0x4b84,30459,true);
    const patch=parsePatch(b);
    expect(value(patch,'delay.feedback')).toMatchObject({raw:0,mirror:30459,confidence:'unknown',normalized:null});
    expect(compare(first,patch)).toHaveLength(1);
    expect(jsonReport(patch).parameters.find(p=>p.id==='delay.feedback')?.alternateRaw).toBe(30459);
    expect(value(patch,'delay.feedback').estimate).toBeUndefined();
    new DataView(b.buffer).setUint16(0x4c84,30459,true);
    const shared=parsePatch(b);
    expect(value(shared,'delay.feedback')).toMatchObject({raw:0,mirror:30459,copy:30459,estimate:30459/32767,normalized:null,confidence:'unknown'});
    expect(compare(patch,shared)).toHaveLength(1);
    expect(markdownReport(shared)).toContain('Shared 9.3 (0 / 30459)');
  });
  test('the LFO 1 rate and phase describe the selected mode',()=>{
    const b=synthetic();
    b[0x8f5]=2;
    new DataView(b.buffer).setUint16(0x924,32767,true);
    const random=parsePatch(b);
    expect(value(random,'lfo1.phase').text).toContain('Pan spread');
    expect(value(random,'lfo1.rate').text).toBe('10.0');
    b[0x8c4]=1; b[0x4b60]=1;
    expect(value(parsePatch(b),'lfo1.rate').text).toContain('White noise');
    expect(value(parsePatch(b),'lfo1.phase').text).toBe('0.0');
  });
  test('partial LFO 2 labels preserve differences in the possible aftertouch flag',()=>{
    const b=synthetic();
    b[0x8f2]=1;
    const first=parsePatch(b);
    b[0x8f3]=1;
    const second=parsePatch(b);
    expect(value(first,'lfo2.mode')).toMatchObject({raw:1,text:'Triggered'});
    expect(value(second,'lfo2.mode')).toMatchObject({raw:257,text:'Triggered'});
    expect(compare(first,second)).toHaveLength(1);
    b[0x8f3]=2;
    expect(value(parsePatch(b),'lfo2.mode').confidence).toBe('unknown');
  });
  test('fader estimates invert the squared table without rescaling stored levels',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    for(const a of [0x120,0xf4,0xf8]) v.setUint16(a,6625,true);
    const patch=parsePatch(b);
    for(const id of ['lfo1.phase','env2.sustain','filter.lfo']){
      expect(value(patch,id).normalized).toBe(6625/32767);
      expect(value(patch,id).estimate).toBeCloseTo(.4517,4);
    }
    v.setUint16(0x120,6626,true);
    expect(value(parsePatch(b),'lfo1.phase').estimate).toBeUndefined();
  });
  test('comparison includes exact raw differences hidden by rounded values',()=>{
    const a=synthetic(),b=a.slice();new DataView(b.buffer).setUint16(0x910,1,true);
    const p=parsePatch(a),q=parsePatch(b);expect(value(p,'mix.balance').text).toBe(value(q,'mix.balance').text);
    expect(compare(p,q)).toHaveLength(1);expect(byteDifferences(p,q)).toBe(1);expect(byteDifferences(p,p)).toBe(0);
  });
  test('only observed second-bank wave slots get labels',()=>{
    const b=synthetic();
    for(const code of [41,46,47]) {
      b[0x8c0]=code;
      expect(value(parsePatch(b),'dds1.wave').text).toBe('Wave '+(code-16));
    }
    b[0x8c0]=21;
    expect(value(parsePatch(b),'dds1.wave').code).toBeUndefined();
    b[0x8c0]=42;b[0x8c1]=3;
    expect(value(parsePatch(b),'dds1.wave').text).toBe('Unknown (42)');
    expect(value(parsePatch(b),'dds1.super').confidence).toBe('unknown');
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
  test('Canada agrees with the additional published filter and oscillator readout',async()=>{
    const p=parsePatch(await read('e1/p3_Canada_MJ.s6'));
    expect(['dds1.wave','dds2.mode','filter.hpf','filter.source'].map(id=>value(p,id).text)).toEqual(['Wave C','Normal','Fix','ENV 1']);
    expect(['dds2.tune','filter.cutoff','filter.resonance'].map(id=>value(p,id).raw)).toEqual([15639,6991,2565]);
  });
});
