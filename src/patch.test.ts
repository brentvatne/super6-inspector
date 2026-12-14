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
  test('distinguishes ENV 1 pitch gains at the revision 7 boundary',()=>{
    const b=synthetic(6), data=new DataView(b.buffer);
    b[0x8d7]=1;
    data.setUint16(0x904,14168,true);
    data.setInt16(0xae4,32767,true);
    for (let k=0;k<6*3200;k+=3200) {
      data.setInt16(k+0x6c2,1000,true);
      data.setInt16(k+0x6d2,1000,true);
    }
    expect(parsePatch(b).amounts[0]).toMatchObject({match:'panel',coefficient:1000});
    b[36]=7;
    expect(parsePatch(b).amounts[0]?.match).toBe('unknown');
  });
  test('checks signed filter depths from each gain without reading either target',()=>{
    const bytes=synthetic(8), data=new DataView(bytes.buffer), start=4*3200;
    bytes[0x8df]=2;
    bytes[0x4b60]=1;
    data.setInt16(0x918,1000,true);
    data.setInt16(start+0x4cc,4915,true);
    data.setInt16(start+0x4dc,32551,true);
    data.setInt16(start+0x6c4,-15384,true);
    data.setInt16(start+0x6d4,872,true);
    const original=parsePatch(bytes), amount=value(original,'filter.env');
    expect(amount.raw).toBe(1000);
    expect(amount.normalized).toBe(1000/32767);
    expect(amount.snapshot?.voices[4]).toEqual({
      left:{raw:-15384,predicted:[-15384,-15384]},right:{raw:872,predicted:[872,872]},
    });
    for (const offset of [0x4c8,0x4d8,0x6c4,0x6d4,0x738,0x73a]) data.setInt16(start+offset,-1234,true);
    const changed=parsePatch(bytes);
    expect(compare(original,changed)).toEqual([]);
    expect(jsonReport(changed).parameters.find(item=>item.id==='filter.env')?.snapshot?.voices[4]).toEqual({
      left:{raw:-1234,predicted:[-15384,-15384]},right:{raw:-1234,predicted:[872,872]},
    });
    expect(markdownReport(changed)).toContain('Voice 5 left expected -15384. Voice 5 right expected 872.');
    data.setInt16(start+0x4dc,32552,true);
    expect(value(parsePatch(bytes),'filter.env').snapshot?.voices[4]?.right?.predicted).toBeNull();
  });
  test('uses revision-specific gain grids and keeps unsupported envelope readings unchecked',()=>{
    for (const [revision,dynamics,gain,expected] of [
      [4,1,16512,-5503],[6,2,15296,-10648],[7,1,13261,-5503],[8,2,12967,-10648],
    ] as const) {
      const bytes=synthetic(revision), data=new DataView(bytes.buffer);
      bytes[0x8df]=dynamics;
      data.setInt16(0x918,1000,true);
      data.setInt16(0x4cc,gain,true);
      expect(value(parsePatch(bytes),'filter.env').snapshot?.voices[0]?.left?.predicted).toEqual([expected,expected]);
    }
    const bytes=synthetic(2), data=new DataView(bytes.buffer);
    const first=()=>value(parsePatch(bytes),'filter.env').snapshot?.voices[0]?.left;
    data.setInt16(0x918,1000,true);
    data.setInt16(0x4cc,16512,true);
    data.setInt16(0x6c4,-5503,true);
    expect(first()).toEqual({raw:-5503,predicted:[1000,1000]});
    bytes[0x8df]=1;
    expect(first()).toEqual({raw:-5503,predicted:null});
    bytes[0x8df]=3;
    expect(first()?.predicted).toBeNull();
    bytes[0x8df]=0;
    data.setUint16(0x918,65535,true);
    expect(first()?.predicted).toBeNull();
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
    expect(markdownReport(changed)).toContain('Voice 1 has two blank note words.');
    expect(jsonReport(changed).parameters.find(x=>x.id==='filter.cutoff')?.snapshot?.voices[0]?.left)
      .toEqual({raw:-6883,predicted:[-6,-6]});
    b[0x8de]=3;
    expect(value(parsePatch(b),'filter.cutoff').snapshot?.base).toBeNull();
    b[36]=7;
    b[0x8de]=1;
    expect(value(parsePatch(b),'filter.cutoff').snapshot?.base).toBe(-2);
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
    const predicted=()=>value(parsePatch(b),'filter.cutoff').snapshot!.voices[0]!.left!.predicted;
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
  test('reserves a cutoff used for pedal or paired velocity and leaves independent channels alone',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    const cutoff=()=>value(parsePatch(b),'filter.cutoff').snapshot!.voices;
    for (const i of [0x244,0x254,0xbea]) data.setInt16(i,128,true);
    data.setInt16(0x4c4,31,true);
    const first=cutoff()[0]!;
    expect(first.left).toEqual({raw:31,predicted:null,reference:true});
    expect(first.right?.predicted).toEqual([31,31]);
    for (const i of [0x244,0x254,0xbea]) data.setInt16(i,0,true);
    for (const i of [0x144,0x154]) data.setInt16(i,128,true);
    expect(cutoff()[0]!.right?.predicted).toBeNull();
    b[0x4b60]=1;
    expect(cutoff()[0]!.right?.predicted).toEqual([31,31]);
    expect(cutoff()[0]!.left?.reference).toBe(true);
    data.setInt16(0x4c4,32767,true);
    expect(cutoff()[0]!.right?.predicted).toBeNull();
  });
  test('does not borrow velocity across conflicting binaural notes',()=>{
    const bytes=synthetic(8), data=new DataView(bytes.buffer);
    const cutoff=()=>value(parsePatch(bytes),'filter.cutoff').snapshot!.voices[0]!;
    bytes[0x4b60]=1;
    for (const offset of [0x144,0x154]) data.setInt16(offset,128,true);
    data.setInt16(0x4c4,31,true);
    data.setInt16(0x4ce,8959,true);
    for (const independent of [false,true]) {
      if (independent) {
        data.setInt16(0x1a4,128,true);
        data.setInt16(0x524,31,true);
      }
      data.setInt16(0x4de,8959,true);
      expect(cutoff().right?.predicted).toEqual([31,31]);
      expect(!!cutoff().left?.reference).toBe(!independent);
      data.setInt16(0x4de,9130,true);
      const result=cutoff();
      expect(result.right?.predicted).toBeNull();
      expect(result.left?.reference).toBeUndefined();
      expect(result.left?.predicted).toEqual(independent ? [31,31] : null);
    }
    bytes[0x8df]=2;
    data.setInt16(0x4cc,4915,true);
    data.setInt16(0x4dc,32551,true);
    data.setInt16(0x6c4,-16384,true);
    data.setInt16(0x6d4,-128,true);
    expect(cutoff().left?.predicted).toEqual([0,0]);
    expect(cutoff().right?.predicted).toEqual([127,127]);
  });
  test('separates the Super mode word and spread from pulse width',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    data.setInt16(0x92c,23220,true);
    data.setInt16(0xea,27994,true);
    for (const [mode,level,spread] of [[0,0,0],[1,8192,8427],[2,32767,8427]] as const) {
      b[0x8c1]=mode;
      const p=parsePatch(b), knob=value(p,'dds1.detune');
      expect(value(p,'dds1.super').snapshot?.voices[0]?.shared?.predicted).toEqual([level,level]);
      expect(knob.raw).toBe(23220);
      expect(knob.mirror).toBeUndefined();
      expect(knob.snapshot?.voices[3]?.right?.predicted).toEqual([spread,spread]);
    }
    b[36]=6;
    data.setInt16(0xca,32,true);
    expect(value(parsePatch(b),'dds1.detune').snapshot?.voices[0]?.left?.predicted).toEqual([32,32]);
    b[0x8c1]=3;
    const unknown=parsePatch(b);
    expect(value(unknown,'dds1.super').snapshot?.voices[0]?.shared?.predicted).toBeNull();
    expect(value(unknown,'dds1.detune').snapshot?.voices[0]?.left?.predicted).toBeNull();
  });
  test('uses saved glide by voice mode and checks X-Fade and pressure from independent inputs',()=>{
    const early=synthetic(4);
    early[0x8f8]=2;
    new DataView(early.buffer).setInt16(0x91a,5143,true);
    const legacy=parsePatch(early);
    expect(value(legacy,'voice.glide').snapshot?.voices[5]?.shared?.predicted).toEqual([0,0]);
    expect(value(legacy,'mix.balance').snapshot).toBeUndefined();

    const b=synthetic(7), data=new DataView(b.buffer);
    b[0x8c7]=1; b[0x8cd]=4; b[0x8e3]=2;
    data.setInt16(0x91a,5143,true);
    data.setInt16(0x4b94,16770,true);
    data.setInt16(0x4ce,8959,true);
    const p=parsePatch(b);
    expect(value(p,'voice.glide').snapshot?.voices[5]?.shared?.predicted).toEqual([5143,5143]);
    expect(value(p,'mix.balance').snapshot?.voices[0]?.shared?.predicted).toEqual([10164,10164]);
    b[0x8cd]=0;
    data.setInt16(0x33e,32767,true);
    data.setInt16(0x2f8,11671,true);
    data.setInt16(0x4f8,1276,true);
    expect(value(parsePatch(b),'mix.balance').snapshot?.voices[0]?.shared).toEqual({raw:0,predicted:[3583,3583]});
  });
  test('checks both oscillators and filter pressure without reading the tested word',()=>{
    const b=synthetic(7), data=new DataView(b.buffer);
    b[0x8cc]=2; b[0x8cd]=4; b[0x8de]=1;
    data.setUint16(0x914,34123,true);
    // Dark Horizon, voice 5. The attack change fixes pressure at 6028.
    const k=4*3200;
    data.setInt16(0x916,6309,true);
    data.setInt16(0x21a,8192,true); data.setInt16(0x51a,-1,true);
    for (const [a,n] of [[0x1c0,163],[0x1c2,519],[0x4c0,4095],[0x4d0,4095],
      [0x10c,1330],[0x20c,-10481],[0x30c,6930],[0x50c,6430],[0x1c4,-3017],[0x2c4,8826]] as const)
      data.setInt16(k+a,n,true);
    const p=parsePatch(b);
    expect(value(p,'dds2.tune').snapshot?.voices[4]?.left).toEqual({raw:0,predicted:[16264,16264]});
    expect(value(p,'filter.cutoff').snapshot?.voices[4]?.left).toEqual({raw:0,predicted:[9526,9526]});
    data.setInt16(k+0x4c2,16264,true); data.setInt16(k+0x4c4,9526,true);
    const q=parsePatch(b);
    expect(value(q,'env1.attack').snapshot?.voices[4]?.shared).toEqual({raw:6430,predicted:[6430,6430]});
    expect(compare(p,q)).toEqual([]);
  });
  test('checks a legacy pitch interval only with matching routes and drift effects',()=>{
    const bytes=synthetic(3), data=new DataView(bytes.buffer);
    bytes[0x8cc]=bytes[0x8cd]=2;
    data.setUint16(0x914,16384,true);
    for (const offset of [0xc0,0xc2,0xd0,0xd2]) {
      data.setInt16(offset+768,342,true);
      data.setInt16(offset+896,342,true);
    }
    data.setInt16(0x4c0,4095,true);
    data.setInt16(0x4d0,4098,true);
    const pitch=()=>value(parsePatch(bytes),'dds2.tune').snapshot!.voices[0]!;
    expect(pitch().left?.predicted).toEqual([10922,10922]);
    expect(pitch().right?.predicted).toEqual([10925,10925]);
    data.setInt16(0xc2,10923,true);
    data.setInt16(0x4c2,-123,true);
    expect(pitch().left).toEqual({raw:-123,predicted:[10922,10922]});
    data.setInt16(0x442,0,true);
    expect(pitch().left?.predicted).toEqual([10923,10923]);
    data.setInt16(0x442,342,true);
    data.setInt16(0x1c2,2048,true);
    expect(pitch().left?.predicted).toBeNull();
    data.setInt16(0x21a,8192,true);
    expect(pitch().left?.predicted).toEqual([10922,10922]);
    data.setInt16(0x51a,4,true);
    expect(pitch().left?.predicted).toEqual([10924,10924]);
    data.setInt16(0x1c2,0,true);
    data.setInt16(0x4c0,32767,true);
    expect(pitch().left?.predicted).toEqual([10923,10923]);
    data.setInt16(0x4c0,4095,true);
    bytes[0x8cd]=0;
    expect(pitch().left?.predicted).toEqual([10923,10923]);
  });
  test('checks unequal right pitch depths only with independent zero drift evidence',()=>{
    const bytes=synthetic(2), data=new DataView(bytes.buffer);
    bytes[0x8cc]=bytes[0x8cd]=2;
    data.setUint16(0x914,16384,true);
    data.setInt16(0x92e,6553,true);
    data.setInt16(0x4c0,4095,true);
    data.setInt16(0x4d0,4095,true);
    data.setInt16(0x1d2,2048,true);
    for (const offset of [0x3d0,0x3d2,0x450,0x452]) data.setInt16(offset,342,true);
    const pitch=()=>value(parsePatch(bytes),'dds2.tune').snapshot!.voices[0]!.right;
    data.setInt16(0x21a,8192,true);
    expect(pitch()?.predicted).toBeNull();
    data.setInt16(0x1ee,9000,true);
    expect(pitch()?.predicted).toEqual([10922,10922]);
    data.setInt16(0x4d2,-123,true);
    expect(pitch()).toEqual({raw:-123,predicted:[10922,10922]});
    for (const offset of [0x106,5*3200+0x506,0x4ee,0x51a,3200+0x4d0]) {
      data.setInt16(offset,1,true);
      expect(pitch()?.predicted).toBeNull();
      data.setInt16(offset,0,true);
    }
  });
  test('bounds legacy pitch using only the other five stereo cutoffs',()=>{
    const bytes=synthetic(2), data=new DataView(bytes.buffer);
    const set=(offset:number,amount:number)=>data.setInt16(offset,amount,true);
    const pitch=()=>value(parsePatch(bytes),'dds2.tune').snapshot!.voices[0]!;
    bytes[0x8cc]=bytes[0x8cd]=2;
    set(0x914,16384); set(0x916,5000); set(0x21a,8192); set(0x1ee,9000);
    for (let voice=0;voice<6;voice++) for (const side of [0,16]) {
      const start=3200*voice+side;
      for (const lane of [768,896]) {
        set(start+0xc2+lane,side ? 2000 : 400);
        set(start+0xc4+lane,2000);
      }
      set(start+0x4c4,4999);
    }
    for (const fill of [-23131,12593]) {
      for (let voice=0;voice<6;voice++) for (const side of [0,16]) {
        const start=3200*voice+side;
        for (const offset of [0xc0,0xc2,0xc4,0x4c2]) set(start+offset,fill);
        if (!voice) set(start+0x4c4,fill);
      }
      expect(pitch().left).toEqual({raw:fill,predicted:[10922,10922]});
      expect(pitch().right).toEqual({raw:fill,predicted:[10922,10922]});
    }
    set(0xc2,10923);
    for (const [offset,altered] of [[0x106,1],[0x51a,1],[0x4ee,1],[0x442,399],[0x342,1],
      [0x438,1],[3200+0x4d4,5000],[3200+0x4d4,32767],[3200+0x4d4,-32768],
      [16000+0x344,1],[16000+0x444,1999],[16000+0x4c4,4998]] as const) {
      const prior=data.getInt16(offset,true);
      set(offset,altered);
      expect(pitch().left?.predicted).toEqual([10923,10923]);
      set(offset,prior);
    }
    for (const gain of [-400,0,2001]) {
      set(0x3c2,gain); set(0x442,gain);
      expect(pitch().left?.predicted).toEqual([10923,10923]);
    }
    set(0x3c2,400); set(0x442,400); set(0xc2,50);
    for (let voice=1;voice<6;voice++) for (const side of [0,16]) set(3200*voice+side+0x4c4,5000);
    expect(pitch().left?.predicted).toEqual([10923,10923]);
    set(0x916,5002);
    expect(pitch().left?.predicted).toEqual([50,50]);
  });
  test('centers DDS 2 tune before signed wrapping only in pitched ranges',()=>{
    const bytes=synthetic(7), data=new DataView(bytes.buffer);
    bytes[0x8cc]=bytes[0x8cd]=2;
    const tune=()=>value(parsePatch(bytes),'dds2.tune');
    for (const [raw,pitch] of [[16384,6780],[34123,8073],[49151,9168],[49152,4391],[58967,5106]] as const) {
      data.setUint16(0x914,raw,true);
      const reading=tune();
      expect(reading.raw).toBe(raw);
      if (raw>32767) expect(reading.text).toBe(`Raw ${raw}`);
      expect(reading.snapshot?.voices[0]?.left?.predicted).toEqual([pitch,pitch]);
      expect(reading.snapshot?.voices[5]?.right?.predicted).toEqual([pitch,pitch]);
    }
    data.setInt16(0x4c2,-123,true);
    expect(tune().snapshot?.voices[0]?.left).toEqual({raw:-123,predicted:[5106,5106]});
    bytes[0x8cd]=0;
    data.setUint16(0x914,34123,true);
    expect(tune().snapshot?.voices[0]?.left?.predicted).toEqual([23886,23886]);
  });
  test('HPF Track requires a drift estimate only where the source uses drift',()=>{
    const bytes=synthetic(2), data=new DataView(bytes.buffer);
    bytes[0x8fb]=1;
    data.setInt16(0x916,7899,true);
    const prediction=()=>value(parsePatch(bytes),'filter.hpf').snapshot?.voices[0]?.left;
    for (let voice=0;voice<6;voice++) {
      data.setInt16(voice*3200+0x3c4,1024,true);
      data.setInt16(voice*3200+0x444,1024,true);
      data.setInt16(voice*3200+0x4c4,7899,true);
    }
    expect(prediction()).toEqual({raw:0,predicted:[20333,20333]});
    data.setInt16(0x538,-123,true);
    expect(prediction()).toEqual({raw:-123,predicted:[20333,20333]});
    data.setInt16(5*3200+0x1c4,8192,true);
    expect(prediction()?.predicted).toBeNull();
    data.setInt16(0x21a,8192,true);
    expect(prediction()?.predicted).toEqual([20333,20333]);
    data.setInt16(0x4c4,7898,true);
    expect(prediction()?.predicted).toBeNull();
    for (let voice=1;voice<6;voice++) data.setInt16(voice*3200+0x4c4,7898,true);
    expect(prediction()?.predicted).toEqual([20332,20332]);
  });
  test('keeps the HPF switch separate from retained keytracking and unsupported cutoff predictions',()=>{
    const b=synthetic(6), data=new DataView(b.buffer);
    b[0x8de]=2; b[0x8fb]=1;
    data.setInt16(0x916,11002,true); data.setInt16(0x7c4,32767,true);
    data.setInt16(0x538,16970,true);
    const p=parsePatch(b), hpf=value(p,'filter.hpf');
    expect(hpf.text).toBe('Track');
    expect(hpf.snapshot?.keytrack).toEqual({raw:0,expected:16383});
    expect(hpf.snapshot?.voices[0]?.left).toEqual({raw:16970,predicted:[16970,16970]});
    expect(markdownReport(p)).toContain('Keytrack coefficient 0 differs');
    b[36]=8;
    expect(value(parsePatch(b),'filter.hpf').snapshot?.voices[0]?.left?.predicted).toBeNull();
    b[0x8fb]=0; b[0x8fa]=1;
    data.setInt16(0x930,11368,true);
    expect(value(parsePatch(b),'filter.hpf').snapshot?.voices[5]?.right?.predicted).toEqual([18429,18429]);
    data.setInt16(0x930,-1,true);
    expect(value(parsePatch(b),'filter.hpf').snapshot?.voices[0]?.left?.predicted).toBeNull();
  });
  test('distinguishes tracked decay from untracked decay and keeps the LFO delay input independent',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    b[0x8e2]=2; b[0x8e3]=2;
    for (const [a,n] of [[0x4ce,6399],[0x4de,6399],[0x91e,29544],[0x922,28376],[0x21a,8192],
      [0x51a,15],[0x126,13800],[0x226,-94],[0x526,13799]] as const) data.setInt16(a,n,true);
    const p=parsePatch(b);
    const prediction=(id:string)=>value(p,id).snapshot?.voices[0]?.shared?.predicted;
    expect(prediction('env1.decay')).toEqual([28774,28774]);
    expect(prediction('env2.decay')).toEqual([28375,28375]);
    expect(prediction('lfo2.delay')).toEqual([13799,13799]);
    data.setInt16(0x526,-1,true);
    const q=parsePatch(b);
    expect(value(q,'lfo2.delay').raw).toBe(13800);
    expect(markdownReport(q)).toContain('Voice 1 expected 13799.');
  });
  test('checks resonance and modulation depths without treating a pedal reference as a prediction',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    data.setInt16(0x90a,24648,true);
    data.setInt16(0x20c,8192,true);
    data.setInt16(0x50c,-1,true);
    // Rounders supplies the pedal level from the first DDS 2 filter amount.
    data.setInt16(0x53c,241,true);
    for(let k=0;k<6*3200;k+=3200) {
      data.setInt16(k+0x2bc,15464,true);
      data.setInt16(k+0xe0,4808,true);
      data.setInt16(k+0x1e0,8192,true);
    }
    const p=parsePatch(b);
    const first=(id:string)=>value(p,id).snapshot?.voices[0]?.shared;
    expect(first('dds.lfo')).toEqual({raw:0,predicted:[8289,8289]});
    expect(first('filter.resonance')).toEqual({raw:0,predicted:[4807,4807]});
    expect(first('filter.dds2')).toEqual({raw:241,predicted:null,reference:true});
    expect(value(p,'filter.dds2').snapshot?.voices[1]?.shared).toEqual({raw:0,predicted:[241,241]});
    // A wrong resonance reading must not invalidate the pedal inferred from cutoff.
    data.setInt16(0x244,8192,true); data.setInt16(0x1c4,8192,true);
    data.setInt16(0x4c4,127,true);
    data.setInt16(0x90a,-1,true);
    const q=parsePatch(b);
    expect(value(q,'filter.dds2').snapshot?.voices[0]?.shared).toEqual({raw:241,predicted:[241,241]});
    expect(value(q,'dds.lfo').snapshot?.voices[0]?.shared?.predicted).toBeNull();
  });
  test('uses a single wheel reference and independent drift for the two LFO rates',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    data.setInt16(0x20c,8192,true);
    data.setInt16(0x50c,-1,true);
    for(let k=0;k<6*3200;k+=3200) {
      data.setInt16(k+0x11a,11966,true);
      data.setInt16(k+0x39a,-3111,true);
      data.setInt16(k+0x51a,9000,true);
      data.setInt16(k+0x124,7455,true);
      data.setInt16(k+0x224,512,true);
    }
    data.setInt16(3200+0x51a,1,true);
    const p=parsePatch(b), rates=value(p,'lfo1.rate').snapshot!.voices;
    expect(rates[0]?.shared).toEqual({raw:9000,predicted:null,reference:true});
    expect(rates[1]?.shared).toEqual({raw:1,predicted:[9000,9000]});
    expect(value(p,'lfo2.rate').snapshot?.voices[5]?.shared?.predicted).toEqual([7454,7454]);
    data.setInt16(0x2a4,512,true);
    expect(value(parsePatch(b),'lfo2.rate').snapshot?.voices[0]?.shared?.predicted).toBeNull();
  });
  test('reserves a Unison controller reference instead of counting its own value as a match',()=>{
    const b=synthetic(6), data=new DataView(b.buffer);
    b[0x8f8]=3;
    for(let i=0;i<6;i++) {
      data.setInt16(3200*i+0x10c,10152,true);
      data.setInt16(3200*i+0x18c,12667,true);
      data.setInt16(3200*i+0x50c,20938,true);
    }
    const p=parsePatch(b), attack=jsonReport(p).parameters.find(v=>v.id==='env1.attack')!;
    expect(attack.snapshot?.voices[0]?.shared).toEqual({raw:20938,predicted:null,reference:true});
    expect(attack.snapshot?.voices[5]?.shared).toEqual({raw:20938,predicted:[20938,20938]});
    b[0x8f8]=0;
    expect(value(parsePatch(b),'env1.attack').snapshot?.voices[5]?.shared?.predicted).toBeNull();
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
  test('shared delay uses timing drift and keeps the panel, base and final words separate',()=>{
    const bytes=synthetic(8), view=new DataView(bytes.buffer);
    view.setInt16(0x926,1280,true);
    view.setInt16(0x4b82,1450,true);
    view.setInt16(0x4bc2,320,true);
    view.setInt16(0x1ee,16384,true);
    view.setInt16(0x4ee,-2,true);
    for (const fill of [-12345,23456,1449]) {
      for (const offset of [0x4c80,0x4c82,0x4c84]) view.setInt16(offset,fill,true);
      const patch=parsePatch(bytes), time=value(patch,'delay.time');
      expect(time.raw).toBe(1280);
      expect(time.snapshot).toBeUndefined();
      expect(time.effect).toEqual({earlier:1450,raw:fill,predicted:1449});
      expect(jsonReport(patch).parameters.find(item=>item.id==='delay.time')?.effect).toEqual(time.effect);
      expect(markdownReport(patch)).toContain(`| Time | 1450 | ${fill} | ${fill===1449?'Exact':'Expected 1449'} |`);
    }
    view.setInt16(0x4be2,1,true);
    expect(value(parsePatch(bytes),'delay.time').effect?.predicted).toBeNull();
  });
  test('delay takes velocity from voice one and projects all feasible pressure values',()=>{
    const bytes=synthetic(7), view=new DataView(bytes.buffer);
    view.setInt16(0x4b80,12000,true);
    view.setInt16(0x4ba0,-257,true);
    view.setInt16(0x1a0,128,true);
    view.setInt16(0x520,64,true);
    view.setInt16(3200+0x1a0,128,true);
    view.setInt16(3200+0x520,127,true);
    expect(value(parsePatch(bytes),'delay.level').effect?.predicted).toBe(11871);
    view.setInt16(0x1a0,0,true);
    expect(value(parsePatch(bytes),'delay.level').effect?.predicted).toBeNull();
    const feedback=()=>value(parsePatch(bytes),'delay.feedback').effect?.predicted;
    view.setInt16(0x4b84,5000,true);
    view.setInt16(0x4c04,4096,true);
    expect(feedback()).toBeNull();
    view.setInt16(0x2f8,4096,true);
    view.setInt16(0x4f8,21,true);
    expect(feedback()).toBe(5021);
    view.setInt16(0x4c04,8192,true);
    expect(feedback()).toBeNull();
    view.setInt16(0x2ea,8192,true);
    view.setInt16(0x4ea,43,true);
    expect(feedback()).toBe(5043);
    view.setInt16(0x4ea,44,true);
    expect(feedback()).toBeNull();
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
  test('checks free delay time in 32-count steps without relying on tempo',()=>{
    const b=synthetic(8), data=new DataView(b.buffer);
    const time=()=>value(parsePatch(b),'delay.time');
    for (const [bin,expected] of [[0,328],[714,8154],[1023,32767]] as const) {
      data.setInt16(0x4b82,expected,true);
      for (const low of [0,31]) {
        data.setInt16(0x926,32*bin+low,true);
        expect(time().mirror).toBeUndefined();
      }
      data.setInt16(0x4b82,expected-1,true);
      expect(time()).toMatchObject({raw:32*bin+31,mirror:expected-1,confidence:'unknown'});
    }
  });
  test('checks free and HF rates before modulation and keeps older rate origins',()=>{
    const b=synthetic(8), v=new DataView(b.buffer);
    const rate=(raw:number,base:number)=>{
      v.setUint16(0x924,raw,true);
      v.setUint16(0x11a,base,true);
      return value(parsePatch(b),'lfo1.rate');
    };
    expect(rate(23182,14448).mirror).toBeUndefined();
    expect(rate(23182,13909).mirror).toBe(13909);
    b[36]=6;
    expect(rate(23182,13909).mirror).toBeUndefined();
    expect(rate(23182,14448).mirror).toBeUndefined();
    expect(rate(23182,13910).mirror).toBe(13910);
    b[36]=8; b[0x8c8]=0; b[0x8f5]=4;
    expect(rate(19826,9526).mirror).toBeUndefined();
    expect(rate(19826,9527).mirror).toBe(9527);
    b[0x8f5]=5; b[0x8c9]=255;
    for (const base of [2678,2679]) expect(rate(9030,base).mirror).toBeUndefined();
    expect(rate(12916,3306).mirror).toBeUndefined();
    expect(rate(12916,3310).mirror).toBe(3310);
    b[0x8c9]=0;
    expect(rate(12916,3310).mirror).toBeUndefined();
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
    // Track ignores the division but its base still needs to match the rate.
    expect(value(parsePatch(b),'lfo1.rate').mirror).toBe(13240);
    v.setUint16(0x11a,4950,true);
    expect(value(parsePatch(b),'lfo1.rate').mirror).toBeUndefined();
    b[0x8c8]=255; b[0x8c9]=0; b[0x8f5]=0; b[0x8e8]=0;
    expect(value(parsePatch(b),'delay.time').text).toContain('Stored raw 5471');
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
    const data=new DataView(b.buffer);
    data.setUint16(0x924,32767,true);
    data.setUint16(0x11a,20199,true);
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
    const view=new DataView(b.buffer);
    view.setInt16(0x122,861,true);
    view.setInt16(0x522,868,true);
    const second=parsePatch(b);
    expect(value(second,'lfo2.mode').snapshot?.voices[0]?.shared).toEqual({earlier:861,raw:868,predicted:[861,861]});
    expect(markdownReport(second)).toContain('861 → 868');
    expect(value(first,'lfo2.mode')).toMatchObject({raw:1,text:'Triggered'});
    expect(value(second,'lfo2.mode')).toMatchObject({raw:257,text:'Triggered'});
    expect(compare(first,second)).toHaveLength(1);
    b[0x8f3]=2;
    expect(value(parsePatch(b),'lfo2.mode').confidence).toBe('unknown');
    expect(value(parsePatch(b),'lfo2.mode').snapshot?.voices[0]?.shared?.predicted).toBeNull();
    b[0x8f2]=b[0x8f3]=0; b[0x8f4]=1;
    expect(value(parsePatch(b),'lfo2.mode').snapshot?.voices[5]?.shared?.predicted).toEqual([32767,32767]);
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
