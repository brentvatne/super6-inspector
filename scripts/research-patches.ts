import {files} from './catalog.ts';
import {resolve, dirname} from 'node:path';
import {createHash} from 'node:crypto';

// Reports hypotheses separately from the application's mapping registry.
const config = resolve(process.argv[2] ?? 'patch-sources.local.json');
const sources = await Bun.file(config).json() as {id: string; path: string}[];
const corpus: {source: string; path: string; hash: string; bytes: Uint8Array; view: DataView}[] = [];
for (const source of sources) {
  for (const path of await files(resolve(dirname(config), source.path))) {
    const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
    if (bytes.length < 19840) throw new Error(`Truncated patch: ${path}`);
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (corpus.some(p => p.hash === hash)) continue;
    corpus.push({source:source.id, path, hash, bytes, view:new DataView(bytes.buffer)});
  }
}
const count = (values: (string | number)[]) => Object.fromEntries([...new Set(values)].sort().map(v => [v,values.filter(x => x === v).length]));
const refs = [
  {suffix:'e1/p2_Sporty_Bass_MJ.s6', cutoff:2.1, lfo2:6.6, super:1, wave:8,
    amounts:[[0x97a,6.2],[0x98a,3.3],[0x99a,5],[0x9aa,-4.8],[0x9ca,4.3],[0x97c,-.5],[0x9bc,-1.2],[0x9cc,-6.5],[0x98e,4.7],[0x99e,4.3]]},
  {suffix:'c1/p3_Starburst_Keys_DZ.s6', cutoff:2.9, lfo2:4.3, super:2, wave:7, amounts:[[0x97a,6.4]]},
  {suffix:'g1/p3_Crickets_BC.s6', cutoff:2.1, lfo2:.3, super:0, wave:10,
    amounts:[[0xae4,-7.8],[0xb82,-5.8],[0xbe8,3.2],[0xbf8,5.8],[0xc28,4.3]]},
];
const references = refs.map(r => {
  const p = corpus.find(p => p.source === 'factory' && p.path.endsWith(r.suffix));
  if (!p) throw new Error(`Missing reference ${r.suffix}`);
  return {file:r.suffix, sha256:p.hash,
    selectors:{superRaw:p.bytes[0x8c1], superExpected:r.super, waveRaw:p.bytes[0x8c0], waveExpected:r.wave},
    candidates:{
      cutoff:{raw:p.view.getUint16(0x916,true), predicted:p.view.getUint16(0x916,true)*14/32767, reference:r.cutoff},
      lfo2:{raw:p.view.getUint16(0x124,true), predicted:p.view.getUint16(0x124,true)*40/3/32767, reference:r.lfo2},
    },
    savedMatrixAmounts:r.amounts.map(([offset,expected]) => {
      const raw=p.view.getInt16(offset!,true), predicted=raw/4096;
      return {offset:`0x${offset!.toString(16)}`, raw, predicted, reference:expected, error:Math.abs(predicted-expected!)};
    }),
  };
});
const fields = [0x8c0,0x8c1,0x8db,0x8df].map(offset => ({offset:`0x${offset.toString(16)}`,
  values:count(corpus.map(p => p.bytes[offset]!)),
  disagreeingBlocks:corpus.filter(p => new Set(Array.from({length:6},(_,i) => p.bytes[offset+i*3200])).size !== 1).map(p => p.path),
}));
// Check saved routing against the independently stored coefficients, including zeroes.
const coefficientPairs = [
  [0x97a,0x2b4], [0x97c,0x4b4], [0x9ca,0x4be4], [0x9cc,0x4c64], [0x9ce,0x4c44],
  [0xc28,0x33c], [0xc26,0x1bc], [0xc24,0x73c], [0xc48,0x308], [0xc44,0x708], [0xc52,0x616],
] as const;
const shortFiles = corpus.filter(p => p.bytes.length === 36224);
const pitches = shortFiles.filter(p => p.bytes[0x8cd] !== 0);
const crossChecks = {
  drive:[0,1,2].map(code=>{
    const files=corpus.filter(p=>p.bytes[0x8db]===code);
    return {code,count:files.length,peak:files.length ? Math.max(...files.map(p=>p.view.getUint16(0xe2,true))) : null};
  }),
  amplifierBaselineWithinTwo:corpus.filter(({bytes,view})=>{
    const base=[.49,.53,.53,.46,.49][bytes[0x8f8]!];
    if(base===undefined) return false;
    const predicted=.4*view.getUint16(0x912,true)+32767*(base-(bytes[0x8db]===2 ? .11 : 0));
    return Math.abs(view.getInt16(0x4c6,true)-predicted)<=2;
  }).length,
  coefficients: coefficientPairs.map(([cell, coefficient]) => ({
    cell:cell.toString(16), coefficient:coefficient.toString(16),
    nonZero:corpus.filter(p => p.view.getInt16(cell,true) !== 0).length,
    differing:corpus.filter(p => p.view.getInt16(cell,true) !== p.view.getInt16(coefficient,true)).length,
  })),
  keytrack:count(shortFiles.map(p => `${p.bytes[0x8de]} / ${p.view.getUint16(0x7c4,true)}`)),
  delayAgreement:corpus.filter(p=>p.view.getUint16(0x92a,true)===p.view.getUint16(0x4b84,true)).length,
  pulseWidthAgreement:corpus.filter(p=>Math.abs(p.view.getUint16(0xea,true)-16384-p.view.getUint16(0x92c,true)/2)<2).length,
  superSpreadAgreement:corpus.filter(p=>Boolean(p.view.getUint16(0xca,true))===Boolean(p.view.getUint16(0x92c,true)&&p.bytes[0x8c1])).length,
  pitch:{total:pitches.length, within40:pitches.filter(p=>Math.abs(p.view.getUint16(0xc2,true)-p.bytes[0x8cd]!*2048-5120-p.view.getUint16(0x914,true)/9.6)<=40).length},
};
console.log(JSON.stringify({
  crossChecks,
  evidence:'https://forum.udo-audio.com/t/patch-file-decoding/451',
  distinctFiles:corpus.length, packs:count(corpus.map(p=>p.source)),
  revisions:count(corpus.map(p=>p.view.getUint32(36,true))), sizes:count(corpus.map(p=>p.bytes.length)),
  fields, references,
  candidateRanges:[0x916,0x124].map(offset=>({offset:`0x${offset.toString(16)}`,
    min:Math.min(...corpus.map(p=>p.view.getUint16(offset,true))), max:Math.max(...corpus.map(p=>p.view.getUint16(offset,true)))})),
  hazelSavedTable:corpus.filter(p=>p.source==='hazel').map(p=>({file:p.path.split('/').at(-1),
    nonzeroWords:Array.from({length:(0xce0-0x934)/2},(_,i)=>p.view.getInt16(0x934+i*2,true)).filter(Boolean).length})),
  caveat:'The reference files selected these hypotheses; agreement is not independent validation. Saved matrix words are not proven to describe active routes across revisions. Candidate continuous scales are not physical control positions.',
},null,2));
