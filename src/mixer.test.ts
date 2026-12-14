import {expect,test} from 'bun:test';
import {amplifierLevel,oscillatorGains} from './mixer.ts';
import {jsonReport,markdownReport,parsePatch,value} from './patch.ts';
import {synthetic} from './synthetic.ts';

test('drive uses the first final resonance, not the starting or local resonance',()=>{
  const bytes=synthetic(8), view=new DataView(bytes.buffer);
  bytes[0x8db]=1;
  view.setInt16(0xe0,100,true);
  view.setInt16(0x4e0,17000,true);
  view.setInt16(3200+0x4e0,8000,true);
  view.setInt16(3200+0x4e2,30146,true);
  view.setInt16(3200+0x4e4,123,true);
  const patch=parsePatch(bytes);
  const pair=value(patch,'filter.drive').snapshot!.voices[1]!;
  expect(pair).toEqual({dds1:{raw:30146,predicted:[30146,30146]},dds2:{raw:123,predicted:[26541,26541]}});
  expect(jsonReport(patch).parameters.find(entry=>entry.id==='filter.drive')?.snapshot?.voices[1]).toEqual(pair);
  expect(markdownReport(patch)).toContain('Filter · Drive (DDS 1 / DDS 2)');
  expect(markdownReport(patch)).toContain('Voice 2 DDS 2 expected 26541.');
  expect(oscillatorGains(7,1,-500)).toEqual({dds1:26870,dds2:23265});
  expect(oscillatorGains(8,2,17000)).toEqual({dds1:32767,dds2:29491});
  expect(oscillatorGains(8,3,0)).toBeUndefined();
});

test('older oscillator gains include the mix taper and a revision-dependent ceiling',()=>{
  expect(oscillatorGains(2,0,0,0)).toEqual({dds1:26870,dds2:0});
  expect(oscillatorGains(4,0,0,0)).toEqual({dds1:26869,dds2:0});
  expect(oscillatorGains(4,0,0,1024)).toEqual({dds1:26869,dds2:12723});
  expect(oscillatorGains(4,0,0,16384)).toEqual({dds1:26850,dds2:23264});
  expect(oscillatorGains(6,0,0,32767)).toEqual({dds1:0,dds2:23264});
  expect(oscillatorGains(7,0,0,32767)).toEqual({dds1:26870,dds2:23265});
  expect(oscillatorGains(6,0,0)).toBeUndefined();
});

test('the older pitch grid changes X-Fade by three semitones even with envelope tracking off',()=>{
  const bytes=synthetic(2), view=new DataView(bytes.buffer);
  bytes[0x8c7]=1;
  bytes[0x8cd]=3;
  bytes[0x8e3]=2;
  view.setInt16(0x4b94,3100,true);
  const first=()=>value(parsePatch(bytes),'filter.drive').snapshot!.voices[0]!.dds1!.predicted;
  for (const address of [0x4ce,0x4de]) view.setInt16(address,6400,true);
  expect(first()).toEqual([26470,26470]);
  for (const address of [0x4ce,0x4de]) view.setInt16(address,6397,true);
  expect(first()).toEqual([23915,23915]);
  bytes[0x8cd]=0;
  expect(first()).toEqual([26870,26870]);
});

test('mono X-Fade needs a unique release-derived note when the saved pitch may be stale',()=>{
  const bytes=synthetic(6), view=new DataView(bytes.buffer);
  bytes[0x8c7]=1;
  bytes[0x8cd]=3;
  bytes[0x8e3]=2;
  bytes[0x8f8]=2;
  view.setInt16(0x4b94,3100,true);
  view.setInt16(0x4ce,6400,true);
  const second=()=>value(parsePatch(bytes),'filter.drive').snapshot!.voices[0]!.dds2!.predicted;
  expect(second()).toBeNull();
  bytes[0x8e2]=1;
  expect(second()).toBeNull();
  view.setInt16(0x90c,8356,true);
  view.setInt16(0x114,8268,true);
  expect(second()).toEqual([22909,22909]);
  view.setInt16(0xf6,5000,true);
  expect(second()).toBeNull();
});

