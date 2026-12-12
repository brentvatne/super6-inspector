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
      cutoff:{raw:p.view.getUint16(0x916,true), predicted:p.view.getUint16(0x916,true)*10/22937, reference:r.cutoff},
      lfo2:{raw:p.view.getUint16(0x124,true), predicted:p.view.getUint16(0x124,true)*10/24575, reference:r.lfo2},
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
const records = corpus.flatMap(({view,bytes})=>Array.from({length:6},(_,i)=>({
  bytes, word:(offset:number)=>view.getInt16(offset+i*3200,true),
})));
const gainRecords=records.filter(r=>r.bytes[36]!>2);
const tracking=records.filter(r=>r.bytes[0x8fb]===1);
const fixed=corpus.filter(p=>p.bytes[36]!>=4 && p.bytes[0x8fa]===1);
const withDepth=corpus.filter(p=>p.bytes[36]!>=4);
const nonzeroCells=corpus.map(p=>Array.from({length:(0xce0-0x960)/2},(_,i)=>0x960+i*2)
  .filter(offset=>p.view.getInt16(offset,true)!==0));
// Fit the other LFO words without using the disputed drift depth or the delay under test.
function testDrift(heldOut:number) {
  const inputs=[0x11a,0x11c,0x124,0x126].filter(a=>a!==heldOut);
  let unique=0, nonzero=0, matches=0, delayTime=0, zeroWithDefault=0;
  for(const [i,{view}] of corpus.entries()){
    const voices=records.slice(6*i,6*i+6);
    let lo=-32768, hi=32767;
    for(const {word} of voices) for(const a of inputs) {
      // delta <= coefficient * k / 8192 < delta + 1
      const delta=word(a+0x400)-word(a), coefficient=word(a+0x100);
      if(!coefficient) {
        if(delta) throw new Error('Nonzero LFO drift with zero coefficient: '+corpus[i]!.path);
        continue;
      }
      const start=8192*delta/coefficient, end=8192*(delta+1)/coefficient;
      lo=Math.max(lo,coefficient>0?Math.ceil(start):Math.floor(end)+1);
      hi=Math.min(hi,coefficient>0?Math.ceil(end)-1:Math.floor(start));
    }
    if(lo!==hi) continue;
    const k=lo;
    unique++;
    if(k) nonzero++;
    else if(view.getUint16(0x92e,true)===6553 && !view.getUint16(0x106,true)) zeroWithDefault++;
    matches+=voices.filter(({word})=>word(heldOut+0x400)-word(heldOut)===(word(heldOut+0x100)*k>>13)).length;
    if(view.getInt16(0x4c82,true)-view.getInt16(0x4b82,true)===(view.getInt16(0x4bc2,true)*k>>13)) delayTime++;
  }
  return {heldOut:'0x'+heldOut.toString(16),unique,nonzero,zeroWithDefault,matches,delayTime};
}
const square=new Set(Array.from({length:1024},(_,i)=>Math.min(32767,Math.round(32768*(Math.max(0,i-20)/983)**2))));
const fineGrid=Array.from({length:128},(_,i)=>258*i);
const longRates=corpus.filter(p=>p.bytes.length===36416).map(p=>p.view.getUint16(0x124,true)).filter(x=>x!==15991);
const crossChecks = {
  drive:[0,1,2].map(code=>{
    const files=corpus.filter(p=>p.bytes[0x8db]===code);
    return {code,count:files.length,peak:files.length ? Math.max(...files.map(p=>p.view.getUint16(0xe2,true))) : null};
  }),
  hpf:{
    modes:count(corpus.map(p=>p.view.getUint16(0x8fa,true))),
    offAndPaired:records.filter(({word})=>word(0x538)===word(0x53a) && (word(0x538)===0)===(word(0x8fa)===0)).length,
    records:records.length, trackRecords:tracking.length,
    trackBothLanes:tracking.filter(({word})=>[0,1].every(i=>
      word(0x738+2*i)===(word(0x6c4+16*i)*3>>2) && word(0x838+2*i)===(word(0x7c4+16*i)>>1))).length,
    fixedInputs:count(fixed.map(p=>p.view.getUint16(0x930,true))),
    fixedPrediction:fixed.filter(({view})=>10813+(21955*view.getUint16(0x930,true)>>15)===view.getInt16(0x538,true)).length,
  },
  amplifier:{records:gainRecords.length, bothLanes:gainRecords.filter(({bytes,word})=>{
    const base=[16057,17367,17367,15074,16057][bytes[0x8f8]!];
    if(base===undefined) return false;
    const gain=base+(13107*word(0x912)>>15)+(bytes[0x8fb]===1?655:0)-(bytes[0x8db]===2?3604:0);
    return word(0x4c6)===gain && word(0x4d6)===gain;
  }).length},
  lfo2:{
    triggerFlags:count(corpus.map(({bytes})=>bytes.slice(0x8f2,0x8f5).join(' '))),
    nonInitLongRates:longRates.length,
    rateGrid:longRates.filter(x=>fineGrid.some(y=>(y*5>>3)===x)).length,
    depthFiles:withDepth.length,
    filterMatches:withDepth.filter(({view})=>{
      const x=Math.max(0,((view.getUint16(0x932,true)>>5)-20)/983);
      const q=Math.min(32767,Math.round(32768*x*x));
      return view.getInt16(0x5c4,true)===(18773*q>>16);
    }).length,
    earlierFilterWords:count(corpus.filter(p=>p.bytes[36]!<4).map(p=>p.view.getInt16(0x5c4,true))),
    amplifierNonzero:records.filter(({word})=>word(0x5c6)||word(0x5d6)).length,
  },
  filterBendCopies:records.filter(({word})=>[0x3d4,0x444,0x454].every(a=>word(a)===word(0x3c4))).length,
  squaredLevels:[0x120,0xf4,0xf8].map(offset=>({offset:'0x'+offset.toString(16),
    matches:corpus.filter(({view})=>square.has(view.getUint16(offset,true))).length})),
  drift:[0x11c,0x126].map(testDrift),
  glide:records.filter(({bytes,word})=>word(0x132)===(bytes[0x8f8]!<2?word(0x91a):0)).length,
  whiteNoise:corpus.filter(({bytes,view})=>bytes[0x8c4]===Number(bytes[0x8f5]===2&&view.getUint16(0x924,true)===32767)).length,
  modulation:{nonempty:nonzeroCells.filter(c=>c.length).length, cells:nonzeroCells.flat().length,
    rows:count(nonzeroCells.flat().map(a=>'0x'+(a&~15).toString(16)))},
  coefficients: coefficientPairs.map(([cell, coefficient]) => ({
    cell:cell.toString(16), coefficient:coefficient.toString(16),
    nonZero:corpus.filter(p => p.view.getInt16(cell,true) !== 0).length,
    differing:corpus.filter(p => p.view.getInt16(cell,true) !== p.view.getInt16(coefficient,true)).length,
  })),
  keytrack:count(shortFiles.map(p => `${p.bytes[0x8de]} / ${p.view.getUint16(0x7c4,true)}`)),
  delayAgreement:corpus.filter(p=>p.view.getUint16(0x92a,true)===p.view.getUint16(0x4b84,true)).length,
  pulseWidthAgreement:corpus.filter(p=>Math.abs(p.view.getUint16(0xea,true)-16384-p.view.getUint16(0x92c,true)/2)<2).length,
  superSpreadAgreement:corpus.filter(p=>Boolean(p.view.getUint16(0xca,true))===Boolean(p.view.getUint16(0x92c,true)&&p.bytes[0x8c1])).length,
  pitch:{total:shortFiles.length, exact:shortFiles.filter(({view,bytes})=>{
    const range=bytes[0x8cd]!, tune=view.getUint16(0x914,true);
    return view.getUint16(0xc2,true)===(range?range*2048+6827+Math.floor((tune-16384)*21/200):Math.floor(tune*7/10));
  }).length},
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
    nonzeroWords:Array.from({length:(0xce0-0x960)/2},(_,i)=>p.view.getInt16(0x960+i*2,true)).filter(Boolean).length})),
  caveat:'The reference files selected these hypotheses; agreement is not independent validation. Saved matrix words are not proven to describe active routes across revisions. Candidate continuous scales are not physical control positions.',
},null,2));
