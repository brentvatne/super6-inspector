import {expect, test} from 'bun:test';
import {bundledPatches, catalog} from '../scripts/catalog.ts';
import {Library, readPatch, sourceOf, titleOf, unpack} from './library.ts';
import {byteDifferences, jsonReport, markdownReport, parsePatch, value, WAVE_OFFSET, WAVE_SAMPLES} from './patch.ts';
import {synthetic} from './synthetic.ts';

const inputs = await catalog();
test('public library starts on the XOS 1.6 file and keeps manual setup separate from saved patches',async()=>{
  const library=new Library();
  expect(await library.restore(bundledPatches())).toEqual({added:2,duplicates:0,errors:[]});
  expect(library.current).toBe(library.init);
  expect(library.choices.map(titleOf)).toEqual(['INIT File','INIT Setup','Triplet Pad']);
  expect(library.entries.map(titleOf)).toEqual(['INIT File','Triplet Pad']);
  expect(library.init!.id).toBe('3ece9836d77023e615f9da20ca907495e2debab7adc9258c83d7bd26e00a841a');
  expect(library.init!.patch.version).toBe(5);
  expect(value(library.init!.patch,'env1.release').raw).toBe(17355);
  expect(value(library.init!.patch,'env2.decay').raw).toBe(22989);
  expect(library.toggleInit()).toBe(false);
  const example=library.filter('Examples','A2','triplet pad')[0]!;
  expect(example.example).toBe(true);
  expect(example.id).toBe('13d8ab7df48f45f8a83e4d7205f1c587b52def7a9729a7e2fae7b8246e239d6c');
  expect(titleOf(example)).toBe('Triplet Pad');
  expect(sourceOf(example)).toBe('Examples · A2.3');
  library.select(example);
  library.pack='Examples';
  library.bank='A2';
  expect(library.target).toBe(library.init);
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBe(library.init);
  expect(library.target).toBe(example);
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBe(example);
  expect(library.shown).toEqual([example]);
});

test('without an INIT file, the shortcut toggles manual setup and the last selection without a fake patch',async()=>{
  const library=new Library();
  await library.restore(bundledPatches().filter(input=>!input.init));
  expect(library.toggleInit()).toBe(false);
  const example=library.entries[0]!;
  library.select(example);
  library.query='triplet';
  expect(library.target).toBeUndefined();
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBeUndefined();
  expect(library.canToggleInit).toBe(true);
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBe(example);
  expect(library.query).toBe('triplet');
  expect(library.choices).toEqual([example]);
});

test('restored files stay available on INIT, explicit imports select, and a configured INIT replaces the default',async()=>{
  const saved={pack:'Imported',path:'saved.s6',read:async()=>synthetic().buffer};
  const library=new Library();
  await library.restore([...bundledPatches(),saved]);
  expect(library.current).toBe(library.init);
  expect(library.entries).toHaveLength(3);
  expect((await library.add([saved])).duplicates).toBe(1);
  expect(library.current?.path).toBe(saved.path);
  const local=new Library();
  await local.restore(bundledPatches([{...saved,init:true}]));
  expect(local.entries).toHaveLength(2);
  expect(local.current?.path).toBe(saved.path);
  expect(local.diagram?.diagram).toBe(true);
});

test('wave matches cover every sample and stay separate from both selectors',async()=>{
  const b=synthetic(8);
  b[0x8c0]=21;
  const v=new DataView(b.buffer);
  for (let i=0;i<WAVE_SAMPLES;i++) {
    const sample=Math.round(32768*Math.sin(Math.PI*(2*i+1)/WAVE_SAMPLES)/Math.cos(Math.PI/WAVE_SAMPLES));
    v.setInt16(WAVE_OFFSET+i*2,Math.min(32767,sample),true);
  }
  const {patch}=await readPatch(b.buffer,'noise.s6');
  expect(value(patch,'dds1.wave')).toMatchObject({text:'Noise',storedWave:'Sine'});
  expect(value(patch,'lfo1.wave')).toMatchObject({text:'Triangle',storedWave:'Blank'});
  expect(markdownReport(patch)).toContain('DDS 1 · Sine');
  const last=WAVE_OFFSET+WAVE_SAMPLES*2-1;
  b[last]=b[last]!^1;
  const changed=await readPatch(b.buffer,'noise.s6');
  expect(jsonReport(changed.patch).parameters.find(v=>v.id==='dds1.wave')).toMatchObject({value:'Noise',storedWave:null});
});