test('amplifier words are not velocity estimates, and invalid HPF flags leave them unchecked',()=>{
  expect(amplifierLevel(8,3,2,256,16384)).toBe(18678);
  expect(amplifierLevel(7,3,2,257,16384)).toBeUndefined();
  expect(amplifierLevel(7,3,2,0,-1)).toBeUndefined();
  for (const revision of [3,4]) {
    const bytes=synthetic(revision), view=new DataView(bytes.buffer);
    view.setInt16(0x4c6,-32,true);
    view.setInt16(0x4d6,243,true);
    const expected:[number,number]|null=revision===3 ? null : [16057,16057];
    expect(value(parsePatch(bytes),'amp.level').snapshot!.voices[0]).toEqual({
      left:{raw:-32,predicted:expected},right:{raw:243,predicted:expected},
    });
  }
});

test('cross modulation uses an independent timing reference and does not assume neutral pressure',()=>{
  const bytes=synthetic(8), view=new DataView(bytes.buffer);
  view.setInt16(0x1ee,16384,true);
  view.setInt16(0x4ee,6,true);
  view.setInt16(0x134,1244,true);
  view.setInt16(0x234,-1535,true);
  view.setInt16(0x534,1363,true);
  const cross=()=>value(parsePatch(bytes),'dds.cross').snapshot!.voices[0]!.shared!;
  expect(cross()).toEqual({earlier:1244,raw:1363,predicted:[1243,1243]});
  view.setInt16(0x534,-100,true);
  expect(cross().predicted).toEqual([1243,1243]);
  view.setInt16(0x334,3849,true);
  expect(cross().predicted).toBeNull();
});

function stackFixture(revision:number,reference:number,selector=2) {
  const bytes=synthetic(revision), view=new DataView(bytes.buffer);
  bytes[0x8f8]=3;
  bytes[0x4b61]=selector;
  view.setInt16(0x4ce,reference,true);
  return bytes;
}

test('legacy Unison alternates unequal left and right shifts on the older pitch grid',()=>{
  const voices=value(parsePatch(stackFixture(2,6397)),'voice.unison').snapshot!.voices;
  expect(voices[0]?.left).toEqual({raw:6397,predicted:null,reference:true});
  expect(voices.map(voice=>[voice.left?.predicted?.[0],voice.right?.predicted?.[0]])).toEqual([
    [undefined,6397],[6401,6393],[6389,6406],[8457,8432],[8429,8463],[8465,8423],
  ]);
});

test('modern Unison spread depends on the stacked note, not the other saved pitches',()=>{
  const bytes=stackFixture(7,8113), view=new DataView(bytes.buffer);
  for (const fill of [-100,21000]) {
    for (let voice=0;voice<19200;voice+=3200) {
      for (const offset of [0xce,0xde,0x4ce,0x4de]) {
        if (voice+offset!==0x4ce) view.setInt16(voice+offset,fill,true);
      }
    }
    const patch=parsePatch(bytes);
    const voices=value(patch,'voice.unison').snapshot!.voices;
    expect(voices[0]?.left).toEqual({raw:8113,predicted:null,reference:true});
    expect(voices[0]?.right).toEqual({raw:fill,predicted:[8099,8099]});
    expect(voices[3]).toEqual({left:{raw:fill,predicted:[10168,10168]},right:{raw:fill,predicted:[10140,10140]}});
    expect(markdownReport(patch)).toContain('Voice · Unison notes');
    expect(markdownReport(patch)).toContain('1 used as input');
  }
});

test('inactive stacks are omitted and unverified stacks or inconsistent roots stay raw',()=>{
  expect(value(parsePatch(synthetic(7)),'voice.unison').snapshot).toBeUndefined();
  for (const bytes of [stackFixture(7,8113,0),stackFixture(7,8113,5),stackFixture(8,8113),
                       stackFixture(2,6396),stackFixture(7,8112),stackFixture(7,0)]) {
    const voices=value(parsePatch(bytes),'voice.unison').snapshot!.voices;
    for (const voice of voices) {
      expect(voice.left?.reference).toBeUndefined();
      expect(voice.left?.predicted).toBeNull();
      expect(voice.right?.predicted).toBeNull();
    }
  }
});

