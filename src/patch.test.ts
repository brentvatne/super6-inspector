import {describe, test, expect} from 'bun:test';
import {readdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {parsePatch, value, compare, byteDifferences, jsonReport, markdownReport, FILE_SIZE} from './patch.ts';
import {synthetic} from './synthetic.ts';
const root=resolve(import.meta.dir,'../../patch_banks');
const factoryFiles:string[]=[];
try {for(const bank of await readdir(root)) if(/^[a-h][12]$/i.test(bank)) for(const file of await readdir(join(root,bank))) if(file.endsWith('.s6')) factoryFiles.push(`${bank}/${file}`);} catch(error) {if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
const read=async(path:string)=>new Uint8Array(await Bun.file(join(root,path)).arrayBuffer());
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
  test('older filter readings expose raw coefficients only when supported',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    v.setUint16(0x5c4,800,true);
    v.setUint16(0x5d4,800,true);
    v.setUint16(0x538,21496,true);
    for(const rev of [2,3]) {
      b[36]=rev;
      b[0x8fa]=0;
      v.setUint16(0x53a,21496,true);
      const p=parsePatch(b);
      expect(value(p,'filter.hpfCutoff').raw).toBeNull();
      expect(jsonReport(p).parameters.find(v=>v.id==='filter.hpfCutoff')).toMatchObject({raw:null,offset:null,byteLength:0});
      expect(value(p,'lfo2.vcf')).toMatchObject({raw:800,text:'Raw 800 · ≈2.9/10',estimate:9565/32767,normalized:null,definition:{kind:'raw',offset:0x5c4}});
      v.setUint16(0x8fa,256,true);
      expect(value(parsePatch(b),'filter.hpfCutoff').raw).toBeNull();
      v.setUint16(0x8fa,1,true);
      const fix=value(parsePatch(b),'filter.hpfCutoff');
      expect(fix).toMatchObject({raw:21496,normalized:null,definition:{kind:'raw',offset:0x538}});
      expect(fix.estimate).toBeUndefined();
      v.setUint16(0x53a,0,true);
      expect(value(parsePatch(b),'filter.hpfCutoff').raw).toBeNull();
    }
    b[36]=4;
    expect(value(parsePatch(b),'lfo2.vcf')).toMatchObject({raw:0,normalized:0,mirror:800,definition:{offset:0x932}});
    expect(value(parsePatch(b),'filter.hpfCutoff').definition.offset).toBe(0x930);
  });
  test('recognizes both LFO 2 filter conversions without estimating absent depths',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    for(const [input,squared,other] of [[10026,833,879],[17562,2708,2697],[5896,261,304],[7770,478,528]] as const) {
      v.setUint16(0x932,input,true);
      for(const coefficient of [squared,other]) {
        v.setUint16(0x5c4,coefficient,true);
        v.setUint16(0x5d4,coefficient,true);
        expect(value(parsePatch(b),'lfo2.vcf')).toMatchObject({raw:input,confidence:'inferred',normalized:input/32767});
      }
    }
    b[36]=3;
    v.setUint16(0x5c4,5063,true);
    expect(value(parsePatch(b),'lfo2.vcf').estimate).toBeUndefined();
    v.setUint16(0x5d4,5063,true);
    expect(jsonReport(parsePatch(b)).parameters.find(v=>v.id==='lfo2.vcf')).toMatchObject({raw:5063,offset:0x5c4,estimatedPosition:24063/32767});
    for(const coefficient of [0,9387,65535]) {
      v.setUint16(0x5c4,coefficient,true);
      v.setUint16(0x5d4,coefficient,true);
      const depth=value(parsePatch(b),'lfo2.vcf');
      expect(depth.estimate).toBeUndefined();
      expect(depth.text).toBe('Raw '+coefficient);
    }
  });
  test('warns about unmapped modulation words without inventing a route',()=>{
    const b=synthetic();
    new DataView(b.buffer).setInt16(0xa24,-123,true);
    const p=parsePatch(b);
    expect(p.amounts).toHaveLength(0);
    expect(jsonReport(p).warnings[0]).toContain('0xA24 (raw -123)');
    expect(markdownReport(p)).toContain('0xA24 (raw -123)');
  });
  test('preserves competing fixed and direct modulation amounts',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    v.setInt16(0x968,-32768,true);
    v.setInt16(0x9e8,-27080,true);
    v.setInt16(0x9ea,1240,true);
    const p=parsePatch(b);
    expect(p.amounts.map(a=>a.raw)).toEqual([-32768,-27080,1240]);
    expect(p.warnings).toHaveLength(1);
    expect(jsonReport(p).warnings[0]).toContain('Aftertouch → LFO 1 rate');
    expect(markdownReport(p)).toContain('-32768 at 0x968 and -27080 at 0x9E8');
    v.setInt16(0x9e8,-32768,true);
    expect(parsePatch(b).warnings).toEqual([]);
  });
  test('distinguishes a matching route, a panel depth and an unexplained coefficient',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x968,-32768,true); v.setInt16(0x9e8,-27080,true);
    v.setInt16(0x9b6,-5256,true); v.setInt16(0x4ba2,-675,true);
    v.setInt16(0xae2,32294,true); v.setInt16(0x902,32767,true);
    for (let k=0;k<6*3200;k+=3200) {
      v.setInt16(k+0x31a,-13540,true);
      v.setInt16(k+0x5c2,2047,true); v.setInt16(k+0x5d2,2047,true);
    }
    const p=parsePatch(b);
    expect(jsonReport(p).modulation.amounts.map(a=>[a.coefficient,a.match,a.otherOffset])).toEqual([
      [-13540,'other',0x9e8],[-675,'unknown',undefined],[-13540,'assignment',undefined],[2047,'panel',undefined],
    ]);
    expect(p.warnings[0]).toContain('matches 0x9E8');
    expect(markdownReport(p)).toContain('Coefficient matches panel depth');
    v.setInt16(5*3200+0x5d2,0,true);
    expect(parsePatch(b).amounts.at(-1)).toMatchObject({raw:32294,coefficient:null,match:'unknown'});
  });
  test('revision 8 checks signed voice cutoff without changing the slider or comparisons',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    b[0x8de]=1;
    v.setInt16(0x916,3275,true);
    // The LFO constrains drift to -3. The right oscillator permits 2 or 3.
    v.setInt16(0x21a,-8192,true); v.setInt16(0x51a,3,true);
    v.setInt16(0x1d0,4096,true); v.setInt16(0x4d0,1,true);
    v.setInt16(0x1c4,4096,true); v.setInt16(0x1d4,-4096,true);
    v.setInt16(0x4c4,-6,true); v.setInt16(0x4d4,-5,true);
    const a=parsePatch(b),cutoff=value(a,'filter.cutoff');
    expect(cutoff.raw).toBe(3275);
    expect(cutoff.normalized).toBe(3275/22937);
    expect(cutoff.snapshot?.base).toBe(-4);
    expect(cutoff.snapshot?.voices[0]).toEqual({
      left:{raw:-6,predicted:[-6,-6]},right:{raw:-5,predicted:[-6,-5]},
    });
    v.setInt16(0x4c4,-6883,true);
    const changed=parsePatch(b);
    expect(compare(a,changed)).toEqual([]);
    expect(markdownReport(changed)).toContain('Voice 1 left expected -6');
    expect(jsonReport(changed).parameters.find(x=>x.id==='filter.cutoff')?.snapshot?.voices[0]?.left)
      .toEqual({raw:-6883,predicted:[-6,-6]});
    b[0x8de]=3;
    expect(value(parsePatch(b),'filter.cutoff').snapshot?.base).toBeNull();
    b[36]=7;
    expect(value(parsePatch(b),'filter.cutoff').snapshot).toBeUndefined();
  });
  test('cutoff combines drift, velocity and pedal before rounding and requires independent inputs',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    b[0x8df]=2;
    v.setInt16(0x916,9,true);
    v.setInt16(0x21a,8192,true); v.setInt16(0x51a,1,true);
    v.setInt16(0x4cc,6656,true); v.setInt16(0x918,15360,true);
    v.setInt16(0x1c4,4096,true); v.setInt16(0x144,5,true); v.setInt16(0x244,4,true);
    v.setInt16(0xb3a,128,true);
    for (let k=0;k<6*3200;k+=3200) {
      v.setInt16(k+0x2be,128,true); v.setInt16(k+0x910,100,true); v.setInt16(k+0x53e,107,true);
    }
    const predicted=()=>value(parsePatch(b),'filter.cutoff').snapshot!.voices[0]!.left.predicted;
    expect(predicted()).toEqual([9,9]);
    expect(jsonReport(parsePatch(b)).modulation.note).toContain('RBN-1');
    v.setInt16(5*3200+0x53e,108,true);
    expect(predicted()).toBeNull();
    v.setInt16(0xb3a,0,true); v.setInt16(0x244,0,true);
    expect(jsonReport(parsePatch(b)).modulation.note).not.toContain('RBN-1');
    v.setInt16(0x4cc,0,true);
    expect(predicted()).toBeNull();
    b[0x8df]=0;
    v.setInt16(0x1a4,128,true); v.setInt16(0x524,20,true);
    expect(predicted()).toEqual([9,9]);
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
    expect(compare(free,synced).map(v=>v.left.definition.id)).toEqual(['dds2.range','dds2.mode','dds2.tune','dds.cross','lfo1.rate','delay.time','arp.sync']);
    b[0x8c8]=0; b[0x8f5]=4; b[0x8cd]=255;
    expect(value(parsePatch(b),'lfo1.rate').text).toBe(value(free,'lfo1.rate').text);
    expect(value(parsePatch(b),'dds2.mode').confidence).toBe('unknown');
  });
  test('DDS 2 intervals use the saved pitch scale only in pitched ranges',()=>{
    const b=synthetic(8);
    const v=new DataView(b.buffer);
    b[0x8cd]=2;
    v.setUint16(0x914,32766,true);
    const old=synthetic();
    old[0x8cd]=2;
    new DataView(old.buffer).setUint16(0x914,32766,true);
    const short=parsePatch(old);
    expect(value(short,'dds2.tune').text).toBe('Raw 32766 · ≈+10.08 semitones from center');
    b[36]=6;
    const tune=()=>value(parsePatch(b),'dds2.tune');
    expect(tune().text).toBe(value(short,'dds2.tune').text);
    b[36]=7;
    expect(tune()).toMatchObject({raw:32766,normalized:null,text:'Raw 32766 · ≈+7.00 semitones from center'});
    v.setUint16(0x914,0,true);
    expect(tune().text).toContain('≈-7.00');
    v.setUint16(0x914,16383,true);
    expect(tune().text).toContain('≈0.00');
    v.setUint16(0x914,34123,true);
    expect(tune().text).toBe('Raw 34123');
    expect(tune().estimate).toBeUndefined();
    v.setUint16(0x914,16594,true);
    for(const range of [0,6,255]) {
      b[0x8cd]=range;
      expect(tune().text).toBe('Raw 16594');
    }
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
  test('keeps the panel input when the captured envelope, drift or filter differs',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    v.setUint16(0x920,4915,true); v.setUint16(0xee,4915,true);
    v.setUint16(0x92e,6553,true); v.setUint16(0x106,216,true);
    v.setUint16(0x932,10026,true); v.setUint16(0x5c4,833,true); v.setUint16(0x5d4,833,true);
    const a=parsePatch(b);
    v.setUint16(0xee,4095,true); v.setUint16(0x106,0,true); v.setUint16(0x5c4,880,true);
    const p=parsePatch(b);
    expect(compare(a,p).map(d=>d.left.definition.id)).toEqual(['env2.attack','lfo2.vcf','voice.drift']);
    expect(value(p,'env2.attack')).toMatchObject({raw:4915,normalized:4915/32767,mirror:4095,confidence:'unknown'});
    expect(value(p,'voice.drift').text).toContain('Drift depth 0');
    expect(markdownReport(p)).toContain('Panel 1.5 · Voice base 1.2 (4095)');
    expect(jsonReport(p).parameters.find(d=>d.id==='lfo2.vcf')).toMatchObject({raw:10026,alternateRaw:880,alternateOffset:0x5c4});
    v.setUint16(0x4ee,9999,true);
    expect(compare(p,parsePatch(b))).toHaveLength(0);
  });
  test('only estimates missing PW / detune when both early Super spreads agree',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    const detune=()=>value(parsePatch(b),'dds1.detune');
    b[36]=2; b[0x8c1]=1;
    v.setUint16(0xea,24917,true);
    v.setUint16(0xca,17,true);
    expect(detune().estimate).toBeUndefined();
    v.setUint16(0xda,17,true);
    expect(detune()).toMatchObject({raw:0,mirror:24917,estimate:17066.5/32767,confidence:'unknown'});
    expect(detune().text).toContain('≈5.2/10');
    b[0x8c1]=0;
    expect(detune().estimate).toBeUndefined();
    b[0x8c1]=1; b[36]=4;
    expect(detune().estimate).toBeUndefined();
    for(const input of [17066,17067]){
      v.setUint16(0x92c,input,true);
      expect(detune().mirror).toBeUndefined();
    }
  });
  test('checks the bend coefficients only for a known destination',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    const bend=()=>value(parsePatch(b),'voice.bend');
    v.setUint16(0x900,17804,true);
    expect(bend()).toMatchObject({raw:17804,mirror:0,confidence:'unknown'});
    expect(bend().text).toContain('Bend coefficients 0 / 0');
    v.setUint16(0x3c0,331,true);
    expect(bend().text).toContain('Bend coefficients 331 / 0');
    b[0x8fd]=1;
    expect(bend().mirror).toBeUndefined();
    b[0x8fc]=1;
    expect(bend().mirror).toBeUndefined();
    b[0x8fd]=0;
    v.setUint16(0x3c0,0,true); v.setUint16(0x3c2,331,true);
    expect(bend().mirror).toBeUndefined();
  });
  test('checks the stored delay level against shared time and feedback',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    const level=()=>value(parsePatch(b),'delay.level');
    v.setUint16(0x928,26236,true); v.setUint16(0x4b82,7845,true); v.setUint16(0x4b84,11601,true);
    v.setUint16(0x4b80,25050,true); v.setUint16(0x4c80,25050,true);
    expect(level().text).toContain('Stored level 25050 (expected 26096)');
    v.setUint16(0x4b82,5230,true);
    expect(level().mirror).toBeUndefined();
    v.setUint16(0x928,12586,true); v.setUint16(0x4b82,1649,true); v.setUint16(0x4b84,30459,true);
    v.setUint16(0x4b80,10199,true); v.setUint16(0x4c80,10199,true);
    expect(level().mirror).toBeUndefined();
    // Both direct and adjusted delay levels occur in revision 4.
    v.setUint16(0x4b9c,32767,true); v.setUint16(0x4c9c,32767,true);
    expect(level().mirror).toBe(10199);
    v.setUint16(0x4b80,12586,true);
    expect(level().mirror).toBeUndefined();
  });
  test('checks synced selectors against base times only when the clock applies',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    b[0x8e8]=1; v.setUint16(0x4b96,8423,true); v.setUint16(0x4c96,8423,true);
    v.setUint16(0x924,23096,true); v.setUint16(0x11a,13240,true);
    v.setUint16(0x926,21794,true); v.setUint16(0x4b82,5471,true);
    const p=parsePatch(b);
    expect(value(p,'delay.time').text).toContain('Dotted 1/8 · Stored ≈ 1/8');
    expect(value(p,'lfo1.rate').text).toContain('Dotted 1/16 · Stored raw 13240');
    v.setUint16(0x4c96,7680,true);
    const uncertain=parsePatch(b);
    expect(value(uncertain,'arp.tempo').mirror).toBe(7680);
    expect(value(uncertain,'delay.time').mirror).toBeUndefined();
    expect(value(uncertain,'lfo1.rate').mirror).toBeUndefined();
    v.setUint16(0x4c96,8423,true);
    b[0x8c8]=0; b[0x8c9]=255; b[0x8f5]=5;
    expect(value(parsePatch(b),'lfo1.rate').mirror).toBeUndefined();
    b[0x8c8]=255; b[0x8c9]=0; b[0x8f5]=0; b[0x8e8]=0;
    expect(value(parsePatch(b),'delay.time').mirror).toBeUndefined();
    b[0x8e8]=1; b[36]=2;
    v.setUint16(0x924,21383,true); v.setUint16(0x11a,14630,true);
    v.setUint16(0x4b96,8497,true); v.setUint16(0x4c96,8497,true);
    expect(value(parsePatch(b),'lfo1.rate').mirror).toBeUndefined();
  });
  test('estimates internal tempo only from matching in-range copies',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    const tempo=()=>value(parsePatch(b),'arp.tempo');
    for(const [raw,bpm] of [[4736,'74'],[7664,'119.8'],[19199,'300']] as const) {
      v.setUint16(0x4b96,raw,true); v.setUint16(0x4c96,raw,true);
      expect(tempo().text).toContain('≈'+bpm+' BPM');
    }
    v.setUint16(0x4b96,7680,true);
    expect(tempo().text).not.toContain('BPM');
    expect(tempo().mirror).toBe(19199);
    v.setUint16(0x4b96,960,true); v.setUint16(0x4c96,960,true);
    expect(tempo().text).not.toContain('BPM');
  });
  test('rejects simultaneous normal and HF tracking flags even with a known selector',()=>{
    const b=synthetic(8);
    b[0x8c9]=255; b[0x8e8]=1;
    const unknown=parsePatch(b);
    expect(value(unknown,'lfo1.wave')).toMatchObject({raw:0,confidence:'unknown'});
    expect(value(unknown,'lfo1.mode').text).toBe('Candidate 0');
    expect(value(unknown,'lfo1.rate').text).toBe('0.0');
    b[0x8c8]=0; b[0x8f5]=5;
    expect(value(parsePatch(b),'lfo1.wave').text).toBe('HF TRK');
  });
  test('the LFO 1 rate and phase describe the selected mode',()=>{
    const b=synthetic();
    b[0x8f5]=2;
    new DataView(b.buffer).setUint16(0x924,32767,true);
    const random=parsePatch(b);
    expect(value(random,'lfo1.phase').text).toContain('Pan spread unknown');
    expect(value(random,'lfo1.rate').text).toBe('10.0');
    b[0x8c4]=1; b[0x4b60]=1;
    expect(value(parsePatch(b),'lfo1.rate').text).toContain('White noise');
    expect(value(parsePatch(b),'lfo1.phase').text).toBe('0.0');
  });
  test('LFO 2 rate uses the later scale as an estimate in earlier files',()=>{
    for (const rev of [2,3,4,5,6,7,8]) {
      const b=synthetic(rev),v=new DataView(b.buffer);
      v.setUint16(0x124,15991,true);
      const rate=value(parsePatch(b),'lfo2.rate');
      expect(rate.raw).toBe(15991);
      expect(rate.definition.kind).toBe(rev<7?'raw':'level');
      expect(rev<7?rate.estimate:rate.normalized).toBe(15991/20479);
      v.setUint16(0x124,20480,true);
      expect(value(parsePatch(b),'lfo2.rate').estimate).toBeUndefined();
    }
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
    for(const code of [33,35,36,39,40,41,46,47]) {
      b[0x8c0]=code;
      expect(value(parsePatch(b),'dds1.wave').text).toBe('Wave '+(code-16));
    }
    b[0x8c0]=21;
    expect(value(parsePatch(b),'dds1.wave').text).toBe('Noise');
    b[0x8c0]=42;b[0x8c1]=3;
    expect(value(parsePatch(b),'dds1.wave').text).toBe('Unknown (42)');
    expect(value(parsePatch(b),'dds1.super').confidence).toBe('unknown');
  });
  test('reports signed VCA input separately from pitch and trigger flags from revision 6',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x934,-5273,true);
    v.setInt16(0x5c6,-1582,true);v.setInt16(0x5d6,-1582,true);
    v.setUint16(0x902,24341,true);
    const p=parsePatch(b);
    expect(jsonReport(p).parameters.find(d=>d.id==='lfo2.vca')).toMatchObject({
      signed:true,offset:0x934,raw:-5273,value:'-1.6 · VCA coefficient -1582',
    });
    expect(value(p,'lfo2.pitch')).toMatchObject({mirror:0,raw:24341,confidence:'unknown'});
    v.setUint16(0x5c0,873,true); v.setUint16(0x5c2,873,true);
    expect(value(parsePatch(b),'lfo2.pitch').mirror).toBeUndefined();
    for(const rev of [6,7,8]) {
      b[36]=rev;
      expect(value(parsePatch(b),'lfo2.vca')).toMatchObject({raw:-5273,normalized:-5273/32767,confidence:'inferred'});
    }
    expect(value(parsePatch(synthetic()),'lfo2.vca').raw).toBeNull();
  });
  test('keeps signed depths and the destination when each LFO 2 switch is off',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setUint16(0x902,24341,true); v.setInt16(0x932,5745,true); v.setInt16(0x934,-5509,true);
    b[0x8e7]=b[0x8c5]=b[0x8cb]=0;
    const off=parsePatch(b);
    expect(value(off,'lfo2.dds').text).toBe('Both');
    for(const id of ['ddsOn','vcfOn','vcaOn']) expect(value(off,'lfo2.'+id).text).toBe('Off');
    for(const id of ['pitch','vcf','vca']) expect(value(off,'lfo2.'+id).confidence).toBe('inferred');
    expect(value(off,'lfo2.vca').raw).toBe(-5509);
    b[0x8c5]=1;
    v.setInt16(0x932,-9302,true); v.setInt16(0x5c4,-709,true); v.setInt16(0x5d4,-709,true);
    v.setInt16(0x3c4,-6220,true);
    const signed=parsePatch(b);
    expect(value(signed,'lfo2.vcf')).toMatchObject({raw:-9302,normalized:-9302/32767,confidence:'inferred'});
    expect(value(signed,'voice.filterBend').raw).toBe(-6220);
    v.setInt16(0x5d4,0,true);
    expect(value(parsePatch(b),'lfo2.vcf')).toMatchObject({mirror:-709,confidence:'unknown'});
    b[0x8cb]=2;
    expect(value(parsePatch(b),'lfo2.vcaOn').confidence).toBe('unknown');
  });
  test('checks wheel amounts against shared and per-voice coefficients',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x8d82,-6221,true); v.setInt16(0x8dc6,5745,true); v.setInt16(0x8e16,-17599,true);
    v.setInt16(0x4c20,5745,true);
    for(let i=0;i<6;i++) {
      v.setInt16(0x39a+i*3200,-3111,true);
      v.setInt16(0x346+i*3200,-528,true); v.setInt16(0x356+i*3200,-528,true);
    }
    const p=parsePatch(b);
    expect(p.warnings).toEqual([]);
    expect(p.amounts.map(a=>[a.source,a.destination,a.raw])).toEqual([
      ['Mod wheel','LFO 1 rate',-6221],['Mod wheel','Delay level',5745],['Mod wheel','VCA level',-17599],
    ]);
    v.setInt16(0x356+5*3200,0,true);
    expect(parsePatch(b).warnings).toEqual([expect.stringContaining('0x8E16')]);
  });
  test('requires the matching pitch coefficient and distinguishes both delay rows',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x9f4,-13094,true); v.setInt16(0xa14,32767,true);
    v.setInt16(0x9be,22338,true); v.setInt16(0x9ce,-15939,true);
    v.setInt16(0x4d42,15227,true); v.setInt16(0x4d44,-15939,true);
    expect(parsePatch(b).warnings).toEqual([expect.stringContaining('0xA14')]);
    for(let i=0;i<6;i++) v.setInt16(0x6e8+i*3200,16383,true);
    expect(parsePatch(b).amounts.map(a=>[a.source,a.destination])).toEqual([
      ['Note number','Delay time'],['Note number','Delay feedback'],['ENV 1','LFO 1 delay'],['ENV 1','LFO 1 pitch amount'],
    ]);
    v.setInt16(0xa16,768,true);
    for (let i=0;i<6;i++) v.setInt16(0x168+i*3200,384,true);
    expect(parsePatch(b).amounts.at(-1)).toMatchObject({source:'Velocity',destination:'LFO 1 pitch amount',coefficient:384,match:'assignment'});
    v.setInt16(0x168+5*3200,0,true);
    expect(parsePatch(b).warnings).toEqual([expect.stringContaining('0xA16')]);
  });
  test('identifies wheel to mix only when every stored voice agrees',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x8dd6,-24472,true);
    for(let i=0;i<6;i++)v.setInt16(0x3be+i*3200,-24472,true);
    expect(parsePatch(b).amounts).toEqual([{source:'Mod wheel',destination:'Oscillator mix',offset:0x8dd6,raw:-24472,amount:-24472/4096,coefficient:-24472,match:'assignment'}]);
    v.setInt16(0x3be+5*3200,0,true);v.setInt16(0x8dd4,132,true);
    const p=parsePatch(b);
    expect(p.amounts).toHaveLength(0);
    expect(p.warnings).toEqual([expect.stringContaining('0x8DD4'),expect.stringContaining('0x8DD6')]);
  });
  test('distinguishes source 8 by its matching local or shared coefficient',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    v.setInt16(0x96e,9407,true);
    const label=()=>parsePatch(b).amounts[0]!.source;
    expect(label()).toBe('Source 8');
    for(let i=0;i<6;i++)v.setInt16(0x81a+i*3200,9407,true);
    expect(label()).toBe('Note number');
    for(let i=0;i<6;i++)v.setInt16(0x41a+i*3200,9407,true);
    expect(label()).toBe('Source 8');
    v.setInt16(0x81a,0,true);
    expect(label()).toBe('Bend right');
    v.setInt16(0x96e,0,true);v.setInt16(0x9be,-8192,true);v.setInt16(0x4c42,-2048,true);
    expect(label()).toBe('Bend right');
  });
  test('reports possible decay holds, Hold and sequence as unconfirmed words',()=>{
    const b=synthetic(8),v=new DataView(b.buffer);
    v.setInt16(0x110,9922,true); v.setInt16(0xf2,8552,true);
    b[0x8ee]=1; b[0x8f9]=8;
    const p=parsePatch(b);
    for(const [id,raw] of [['env1.decayHold',9922],['env2.decayHold',8552],['arp.hold',1],['arp.sequence',8]] as const) {
      expect(value(p,id)).toMatchObject({raw,normalized:null,confidence:'unknown'});
    }
    expect(value(p,'arp.hold').text).toBe('On? (1)');
    expect(value(parsePatch(synthetic(7)),'env1.decayHold').raw).toBeNull();
  });
  test('checks documented panel settings and leaves disputed mode names tentative',()=>{
    const b=synthetic(),v=new DataView(b.buffer);
    v.setUint16(0x116,18416,true); v.setUint16(0x90a,24550,true);
    v.setUint16(0x8d2,1,true); b[0x8c8]=0; b[0x8f5]=4;
    v.setInt16(0xbb4,-20443,true); v.setInt16(0xc76,-57,true);
    const p=parsePatch(b);
    expect(value(p,'voice.unison').text).toBe('3 voices');
    expect(value(p,'env1.hold').normalized).toBe(18416/32767);
    expect(value(p,'dds.lfo').normalized).toBe(24550/32767);
    expect(value(p,'lfo1.mode')).toMatchObject({text:'DDS 2? (1)',confidence:'unknown'});
    expect(p.amounts.map(a=>[a.source,a.destination])).toEqual([['ENV 1','ENV 2 decay'],['Velocity','LFO 2 delay']]);
    b[0x8c8]=255; b[0x8f5]=2;
    expect(value(parsePatch(b),'lfo1.mode').text).toBe('Reset? (1)');
    b[0x8d3]=1;
    expect(value(parsePatch(b),'lfo1.mode').text).toBe('Candidate 257');
  });
  test('recognizes Once on revision 8 only with consistent ordinary LFO 1 flags',()=>{
    const b=synthetic(8);
    b[0x8d3]=1; b[0x8f5]=2;
    const mode=()=>value(parsePatch(b),'lfo1.mode');
    expect(mode()).toMatchObject({raw:256,code:1,text:'Once',confidence:'inferred',definition:{kind:'enum'}});
    b[0x8c4]=1;
    expect(mode().code).toBeUndefined();
    b[0x8c4]=0; b[0x8f5]=3;
    expect(mode().text).toBe('Once');
    b[0x8f5]=4;
    expect(mode().code).toBeUndefined();
    b[0x8c8]=0;
    expect(mode()).toMatchObject({text:'DDS 1? (256)',confidence:'unknown',definition:{kind:'candidate'}});
    b[0x8c8]=255; b[0x8f5]=2; b[36]=7;
    expect(mode().text).toBe('Once? (256)');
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
  test('additional published factory examples agree on oscillators and pedal routing',async()=>{
    const jupiter=parsePatch(await read('e1/p5_Jupiter_Res_MJ.s6'));
    expect(['dds1.wave','dds1.range','dds2.wave'].map(id=>value(jupiter,id).text)).toEqual(['Saw','8′','Triangle']);
    const strings=parsePatch(await read('a1/p5_oscillatorfestStrings_GH.s6'));
    expect(value(strings,'dds1.wave').text).toBe('Saw');
    const sweep=parsePatch(await read('c1/p4_SadSweep_Pads_DZ.s6'));
    expect(sweep.amounts).toContainEqual(expect.objectContaining({source:'Pedal/CV',destination:'Cross mod',raw:25827}));
  });
});
