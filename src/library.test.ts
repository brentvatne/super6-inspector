import {expect, test} from 'bun:test';
import {catalog} from '../scripts/catalog.ts';
import {Library, unpack} from './library.ts';
import {byteDifferences, parsePatch, value} from './patch.ts';

const inputs = await catalog();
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
  await library.add(inputs);
  library.includeSetup();
  library.select(library.init!);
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
