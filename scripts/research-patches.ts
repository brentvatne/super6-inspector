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
  [0xbb4,0x6f0], [0xc76,0x1a6], [0x9f0,0x79c], [0x9f4,0x71c], [0x9f6,0x19c],
] as const;
const shortFiles = corpus.filter(p => p.bytes.length === 36224);
const records = corpus.flatMap(({view,bytes})=>Array.from({length:6},(_,i)=>({
  bytes, byte:(offset:number)=>view.getUint8(offset+i*3200), word:(offset:number)=>view.getInt16(offset+i*3200,true),
})));
const gainRecords=records.filter(r=>r.bytes[36]!>2);
const tracking=records.filter(r=>r.bytes[0x8fb]===1);
const fixed=corpus.filter(p=>p.bytes[36]!>=4 && p.bytes[0x8fa]===1);
const withDepth=corpus.filter(p=>p.bytes[36]!>=4);
const earlier=corpus.filter(p=>p.bytes[36]!<4);
const attackDifferences=records.filter(({word})=>word(0x920)!==word(0xee));
const nonzeroCells=corpus.map(p=>Array.from({length:(0xce0-0x960)/2},(_,i)=>0x960+i*2)
  .filter(offset=>p.view.getInt16(offset,true)!==0));
const extension=corpus.flatMap(({bytes,view})=>{
  const words=[];
  for(let offset=0x8d80;offset<bytes.length;offset+=2) {
    const raw=view.getInt16(offset,true);
    if(raw) words.push({offset,raw,directRow:0x9e0+16*((offset-0x8d80)>>2)});
  }
  return words;
});
// Fit the drift multiplier using unmodulated filter and envelope words, independently of both LFOs.
function testDrift(heldOut:number) {
  let unique=0, nonzero=0, checked=0, matches=0, delayTime=0, zeroWithDefault=0;
  for(const [i,{view}] of corpus.entries()){
    const voices=records.slice(6*i,6*i+6);
    let lo=-32768, hi=32767;
    for(const {word} of voices) for(const a of [0xe0,0x10c,0x114,0xee,0xf6]) {
      const captured=word(a+0x400), coefficient=word(a+0x100);
      if(!coefficient || captured===32767 || captured===-32768) continue;
      if([1,3,4,5,6,7].some(j=>word(a+128*j))) continue;
      const delta=captured-word(a);
      const start=8192*delta/coefficient, end=8192*(delta+1)/coefficient;
      lo=Math.max(lo,coefficient>0?Math.ceil(start):Math.floor(end)+1);
      hi=Math.min(hi,coefficient>0?Math.ceil(end)-1:Math.floor(start));
    }
    if(lo===hi) unique++;
    else if(lo!==-32768 || hi!==32767 || voices.some(({word})=>word(heldOut+0x100))) continue;
    const k=lo===hi ? lo : 0;
    if(k) nonzero++;
    else if(view.getUint16(0x92e,true)===6553 && !view.getUint16(0x106,true)) zeroWithDefault++;
    for(const {bytes,word} of voices) {
      const velocityDepth=word(heldOut+0x80);
      let velocity=0;
      if(velocityDepth) {
        if(bytes[0x8df]) velocity=128-Math.round((word(0x918)-word(0x6c4))/(bytes[0x8df]===1 ? 51.2 : 128));
        else {
          // With dynamics off, require an independent velocity from the LFO 2 rate.
          if(heldOut===0x124 || !word(0x1a4)) continue;
          const fits=Array.from({length:128},(_,v)=>v).filter(v=>
            (k*word(0x224)+64*v*word(0x1a4)>>13)===word(0x524)-word(0x124));
          if(fits.length!==1) continue;
          velocity=fits[0]!;
        }
      }
      const adjustment=(word(heldOut+0x100)*k+64*velocity*velocityDepth)>>13;
      checked++;
      if(word(heldOut+0x400)===Math.min(32767,word(heldOut)+adjustment)) matches++;
    }
    if(view.getInt16(0x4c82,true)-view.getInt16(0x4b82,true)===(view.getInt16(0x4bc2,true)*k>>13)) delayTime++;
  }
  return {heldOut:'0x'+heldOut.toString(16),unique,nonzero,zeroWithDefault,checked,matches,delayTime};
}
const squares=Array.from({length:1024},(_,i)=>Math.min(32767,Math.round(32768*(Math.max(0,i-20)/983)**2)));
const square=new Set(squares);
const fineGrid=Array.from({length:128},(_,i)=>258*i);
const longRates=corpus.filter(p=>p.bytes.length===36416).map(p=>p.view.getUint16(0x124,true)).filter(x=>x!==15991);
const filterPairs=withDepth.map(({view,source,bytes})=>{
  const input=view.getInt16(0x932,true), coefficient=view.getInt16(0x5c4,true);
  const x=Math.max(0,((Math.abs(input)>>5)-20)/983);
  const q=Math.min(32767,Math.round(32768*x*x));
  const expected=bytes[0x8c5] ? (Math.sign(input)*18773*q)>>16 : 0;
  const paired=coefficient===view.getInt16(0x5d4,true);
  return {source,revision:bytes[36]!,input,coefficient,paired,squared:paired && coefficient===expected};
});
// For each input x, look for an integer depth d in 1..9386 with x² <= k*d < (x+1)².
// The largest input bounds k below. The smallest gives short intervals to test.
function filterFactors(inputs:number[]) {
  if (!inputs.length) return [];
  const low=Math.ceil(Math.max(...inputs)**2/9386), smallest=Math.min(...inputs);
  const high=(smallest+1)**2-1, factors:number[]=[];
  for(let d=1;d<=9386 && d*low<=high;d++){
    for(let k=Math.max(low,Math.ceil(smallest**2/d));k*d<=high;k++){
      if(inputs.every(x=>k*Math.ceil(x*x/k)<(x+1)**2)) factors.push(k);
    }
  }
  return factors;
}
const filterInputs=[...new Set(filterPairs.map(p=>Math.abs(p.input)).filter(Boolean))];
const pre8Inputs=[...new Set(filterPairs.filter(p=>p.revision<8).map(p=>p.input).filter(Boolean))];
const inverse=(depth:number)=>Math.floor(Math.sqrt(depth*114370));
const exceptions=filterPairs.filter(p=>!p.squared);
const earlyWords=earlier.map(p=>p.view.getInt16(0x5c4,true));
const reserved=new Set([...exceptions.map(p=>p.input),...earlyWords.map(inverse)]);
const factoryInputs=[...new Set(filterPairs.filter(p=>p.source==='factory' && p.input && !reserved.has(p.input)).map(p=>p.input))];
const laterRates=corpus.filter(p=>p.bytes[36]!>=7).map(p=>p.view.getUint16(0x124,true));
// Search every binary settings byte on examples where an enabled route would be nonzero.
function gateCandidates(files:typeof corpus, coefficients:number[]) {
  const enabled=files.map(({view})=>Number(coefficients.some(a=>view.getInt16(a,true)!==0)));
  const offsets=[];
  for(let a=0x8c0;a<0x910;a++) {
    if(files.length && files.every(({bytes},i)=>bytes[a]===enabled[i])) offsets.push('0x'+a.toString(16));
  }
  return {informative:files.length,off:enabled.filter(x=>!x).length,offsets};
}
const synced=corpus.filter(p=>p.bytes[0x8e8]===1);
const syncedLfo=synced.filter(p=>p.bytes[0x8f5]!<4);
const delayBeats=[1/12,3/32,1/8,1/6,3/16,1/4,1/3,3/8,1/2,2/3,3/4,1,4/3,3/2,2,8/3];
const lfoBeats=[32,16,8,4,...delayBeats.slice(3,15).reverse()];
// Newer saves can retain an unrelated base at 0xC2. Compare the two oscillators in each captured voice.
const tuneErrors=corpus.filter(p=>p.bytes[0x8cd]).map(({view,bytes})=>{
  const r=bytes[0x8cd]!, x=view.getUint16(0x914,true)-16384;
  const long=bytes.length===36416;
  const deltas=Array.from({length:12},(_,i)=>{
    const offset=0x4c0+(i>>1)*3200+(i%2)*16;
    return view.getInt16(offset+2,true)-view.getInt16(offset,true)-2048*(r-bytes[0x8cc]!);
  }).sort((a,b)=>a-b);
  const observed=long ? (deltas[5]!+deltas[6]!)/2 : view.getInt16(0xc2,true)-2048*r;
  const shortError=observed-6827-Math.floor(21*x/200);
  const longError=observed-6780-Math.floor(729*x/10000);
  const newer=bytes[36]!>=7;
  return {long,error:newer?longError:shortError,swapped:newer?shortError:longError};
});
const crossChecks = {
  drive:[0,1,2].map(code=>{
    const files=corpus.filter(p=>p.bytes[0x8db]===code);
    return {code,count:files.length,peak:files.length ? Math.max(...files.map(p=>p.view.getUint16(0xe2,true))) : null};
  }),
  hpf:{
    modes:count(corpus.map(p=>p.view.getUint16(0x8fa,true))),
    offAndPaired:records.filter(({word})=>word(0x538)===word(0x53a) && (word(0x538)===0)===(word(0x8fa)===0)).length,
    records:records.length, trackRecords:tracking.length,
    trackEnvelope:tracking.filter(({word})=>[0,1].every(i=>word(0x738+2*i)===(word(0x6c4+16*i)*3>>2))).length,
    trackBothLanes:tracking.filter(({word})=>[0,1].every(i=>
      word(0x738+2*i)===(word(0x6c4+16*i)*3>>2) && word(0x838+2*i)===(word(0x7c4+16*i)>>1))).length,
    fixedInputs:count(fixed.map(p=>p.view.getUint16(0x930,true))),
    fixedPrediction:fixed.filter(({view})=>10813+(21955*view.getUint16(0x930,true)>>15)===view.getInt16(0x538,true)).length,
    earlierFixed:count(earlier.filter(p=>p.view.getUint16(0x8fa,true)===1).map(p=>p.view.getInt16(0x538,true))),
    bend:records.filter(({bytes,word})=>[0x438,0x43a,0x4b8,0x4ba].every(a=>word(a)===bytes[0x8fb]!*word(0x3c4))).length,
  },
  env2Attack:{
    files:corpus.filter(({view})=>view.getInt16(0x920,true)!==view.getInt16(0xee,true)).length,
    differences:attackDifferences.length,
    voiceMatches:attackDifferences.filter(({word})=>word(0x4ee)===word(0xee)).length,
  },
  attackHold:{
    positive:corpus.filter(p=>p.view.getInt16(0x116,true)>0).length,
    copied:records.filter(({word})=>word(0x116)===word(0x516)).length,
    modulated:corpus.filter(({view})=>Array.from({length:8},(_,i)=>view.getInt16(0xc50+2*i,true)).some(Boolean)).length,
  },
  ddsLfoPitch:records.filter(({word})=>{
    const x=Math.max(0,((word(0x90a)>>3)-81)/3933);
    const depth=18678*Math.min(32767,Math.round(32768*x**3))>>15;
    return word(0xe8)===depth && word(0x4e8)===depth;
  }).length,
  superReset:records.filter(({byte})=>byte(0x8c2)===(byte(0x8c1)===1 ? byte(0x8c3) : 0)).length,
  lfo1Flags:records.filter(({byte})=>{
    const wave=byte(0x8f5);
    return wave<=5 && byte(0x8c8)===(wave<4?255:0) && byte(0x8c9)===(wave===5?255:0);
  }).length,
  clock:{
    tempoCopies:corpus.filter(({view})=>view.getUint16(0x4b96,true)===view.getUint16(0x4c96,true)).length,
    bpmInRange:corpus.filter(({view})=>{
      const bpm=view.getUint16(0x4b96,true)/64;
      return bpm>=30 && bpm<=300;
    }).length,
    syncedDelay:synced.length, delayMatches:synced.filter(({view})=>{
      const beats=delayBeats[view.getUint16(0x926,true)>>11]!;
      return view.getUint16(0x4b82,true)===Math.min(32767,Math.round(92160000*beats/view.getUint16(0x4b96,true)));
    }).length,
    syncedLfo:syncedLfo.length, lfoMatches:syncedLfo.filter(({view,bytes})=>{
      const beats=lfoBeats[view.getUint16(0x924,true)>>11]!;
      const rate=2048*Math.log2(view.getUint16(0x4b96,true)/beats)-13610.7-(bytes[36]!<4?539:0);
      return Math.abs(view.getInt16(0x11a,true)-Math.round(rate))<=1;
    }).length,
  },
  amplifier:{records:gainRecords.length, bothLanes:gainRecords.filter(({bytes,word})=>{
    const base=[16057,17367,17367,15074,16057][bytes[0x8f8]!];
    if(base===undefined) return false;
    const gain=base+(13107*word(0x912)>>15)+(bytes[0x8fb]===1?655:0)-(bytes[0x8db]===2?3604:0);
    return word(0x4c6)===gain && word(0x4d6)===gain;
  }).length},
  lfo2:{
    switches:{
      dds:gateCandidates(corpus.filter(({view})=>{
        const x=Math.max(0,((view.getUint16(0x902,true)>>3)-81)/3933);
        return Math.round(32768*x**3)>>4;
      }),[0x5c0,0x5c2]),
      vcf:gateCandidates(withDepth.filter(({view})=>{
        const input=view.getInt16(0x932,true);
        return (Math.sign(input)*18773*squares[Math.abs(input)>>5]!>>16)!==0;
      }),[0x5c4]),
      vca:gateCandidates(corpus.filter(({bytes,view})=>bytes[36]!>=6 && Math.floor(3*view.getInt16(0x934,true)/10)!==0),[0x5c6]),
    },
    triggerFlags:count(corpus.map(({bytes})=>bytes.slice(0x8f2,0x8f5).join(' '))),
    laterRates:laterRates.length,
    laterFineGrid:laterRates.filter(x=>x<=20478 && Math.floor(5*Math.ceil(4*x/5)/4)===x).length,
    nonInitLongRates:longRates.length,
    rateGrid:longRates.filter(x=>fineGrid.some(y=>(y*5>>3)===x)).length,
    depthFiles:withDepth.length,
    filterMatches:filterPairs.length-exceptions.length,
    inverseMatches:exceptions.filter(p=>p.paired && p.input>0 && inverse(p.coefficient)===p.input).length,
    distinctMagnitudes:filterInputs.length, factors:filterFactors(filterInputs),
    pre8Inputs:pre8Inputs.length, pre8Factors:filterFactors(pre8Inputs),
    restrictedFactoryInputs:factoryInputs.length, restrictedFactors:filterFactors(factoryInputs),
    matrixChecks:withDepth.filter(({view})=>view.getInt16(0xbe2,true)>0).map(({view})=>({
      input:view.getInt16(0x932,true), fromAmount:inverse(view.getInt16(0xbe2,true)),
    })),
    earlierFilterWords:count(earlyWords),
    earlierEstimates:earlyWords.filter(x=>x>0 && x<=9386).map(inverse),
    amplifierNonzero:records.filter(({word})=>word(0x5c6)||word(0x5d6)).length,
    amplifierInputs:count(corpus.filter(p=>p.bytes[36]!>=6).map(p=>p.view.getInt16(0x934,true))),
    amplifierRecords:records.filter(({bytes})=>bytes[36]!>=6).length,
    amplifierMatches:records.filter(({word,bytes})=>bytes[36]!>=6 &&
      [0x5c6,0x5d6].every(a=>word(a)===(bytes[0x8cb] ? Math.floor(3*word(0x934)/10) : 0))).length,
    pitchGate:records.filter(({bytes,word})=>{
      const x=Math.max(0,((word(0x902)>>3)-81)/3933);
      const depth=bytes[0x8e7]!*(Math.min(32767,Math.round(32768*x**3))>>4);
      return [0x5c0,0x5d0].every(a=>word(a)===(bytes[0x8fe]?0:depth) && word(a+2)===(bytes[0x8ff]?0:depth));
    }).length,
  },
  filterBendCopies:records.filter(({word})=>[0x3d4,0x444,0x454].every(a=>word(a)===word(0x3c4))).length,
  pitchBend:records.filter(({bytes,word})=>{
    const x=Math.max(0,((word(0x900)>>3)-81)/3933);
    const depth=Math.min(32767,Math.round(32768*x**3))>>4;
    return [0x3c0,0x3d0,0x440,0x450].every(a=>word(a)===(bytes[0x8fc]?0:depth) && word(a+2)===(bytes[0x8fd]?0:depth));
  }).length,
  squaredLevels:[0x120,0xf4,0xf8].map(offset=>({offset:'0x'+offset.toString(16),
    matches:corpus.filter(({view})=>square.has(view.getUint16(offset,true))).length})),
  drift:[0x11c,0x124,0x126].map(testDrift),
  tentative:{
    decayHolds:[0x110,0xf2].map(a=>({offset:'0x'+a.toString(16),positiveByRevision:count(corpus
      .filter(({view})=>view.getUint16(a,true)>0).map(({bytes})=>bytes[36]!))})),
    arpHold:count(corpus.map(({bytes})=>[bytes[0x8ed],bytes[0x8ee]].join('/'))),
    linkedSequence:count(corpus.filter(({bytes})=>bytes[0x8ec]===4 || bytes[0x8f9]).map(({bytes})=>[bytes[0x8ec],bytes[0x8f9]].join('/'))),
  },
  glide:records.filter(({bytes,word})=>word(0x132)===(bytes[0x8f8]!<2?word(0x91a):0)).length,
  whiteNoise:corpus.filter(({bytes,view})=>bytes[0x8c4]===Number(bytes[0x8f5]===2&&view.getUint16(0x924,true)===32767)).length,
  modulation:{nonempty:nonzeroCells.filter(c=>c.length).length, cells:nonzeroCells.flat().length, extension,
    rows:count(nonzeroCells.flat().map(a=>'0x'+(a&~15).toString(16)))},
  coefficients: coefficientPairs.map(([cell, coefficient]) => ({
    cell:cell.toString(16), coefficient:coefficient.toString(16),
    nonZero:corpus.filter(p => p.view.getInt16(cell,true) !== 0).length,
    differing:corpus.filter(p => p.view.getInt16(cell,true) !== p.view.getInt16(coefficient,true)).length,
  })),
  keytrack:count(shortFiles.map(p => `${p.bytes[0x8de]} / ${p.view.getUint16(0x7c4,true)}`)),
  delayLevel:[0,32767].map(marker=>{
    const group=corpus.filter(({view})=>[0x4b9c,0x4c9c].every(a=>view.getUint16(a,true)===marker));
    const matches=group.filter(({view})=>{
      const raw=view.getUint16(0x928,true);
      const gain=Math.min(32767,28672+(view.getUint16(0x4b82,true)>>1))-Math.max(0,(view.getUint16(0x4b84,true)>>1)-12288);
      return view.getUint16(0x4b80,true)===(marker ? raw : (raw*gain)>>15);
    }).length;
    return {marker,files:group.length,matches,revisions:count(group.map(p=>p.bytes[36]!))};
  }),
  delayAgreement:corpus.filter(p=>p.view.getUint16(0x92a,true)===p.view.getUint16(0x4b84,true)).length,
  pulseWidthAgreement:corpus.filter(({view})=>view.getUint16(0xea,true)===16384+(view.getUint16(0x92c,true)>>1)).length,
  spreadFromWidth:records.filter(({bytes,word})=>{
    const input=2*(word(0xea)-16384);
    if (input<0 || input>32767) return false;
    const shift=bytes[36]!<4 || word(0x54a)!==word(0x56a) ? 9 : 1;
    const spread=bytes[0x8c1] ? squares[input>>5]!>>shift : 0;
    return [0xca,0xda,0x4ca,0x4da].every(a=>word(a)===spread);
  }).length,
  superSpreadAgreement:corpus.filter(p=>Boolean(p.view.getUint16(0xca,true))===Boolean(p.view.getUint16(0x92c,true)&&p.bytes[0x8c1])).length,
  pitch:{total:shortFiles.length, exact:shortFiles.filter(({view,bytes})=>{
    const range=bytes[0x8cd]!, tune=view.getUint16(0x914,true);
    return view.getUint16(0xc2,true)===(range?range*2048+6827+Math.floor((tune-16384)*21/200):(tune*11469>>14));
  }).length,
    shortBaseErrors:count(tuneErrors.filter(t=>!t.long).map(t=>t.error)),
    longMedianErrors:count(tuneErrors.filter(t=>t.long).map(t=>t.error)),
    swappedWithinOne:tuneErrors.filter(t=>Math.abs(t.swapped)<=1).length},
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