test.skipIf(!inputs.length)('built-in files round trip through the browser manifest', async () => {
  const library = new Library();
  const manifest = await Promise.all(inputs.map(async ({read, ...source}) =>
    ({...source, data:Buffer.from(await read()).toString('base64')})));
  const result = await library.add(unpack(manifest));
  expect(result.errors).toEqual([]);
  expect(result.added + result.duplicates).toEqual(inputs.length);
  const competingAmounts = new Map([
    ['PressureWaves BC', 'Aftertouch → LFO 1 rate has two saved amounts, -32768 at 0x968 and -27080 at 0x9E8.'],
    ['XtalSphere BC', 'Aftertouch → ENV 1 decay has two saved amounts, -23526 at 0x988 and -32768 at 0xB78.'],
    ['trond hammered strings', 'ENV 1 → ENV 1 decay has two saved amounts, -14754 at 0x984 and -23524 at 0xB74.'],
  ]);
  for (const entry of library.entries) {
    const input = inputs.find(f => f.pack === entry.pack && f.path === entry.path)!;
    expect(Buffer.from(entry.patch.bytes).equals(Buffer.from(await input.read()))).toBe(true);
    const warning = competingAmounts.get(entry.patch.name);
    expect(entry.patch.warnings).toEqual(warning ? [expect.stringContaining(warning)] : []);
    const view=new DataView(entry.patch.bytes.buffer);
    const cells=[];
    for(const [start,end] of [[0x960,0xce0],[36224,view.byteLength]] as const) {
      for(let offset=start;offset<end;offset+=2) {
        const raw=view.getInt16(offset,true);
        if(raw) cells.push({offset,raw});
      }
    }
    expect(entry.patch.amounts.map(({offset,raw})=>({offset,raw}))).toEqual(cells);
  }
});

test.skipIf(!inputs.some(i => i.init) || !inputs.some(i => i.pack === 'Factory'))('filtering, navigation, comparison and reimport share selection', async () => {
  const library = new Library();
  await library.add(inputs);
  library.select(library.init!);
  expect(value(library.current!.patch, 'dds1.wave').text).toBe('Saw');
  expect(value(library.current!.patch, 'filter.cutoff').normalized).toBe(1);
  library.pack = 'Factory';
  library.bank = 'E1';
  library.query = 'sporty';
  expect(library.shown).toHaveLength(1);
  expect(library.filter('Factory','E1','sprty bss')[0]).toBe(library.shown[0]);
  expect(library.filter('Factory','A1','sprty bss')).toHaveLength(0);
  expect(library.filter('Factory','','sprhrns')[0]?.patch.name).toContain('SuperHorns');
  library.step(-1);
  const sporty = library.current!;
  expect(sporty.patch.name).toContain('Sporty Bass');
  expect(library.target).toBe(library.init);
  expect(sporty.patch.amounts).toHaveLength(10);
  expect(value(sporty.patch,'dds1.wave').storedWave).toBe('UDO Factory 8');
  expect(sporty.patch.amounts[0]).toMatchObject({source:'Pedal/CV',destination:'Cross mod',raw:25200});
  library.select(library.init!, true);
  expect(library.shown).toHaveLength(library.entries.length);
  const result = await library.add([
    {pack:'Imported',path:'bad.s6', read:async()=>new ArrayBuffer(5)},
    {pack:'Imported',path:'duplicate.s6', read:async()=>sporty.patch.bytes.slice().buffer},
  ]);
  expect(result.errors).toHaveLength(1);
  expect(result.duplicates).toBe(1);
  expect(library.current).toBe(sporty);
});

test.skipIf(!inputs.some(i=>i.init)||!inputs.some(i=>i.pack==='Factory'))('setup is a separate reference and INIT comparison preserves navigation',async()=>{
  const library=new Library();
  await library.restore(inputs);
  expect(library.choices[0]).toBe(library.init);
  expect(library.step(1)).toBe(library.diagram);
  expect(library.step(-1)).toBe(library.init);
  expect(library.step(-1)).toBe(library.choices.at(-1));
  library.pack='Factory';
  library.bank='E1';
  const match=library.filter('Factory','E1','sporty bass')[0]!;
  library.select(match);
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBe(library.init);
  expect(library.toggleInit()).toBe(true);
  expect(library.current).toBe(match);
  expect(library.shown).toHaveLength(8);
  expect(library.step(1)?.patch.slot).toBe('3');
});

const extended = inputs.find(i => i.pack === 'ST49');
test.skipIf(!extended)('extended layout retains and compares all trailing bytes', async () => {
  const bytes = new Uint8Array(await extended!.read());
  const patch = parsePatch(bytes);
  expect(bytes.length).toBe(36416);
  bytes[36415] = bytes[36415]! ^ 1;
  expect(byteDifferences(patch, parsePatch(bytes))).toBe(1);
  bytes[36] = 4;
  expect(() => parsePatch(bytes)).toThrow('revision');
});