test('DDS 1 reserves the strongest right input and keeps the entire integer interval',()=>{
  const bytes=synthetic(8), view=new DataView(bytes.buffer);
  bytes[0x8cc]=2;
  view.setInt16(0x106,1,true);
  view.setInt16(0x1ee,16384,true);
  view.setInt16(0x4ee,6,true);
  for (const voice of [0,3200,6400]) {
    view.setInt16(voice+0x4ce,8106,true);
    view.setInt16(voice+0x4de,8106,true);
  }
  view.setInt16(0x4c0,4267,true);
  view.setInt16(0x1d0,1024,true);
  view.setInt16(3200+0x1c0,-4096,true);
  view.setInt16(3200+0x1d0,-2048,true);
  view.setInt16(3200+0x4d0,4265,true);
  for (const fill of [24000,-12345]) {
    view.setInt16(0x4d0,fill,true);
    view.setInt16(3200+0x4c0,fill,true);
    const voices=value(parsePatch(bytes),'dds1.range').snapshot!.voices;
    expect(voices[0]?.left).toEqual({raw:4267,predicted:null,reference:true});
    expect(voices[0]?.right).toEqual({raw:fill,predicted:[4267,4268]});
    expect(voices[1]?.left).toEqual({raw:fill,predicted:[4265,4265]});
    expect(voices[1]?.right).toEqual({raw:4265,predicted:null,reference:true});
    expect(voices[2]?.right?.predicted).toEqual([4267,4267]);
    expect(voices[3]?.right?.predicted).toBeNull();
  }
});

test('DDS 1 uses the older nominal range only without bend and rejects conflicting routes',()=>{
  const bytes=synthetic(3), view=new DataView(bytes.buffer);
  bytes[0x8cc]=2;
  view.setInt16(0x4ce,6400,true);
  view.setInt16(0x4de,6400,true);
  view.setInt16(0x1d0,721,true);
  const first=()=>value(parsePatch(bytes),'dds1.range').snapshot!.voices[0]!;
  expect(first().left?.predicted).toEqual([4096,4096]);
  expect(first().right?.predicted).toEqual([4096,4096]);
  view.setInt16(0x440,29,true);
  expect(first().left?.predicted).toBeNull();
  for (let voice=0;voice<19200;voice+=3200) {
    for (const offset of [0x3c0,0x3d0,0x440,0x450]) view.setInt16(voice+offset,371,true);
  }
  expect(first().left?.reference).toBe(true);
  view.setInt16(0x106,216,true);
  expect(first().left?.reference).toBeUndefined();
  expect(first().right?.predicted).toBeNull();
});

test('older amplifier uses the note grid only without Dynamics and drops its correction in HPF Track',()=>{
  const bytes=synthetic(2), view=new DataView(bytes.buffer);
  const gain=()=>value(parsePatch(bytes),'amp.level').snapshot!.voices[4]?.right?.predicted;
  view.setInt16(0x4ce,6397,true);
  view.setInt16(0x4de,8445,true);
  expect(gain()).toEqual([15074,15074]);
  view.setInt16(0x8fa,256,true);
  expect(gain()).toEqual([16712,16712]);
  bytes[0x8df]=1;
  expect(gain()).toBeNull();
  bytes[0x8df]=0;
  view.setInt16(0x4de,8448,true);
  expect(gain()).toBeNull();
});

test('Super modulation routes distinguish converted spreads without reading either spread row',()=>{
  const bytes=synthetic(6), view=new DataView(bytes.buffer);
  bytes[0x8c1]=1;
  bytes[0x8d8]=bytes[0x8d9]=1;
  view.setInt16(0x92c,23220,true);
  view.setInt16(0x906,9436,true);
  const prediction=()=>value(parsePatch(bytes),'dds1.detune').snapshot!.voices[1]?.right?.predicted;
  for (const [amount,spread,misleading] of [[9472,32,8427],[9436,8427,32]] as const) {
    for (let voice=0;voice<19200;voice+=3200) {
      for (const offset of [0xca,0xda,0x4ca,0x4da]) view.setInt16(voice+offset,misleading,true);
      for (const offset of [0x54a,0x55a,0x6ca,0x6da]) view.setInt16(voice+offset,amount,true);
    }
    expect(prediction()).toEqual([spread,spread]);
    view.setInt16(16000+0x6da,0,true);
    expect(prediction()).toBeNull();
  }
});
