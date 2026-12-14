import {cubicDepth, squaredDepth, tuneDelta} from './schema.ts';
import {amplifierLevel, oscillatorGains} from './mixer.ts';

type Range = [low:number, high:number];
type Reading = {raw:number; predicted:Range|null; reference?:boolean; earlier?:number};
export type Effect = {earlier:number; raw:number; predicted:number|null};
const blocks=Array.from({length:6},(_,i)=>3200*i);
const stackIntervals=[[],[0,0,0,0,0,0],[0,0,0,12,12,12],[0,0,7,7,12,12],[0,4,7,12,16,19]];
type Stereo = {left:Reading; right:Reading; shared?:never; dds1?:never; dds2?:never};
type Shared = {shared:Reading; left?:never; right?:never; dds1?:never; dds2?:never};
type Oscillators = {dds1:Reading; dds2:Reading; left?:never; right?:never; shared?:never};
export type Snapshot = {
  voices:Stereo[]|Shared[]|Oscillators[];
  base?:number|null;
  blankNotes?:number[];
  keytrack?:{raw:number; expected:number|null};
};
const modulationWords = {
  'dds.lfo':0xe8, 'filter.resonance':0xe0, 'filter.lfo':0xf8, 'filter.dds2':0x13c, 'amp.lfo':0x108,
};
const envelopeWords = {
  'env1.attack':0x10c, 'env1.decay':0x10e, 'env1.sustain':0x112, 'env1.release':0x114, 'env1.hold':0x116,
  'env2.attack':0xee, 'env2.decay':0xf0, 'env2.sustain':0xf4, 'env2.release':0xf6,
  'lfo1.delay':0x11c, 'lfo2.delay':0x126,
};
const times=new Map([[0x10e,0x91e],[0x114,0x90c],[0xf0,0x922],[0xf6,0x90e]]);
const exact=(x:number):Range=>[x,x];

// Intersect the integer solutions of delta = floor((scale * x + known) / 8192).
function constrain(range:Range, scale:number, delta:number, known=0) {
  const lower=delta*8192-known;
  if (!scale) {
    if (lower>0 || lower+8191<0) range[1]=range[0]-1;
    return;
  }
  const a=lower/scale, b=(lower+8191)/scale;
  range[0]=Math.max(range[0],Math.ceil(Math.min(a,b)));
  range[1]=Math.min(range[1],Math.floor(Math.max(a,b)));
}
const unique = ([lo,hi]:Range) => lo===hi ? lo : undefined;

function trackedTime(input:number, track:number, note:number, newer:boolean) {
  if (track && note>=48) return input*(32768-4096*track)>>15;
  const gain=32767-(newer ? (683*track*note)>>3 : Math.floor(32768*track*note/384));
  return input*(newer ? gain : gain<<16>>16)>>15;
}

function pitchNote(view:DataView,voice:number,version:number) {
  const left=3*view.getInt16(voice+0x4ce,true)/512-32.5;
  const right=3*view.getInt16(voice+0x4de,true)/512-32.5;
  const legacy=version<4 && left-Math.round(left)+right-Math.round(right)<-6/256;
  return Math.round(left)-12*(view.getUint8(0x8e3)-2)+(legacy ? 3 : 0);
}

function legacyOffset(note:number) {
  const root=Math.round(3*note/512-32.5);
  if (note) return note-Math.floor((512*root+16640)/3);
}

function unisonNotes(version:number, selector:number, reference:number) {
  const intervals=stackIntervals[selector];
  if (!intervals?.length || version>=8 || !reference) return;
  const legacy=version<4;
  const root=Math.round(3*reference/512-32.5);
  const bias=legacy ? legacyOffset(reference) : 0;
  if (bias!==0 && bias!==-3) return;
  const notes=intervals.map((interval,index)=>{
    const note=root+interval;
    const center=Math.floor((512*note+(legacy ? 16640 : 16639))/3)+bias;
    const shift=Math.max(0,Math.floor((note-bias+8)/(legacy ? 16 : 24)));
    if (legacy) {
      const sign=index%2 ? 1 : -1;
      return {left:center+sign*(8*index>>shift),right:center-sign*(9*index>>shift)};
    }
    const spread=7*(index+1)>>shift;
    return {left:center+spread,right:center-spread};
  });
  if (notes[0]?.left===reference) return notes;
}

function envelopeNote(view:DataView,k:number,version:number) {
  const w=(a:number)=>view.getInt16(k+a,true);
  const track=view.getUint8(0x8e2), mode=view.getUint8(0x8f8), octave=view.getUint8(0x8e3);
  if (!track) return 0;
  if (track>2 || mode>4 || octave>4) return;
  let note=pitchNote(view,k,version);
  if (mode===3) {
    const interval=stackIntervals[view.getUint8(0x4b61)]?.[k/3200];
    if (interval===undefined) return;
    note-=interval;
  }
  // Mono modes can retain a different note. Before revision 7 both release bases
  // also distinguish a stale pitch from the index used for envelope tracking.
  const mono=mode===1 || mode===2;
  const fits=(n:number)=>trackedTime(w(0x90c),track,n,false)===w(0x114)
    && (version>=7 || trackedTime(w(0x90e),track,n,false)===w(0xf6));
  if (!mono && (version>=7 || fits(note))) return w(0x4ce) ? note : undefined;
  let found:number|undefined;
  for (let n=-55;n<=48;n++) if (fits(n)) {
    if (found!==undefined) return;
    found=n;
  }
  return found;
}

export function savedState(view:DataView, slider:number|null, trigger:number|undefined) {
  const w=(a:number)=>view.getInt16(a,true);
  const version=view.getUint32(36,true), newer=version>=7;
  const track=[0,3277,9830][view.getUint8(0x8de)];
  const step=version===8 ? 4 : 1;
  const base=track===undefined || slider===null ? null : step*Math.floor((slider-track)/step);
  const dynamics=view.getUint8(0x8df);
  const gainScale=(newer ? [0,19661,27853] : [0,16384,24576])[dynamics];
  const depthScale=[0,6554,16384][dynamics];
  const envelopeSlider=w(0x918);
  const hpf=view.getUint16(0x8fa,true);
  const snapshots:Record<string,Snapshot>={};

  const adjustment=(index:number,scale:number)=>((256*index-32767)*scale)>>15;
  function velocityIndex(delta:number,scale:number) {
    const index=Math.round((delta*32768/scale+32767)/256);
    if (index>=0 && index<=127 && adjustment(index,scale)===delta) return index;
  }
  function gainVelocity(start:number) {
    if (version>=4 && gainScale) return velocityIndex(w(start+0x4cc)-32768,gainScale);
  }
  function filterEnvelope(start:number) {
    if (envelopeSlider<0 || depthScale===undefined) return;
    if (!depthScale) return envelopeSlider;
    const index=gainVelocity(start);
    if (index!==undefined) return envelopeSlider+adjustment(index,depthScale);
  }
  function velocity(start:number) {
    if (!depthScale) return;
    const index=velocityIndex(w(start+0x6c4)-envelopeSlider,depthScale);
    if (version<4 || index===gainVelocity(start)) return index;
  }

  // A saturated destination cannot give a two-sided bound on its source.
  function isolated(i:number, ...allowed:number[]) {
    const raw=w(i+0x400);
    if (raw===-32768 || raw===32767) return false;
    for (const lane of [1,3,4,5,6,7]) if (!allowed.includes(lane) && w(i+128*lane)) return false;
    return true;
  }
  function driftRange(bases:number[]) {
    const range:Range=[-32768,32767];
    for (const k of blocks) {
      const v=velocity(k);
      for (const b of bases) {
        const i=k+b, depth=w(i+128);
        if (!isolated(i,1) || !w(i+256) || (depth && v===undefined)) continue;
        constrain(range,w(i+256),w(i+0x400)-w(i),64*depth*(v??0));
      }
    }
    return range;
  }
  const left=driftRange([0x11a,0x124,0xe0]);
  // Where rates alone leave several choices, check resonance at neutral pressure.
  if (left[0]<left[1]) for (const k of blocks) {
    const i=k+0xe0, v=velocity(k);
    if (w(i+512) && isolated(i,1,4) && (!w(i+128) || v!==undefined))
      constrain(left,w(i+256),w(i+0x400)-w(i),64*w(i+128)*(v??0));
  }
  const drift=unique(left);
  const envelopeRefs=[0xee,0x10c,0x11c,0x126];
  const amountDrift=driftRange(envelopeRefs);
  const rateDrift=unique(driftRange([...envelopeRefs,0xe0]));
  const right:Range=[-32768,32767];
  function pitch(k:number) {
    if (drift===undefined && w(k+0x1c0)) return;
    return w(k+0x4c0)-Math.floor((drift??0)*w(k+0x1c0)/8192);
  }
  for (const k of blocks) {
    const first=pitch(k);
    if (first!==undefined) constrain(right,w(k+0x1d0),w(k+0x4d0)-first);
  }
  function constrainSource(range:Range, i:number, lane:number, unit:number, start=w(i), known=0) {
    constrain(range,unit*w(i+lane*128),w(i+1024)-start,known+(drift??0)*w(i+256));
  }
  function pairedVelocity(start:number) {
    return view.getUint8(0x4b60)===1 && w(start+0x4ce)===w(start+0x4de);
  }
  function sourceVelocity(k:number,side:number) {
    if (dynamics!==0) return velocity(k+side);
    if (side && !pairedVelocity(k)) return;
    const range:Range=[0,127];
    for (const b of [0x11a,0x120,0x124]) {
      const i=k+b;
      if (w(i+128) && isolated(i,1) && (drift!==undefined || !w(i+256))) constrainSource(range,i,1,64);
    }
    return unique(range);
  }
  const velocities=blocks.map(k=>[sourceVelocity(k,0),sourceVelocity(k,16)]);
  const pedalDestinations=[0x108,0x13e,0x134,0x13c,0xe0,0x11a,0x120,0xea];
  function pedalIndex() {
    const range:Range=[0,127];
    for (const b of pedalDestinations) {
      if (!w(b+384)) continue;
      if (b===0x108 && w(b+384)!==w(0xc4a)) return;
      if (b===0x13e && w(b+384)!==w(0xb3a)) return;
      for (const k of blocks) {
        const i=k+b, v=velocities[k/3200]![0];
        const usable=isolated(i,1,3) || (b===0xe0 && !w(i+640) && w(i+1024)===w(i));
        if (!usable || (w(i+128) && v===undefined) || (w(i+256) && drift===undefined)) continue;
        if (w(i+384)!==w(b+384)) return;
        constrainSource(range,i,3,64,b===0x13e ? w(k+0x910) : w(i),64*w(i+128)*(v??0));
      }
    }
    return unique(range);
  }
  // If only cutoff can give the pedal position, reserve the first left
  // reading as input. Never override conflicting independent destinations.
  const pedalReference=base!==null && w(0x244)!==0 && w(0x244)===w(0xbea)
    && isolated(0xc4,3,6,7) && !w(0x438) && !pedalDestinations.some(b=>w(b+384))
    ? sourceIndex(0xc4,3,base,drift) : undefined;
  const pedal=pedalReference??pedalIndex();

  // Use a different destination for each check. A pressure reading inferred
  // from the cutoff must never be used to predict that same cutoff.
  function pressure(i:number,start=w(i)) {
    if (!w(i+512) || !isolated(i,4) || (w(i+256) && drift===undefined)) return;
    const range:Range=[0,8192];
    constrainSource(range,i,4,1,start);
    return range[0]===0 && range[1]>=0 ? 0 : unique(range);
  }
  function trackBend() {
    if (hpf!==256 || !w(0x3c4)) return 0;
    if (base===null) return;
    const bend:Range=[-8192,8192];
    for (const k of blocks) {
      const a=k+0xc4;
      if (!isolated(a,4,6,7) || (w(a+256) && drift===undefined)) return;
      const t=pressure(k+0x13c)??pressure(k+0x112);
      if (t===undefined && w(a+512)) return;
      constrainSource(bend,a,6,1,base,(t??0)*w(a+512));
    }
    if (bend[0]>bend[1]) return;
    if (bend[0]<=0 && bend[1]>=0) return 0;
    const effect=(x:number)=>Math.floor(x*w(0x3c4)/8192);
    if (effect(bend[0])===effect(bend[1])) return effect(bend[0]);
  }
  const bendDelta=trackBend();
  function highpass() {
    if (hpf===0) return 0;
    if (hpf===1 && version>=4 && w(0x930)>=0) return 10813+((21955*w(0x930))>>15);
    if (hpf===256 && version<8 && base!==null && bendDelta!==undefined) return 16384+Math.floor(base/2)+bendDelta;
  }
  const high=highpass();
  const key=w(0x838);
  const uniform=blocks.every(k=>w(k+0x838)===key && w(k+0x83a)===key);
  const expected=hpf===256 ? w(0x7c4)>>1 : hpf<=1 ? 0 : null;
  function fixed(a:number,x:number|undefined):Reading {
    return {raw:w(a),predicted:x===undefined ? null : exact(x)};
  }
  function shared(b:number, prediction:number|undefined) {
    return {voices:blocks.map(k=>({shared:fixed(k+b,prediction)}))};
  }
  snapshots['filter.env']={voices:blocks.map(start=>({
    left:fixed(start+0x6c4,filterEnvelope(start)),right:fixed(start+0x6d4,filterEnvelope(start+16)),
  }))};
  const mode=view.getUint8(0x8f8), superMode=view.getUint8(0x8c1);
  if (mode===3) {
    const stack=unisonNotes(version,view.getUint8(0x4b61),w(0x4ce));
    snapshots['voice.unison']={voices:blocks.map((voice,index)=>({
      left:index===0 && stack ? {raw:w(0x4ce),predicted:null,reference:true} : fixed(voice+0x4ce,stack?.[index]?.left),
      right:fixed(voice+0x4de,stack?.[index]?.right),
    }))};
  }
  const glide=version<6 && mode>1 ? 0 : w(0x91a);
  snapshots['voice.glide']=shared(0x532,mode<=4 && glide>=0 ? glide : undefined);
  snapshots['dds1.super']=shared(0x4e6,[0,8192,32767][superMode]);

  function spread() {
    if (superMode===0) return 0;
    const raw=w(0x92c);
    const input=version===2 && raw===0 ? 2*(w(0xea)-16384) : raw;
    if (superMode>2 || input<0 || input>32767) return;
    const depth=squaredDepth(input>>5)>>1;
    if (version<4) return depth>>8;
    if (!depth || version>=7) return depth;
    const amount=w(0x906), coarse=(amount*131>>15)<<8;
    const sources=[0x54a,0x6ca].filter((_,index)=>view.getUint8(0x8d8+index)===1);
    if (sources.length && amount>0 && amount!==coarse) {
      const matches=(value:number)=>sources.every(offset=>blocks.every(voice=>
        w(voice+offset)===value && w(voice+offset+16)===value));
      if (matches(amount)) return depth;
      if (matches(coarse)) return depth>>8;
      return;
    }
    return w(0xca)===(depth>>8) ? depth>>8 : depth;
  }
  const depth=spread();
  snapshots['dds1.detune']={voices:blocks.map(k=>({left:fixed(k+0x4ca,depth),right:fixed(k+0x4da,depth)}))};
  snapshots['filter.hpf']={
    voices:blocks.map(k=>({left:fixed(k+0x538,high),right:fixed(k+0x53a,high)})),
    keytrack:uniform ? {raw:key,expected} : undefined,
  };

  // The main drift and velocity estimates read LFO rates. Check those rates
  // separately using envelope, phase, cutoff and resonance measurements.
  function sourceIndex(i:number,lane:number,start=w(i),multiplier=rateDrift,t=0) {
    const c=w(i+128*lane);
    if (!c || (multiplier===undefined && w(i+256)) || w(i+1024)===-32768 || w(i+1024)===32767) return;
    if ([1,3,5].some(j=>j!==lane && w(i+128*j))) return;
    const range:Range=[0,127];
    constrain(range,64*c,w(i+1024)-start,(multiplier??0)*w(i+256)+t*w(i+512));
    return unique(range);
  }
  const ratePedal=sourceIndex(0xe0,3);
  const wheelInput=w(0x39a) && isolated(0x11a,5) ? sourceIndex(0x11a,5) : undefined;
  const wheel=wheelInput??(base===null ? undefined : sourceIndex(0xc4,5,base));
  function rate(k:number,b:number):Reading {
    const i=k+b, raw=w(i+1024);
    if (!k && b===0x11a && wheelInput!==undefined) return {raw,predicted:null,reference:true};
    const v=dynamics ? velocity(k) : sourceIndex(k+0x120,1)??(base===null ? undefined : sourceIndex(k+0xc4,1,base));
    if ((w(i+128) && v===undefined) || (w(i+256) && rateDrift===undefined)
        || (w(i+384) && ratePedal===undefined) || (w(i+640) && wheel===undefined))
      return {raw,predicted:null};
    const change=(rateDrift??0)*w(i+256)+64*((v??0)*w(i+128)+(ratePedal??0)*w(i+384)+(wheel??0)*w(i+640));
    return fixed(i+1024,Math.min(32767,Math.max(-32768,w(i)+Math.floor(change/8192))));
  }
  snapshots['lfo1.rate']={voices:blocks.map(k=>({shared:rate(k,0x11a)}))};
  snapshots['lfo2.rate']={voices:blocks.map(k=>({shared:rate(k,0x124)}))};
  snapshots['lfo2.mode']={voices:blocks.map(k=>{
    const earlier=w(k+0x122);
    const expected=trigger===0 ? 32767 : trigger===1 && earlier>=0 ? earlier : undefined;
    return {shared:{...fixed(k+0x522,expected),earlier}};
  })};

  const r=view.getUint8(0x8cd), tune=view.getUint16(0x914,true);
  const tracking=view.getUint8(0x8e2);
  const notes=blocks.map(voice=>envelopeNote(view,voice,version));
  function startingMix(voice:number) {
    const setting=view.getUint8(0x8c7), knob=w(voice+0x910);
    if (setting>2 || r>5) return;
    if (setting!==1 || !r) return knob<0 ? undefined : knob;
    if (mode>4 || (newer && mode!==0) || view.getUint8(0x8e3)>4 || w(0x4b94)<0) return;
    const mono=mode===1 || mode===2;
    if (mono ? !tracking : !w(voice+0x4ce)) return;
    const note=mono ? notes[voice/3200] : pitchNote(view,voice,version);
    if (note!==undefined) return 16384+(newer ? 1366*note : Math.floor(4096*note/3))-2*w(0x4b94);
  }
  const drive=view.getUint8(0x8db);
  const bias=version<4 && !dynamics ? legacyOffset(w(0x4ce)) : undefined;
  const level=amplifierLevel(version,mode,drive,hpf,w(0x912),bias===legacyOffset(w(0x4de)) ? bias : undefined);
  snapshots['amp.level']={voices:blocks.map(voice=>({
    left:fixed(voice+0x4c6,level),right:fixed(voice+0x4d6,level),
  }))};
  snapshots['filter.drive']={voices:blocks.map(voice=>{
    const gains=oscillatorGains(version,drive,w(0x4e0),newer ? undefined : startingMix(voice));
    return {dds1:fixed(voice+0x4e2,gains?.dds1),dds2:fixed(voice+0x4e4,gains?.dds2)};
  })};
  function balance(k:number) {
    const i=k+0x13e, start=startingMix(k);
    if (start===undefined || w(i+256)) return;
    // The mixer supplied a pedal estimate for the cutoff. For this check
    // infer it afresh from the cutoff, never from the mixer's own result.
    const foot=w(i+384) && base!==null ? sourceIndex(k+0xc4,3,base) : undefined;
    const v=velocities[k/3200]![0];
    if ((w(i+128) && v===undefined) || (w(i+384) && foot===undefined)) return;
    const t=w(i+512) ? pressure(k+0xf8)??pressure(k+0x13c)??pressure(k+0x120)??0 : 0;
    const change=64*(w(i+128)*(v??0)+w(i+384)*(foot??0))+t*w(i+512);
    return Math.min(32767,Math.max(0,start+Math.floor(change/8192)));
  }
  if (newer) snapshots['mix.balance']={voices:blocks.map(k=>({shared:fixed(k+0x53e,balance(k))}))};

  const firstRange=view.getUint8(0x8cc);
  function firstOscillator():Stereo[] {
    const populated=blocks.filter(voice=>w(voice+0x4ce) && w(voice+0x4de));
    const raw=()=>blocks.map(voice=>({left:fixed(voice+0x4c0,undefined),right:fixed(voice+0x4d0,undefined)}));
    const anchor=populated[0];
    if (anchor===undefined || firstRange>5) return raw();
    const quiet=blocks.every(voice=>!w(voice+0x106) && !w(voice+0x506));
    const routed=Boolean(w(0x3c0) || w(0x440));
    if (version<4 && routed && !quiet) return raw();
    for (const voice of blocks) for (const side of [0,16]) {
      const start=voice+side+0xc0;
      if ([1,3,4,5].some(lane=>w(start+128*lane)) || w(start+768)!==w(0x3c0) || w(start+896)!==w(0x440)) return raw();
    }
    const source=unique(amountDrift);
    if ((quiet && source) || (source===undefined && populated.some(voice=>w(voice+0x1c0)))) return raw();
    const first=version>=4 || routed ? anchor : undefined;
    const change=(voice:number)=>Math.floor((source??0)*w(voice+0x1c0)/8192);
    const origin=first===undefined ? firstRange*2048 : w(first+0x4c0)-change(first);
    if (first!==undefined && Math.abs(w(first+0x4c0))>=32767) return raw();
    const strongest=populated.reduce((best,voice)=>Math.abs(w(voice+0x1d0))>Math.abs(w(best+0x1d0)) ? voice : best);
    const second=!quiet && w(strongest+0x1d0) ? strongest : undefined;
    const limits:Range=second===undefined ? [0,0] : [-32768,32767];
    if (second!==undefined) {
      if (Math.abs(w(second+0x4d0))>=32767) return raw();
      constrain(limits,w(second+0x1d0),w(second+0x4d0)-origin);
    }
    return blocks.map(voice=>{
      const present=populated.includes(voice);
      const reference=(offset:number)=>({raw:w(voice+offset),predicted:null,reference:true});
      const left=voice===first ? reference(0x4c0) : fixed(voice+0x4c0,present ? origin+change(voice) : undefined);
      const right=voice===second ? reference(0x4d0) : reading(voice+0xd0,present ? origin : undefined,limits,undefined,0);
      return {left,right};
    });
  }
  snapshots['dds1.range']={voices:firstOscillator()};
  const centered=(tune-16384)<<16>>16;
  const pitchInterval=2048*(r-firstRange)+(newer ? 6780 : 6827)+Math.floor(tuneDelta(centered,view));
  const stereoDriftOff=version<6 && drift===0 && unique(amountDrift)===0 && blocks.every(start=>
    !w(start+0x106) && !w(start+0x506) && w(start+0x4c0)===w(start+0x4d0));
  function matchedLegacyPitch(second:number,side:number) {
    if (version>=6 || !r || r>5 || firstRange>5 || tune>32767) return;
    const first=second-2;
    if (!w(first+768) || !isolated(first,6,7)) return;
    if ([1,3,4,5,6,7].some(lane=>w(first+128*lane)!==w(second+128*lane))) return;
    if (w(first+256)!==w(second+256) && (side ? !stereoDriftOff : drift!==0)) return;
    const predicted=w(first+1024)+pitchInterval;
    if (predicted>=-32768 && predicted<=32767) return predicted;
  }
  function filterBoundedPitch(second:number,held:number) {
    if (!stereoDriftOff || base===null || !r || r>5 || firstRange>5 || tune>32767) return;
    if (w(second-2+768) || w(second-2+896) || w(0x438)) return;
    const gain=w(second+768);
    if (gain<=0 || gain!==w(second+896) || [1,3,4,5].some(lane=>w(second+128*lane))) return;
    let shift:number|undefined;
    for (const voice of blocks) {
      if (voice===held) continue;
      for (const offset of [0xc4,0xd4]) {
        const source=voice+offset, depth=w(source+768);
        if (depth<gain || depth!==w(source+896) || !isolated(source,6,7)) return;
        const delta=w(source+1024)-base;
        if ((delta!==-1 && delta!==0) || (shift!==undefined && shift!==delta)) return;
        shift=delta;
      }
    }
    if (shift!==undefined) return 2048*firstRange+pitchInterval+shift;
  }
  function dds2(k:number,side:number) {
    if (version<6) return w(k+side+0xc2);
    if (r===0) return Math.floor(11469*tune/16384);
    const first=pitch(k);
    if (first===undefined || r>5 || firstRange>5) return;
    return first+pitchInterval;
  }
  function controllers(i:number,v:number|undefined,t:number,bend:number,pedalLevel=pedal===undefined ? undefined : 64*pedal) {
    const vel=w(i+128), ped=w(i+384);
    if ((vel && v===undefined) || (ped && pedalLevel===undefined)) return;
    return 64*vel*(v??0)+ped*(pedalLevel??0)+t*w(i+512)+bend*w(i+768);
  }
  function reading(i:number,start:number|null|undefined, range:Range,v:number|undefined,t:number,bend=0,pedalLevel?:number):Reading {
    const raw=w(i+1024), d=w(i+256), known=controllers(i,v,t,bend,pedalLevel);
    const [lo,hi]=range;
    if (start==null || known===undefined
        || (d && (lo>hi || (lo===-32768 && hi===32767) || (lo!==hi && Math.abs(d)>8192)))) return {raw,predicted:null};
    const predict=(m:number)=>Math.min(32767,Math.max(-32768,start+Math.floor((m*d+known)/8192)));
    return {raw,predicted:d<0 ? [predict(hi),predict(lo)] : [predict(lo),predict(hi)]};
  }
  // In Track the saved high-pass cutoff can also reveal a small bend residual.
  const bend:Range=[-8192,8192];
  if (hpf===256 && version<8 && base!==null && w(0x438)) {
    for (const k of blocks) constrain(bend,w(k+0x438),w(k+0x538)-16384-Math.floor(base/2));
  }
  const aftertouch=blocks.map(k=>w(k+0x2c4)
    ? (!tracking ? pressure(k+0x10c) : undefined)??pressure(k+0xea)??pressure(k+0x13c) : 0);
  const velocityReferences=blocks.map((k,index)=>{
    const i=k+0xc4;
    if (base===null || dynamics!==0 || !pairedVelocity(k) || velocities[index]![0]!==undefined
        || !w(i+128) || !isolated(i,1,4,6,7) || w(k+0x438)) return;
    const t=aftertouch[index];
    if (t!==undefined) return sourceIndex(i,1,base,drift,t);
  });
  // Only the other five records may narrow a voice's right drift. Blank notes
  // can retain unrelated cutoffs, so they cannot constrain the other voices.
  const references=blocks.map((k,index)=>{
    const fit:Range=[...right];
    if (!w(k+0x4ce) || bend[0]>0 || bend[1]<0) return fit;
    for (const b of [0xd2,0xd4]) {
      const i=k+b, start=b===0xd2 ? dds2(k,16) : base;
      const v=velocities[index]![1]??(b===0xd4 ? velocityReferences[index] : undefined);
      const known=controllers(i,v,aftertouch[index]??0,0);
      if (start!=null && known!==undefined && w(i+256) && Math.abs(w(i+1024))<32767)
        constrain(fit,w(i+256),w(i+1024)-start,known);
    }
    return fit;
  });
  const rights=blocks.map((_,index)=>{
    const fit:Range=[...right];
    references.forEach(([lo,hi],j)=>{
      if (index===j || lo>hi) return;
      fit[0]=Math.max(fit[0],lo);
      fit[1]=Math.min(fit[1],hi);
    });
    return fit[0]<=fit[1] ? fit : right;
  });
  function stereo(b:number):Stereo[] {
    return blocks.map((k,index)=>{
      const t=aftertouch[index]??0;
      function side(s:number, range:Range) {
        const i=k+s+b;
        const paired=b===0xc2 ? matchedLegacyPitch(i,s)??filterBoundedPitch(i,k) : undefined;
        if (paired!==undefined) return fixed(i+1024,paired);
        const start=b===0xc2 ? dds2(k,s) : base;
        const ref=b===0xc4 ? velocityReferences[index] : undefined;
        if (s===0 && b===0xc4 && (ref!==undefined || (!k && pedalReference!==undefined)))
          return {raw:w(i+1024),predicted:null,reference:true};
        const v=velocities[index]![s/16]??ref;
        if (!w(i+768) || (bend[0]<=0 && bend[1]>=0)) return reading(i,start,range,v,t);
        const a=reading(i,start,range,v,t,bend[0]), z=reading(i,start,range,v,t,bend[1]);
        if (bend[0]>bend[1] || a.predicted?.[0]!==z.predicted?.[0] || a.predicted?.[1]!==z.predicted?.[1]) a.predicted=null;
        return a;
      }
      return {left:side(0,left),right:side(16,rights[index]!)};
    });
  }
  snapshots['dds2.tune']={voices:stereo(0xc2)};
  const blank=blocks.flatMap((k,i)=>!w(k+0x4ce) && !w(k+0x4de) ? [i+1] : []);
  snapshots['filter.cutoff']={base,voices:stereo(0xc4)};
  if (blank.length) snapshots['filter.cutoff'].blankNotes=blank;

  // Use independent pedal destinations first. With no other source, reserve
  // one modulation reading for all the other voices and destinations.
  // Resonance is itself under test, so its drift estimate cannot supply the pedal.
  const amountFoot=(b:number,start=w(b))=>sourceIndex(b,3,start,unique(amountDrift));
  const externalFoot=amountFoot(0x11a)??(base===null ? undefined : amountFoot(0xc4,base))
    ??amountFoot(0x134)??amountFoot(0x120);
  const footSource=externalFoot===undefined
    ? Object.values(modulationWords).find(b=>w(b+384) && isolated(b,3) && amountFoot(b)!==undefined)
    : undefined;
  const footLevel=footSource===undefined ? externalFoot : amountFoot(footSource);
  const pitchInput=w(0x90a);
  const pitchDepth=pitchInput<0 ? undefined : (cubicDepth(pitchInput)*37356)>>16;
  for (const [id,b] of Object.entries(modulationWords)) {
    snapshots[id]={voices:blocks.map(k=>{
      const i=k+b;
      if (i===footSource) return {shared:{raw:w(i+1024),predicted:null,reference:true}};
      if (w(i+384) && footLevel===undefined) return {shared:fixed(i+1024,undefined)};
      const t=w(i+512) ? pressure(k+0xea)??0 : 0;
      const start=b===0xe8 ? pitchDepth : w(i);
      return {shared:reading(i,start,amountDrift,velocity(k),t,0,64*(footLevel??0))};
    })};
  }

  snapshots['dds.cross']={voices:blocks.map(voice=>{
    const address=voice+0x134, earlier=w(address);
    const routed=[1,3,4,5,6,7].some(lane=>w(address+128*lane));
    const result=routed ? fixed(address+1024,undefined) : reading(address,earlier,amountDrift,undefined,0);
    return {shared:{...result,earlier}};
  })};
  const pressures=blocks.map(k=>pressure(k+0xea)??(newer && base!==null ? pressure(k+0xc4,base) : undefined)??0);
  function envelopeBase(k:number,b:number) {
    const input=times.get(b);
    if (input===undefined) return w(k+b);
    const note=newer && b===0xf0 ? 0 : notes[k/3200];
    if (note!==undefined && tracking<=2) return trackedTime(w(k+input),tracking,note,newer);
  }
  // One record can supply a missing controller for the other five. Do not
  // score the reference itself. Unison shares velocity, pedal is global.
  function reference(lane:1|3) {
    for (const b of Object.values(envelopeWords)) {
      const start=envelopeBase(0,b);
      if (start===undefined || !w(b+128*lane) || !isolated(b,lane) || (w(b+256) && drift===undefined)) continue;
      const range:Range=[0,lane===1 ? 127 : 8191];
      constrainSource(range,b,lane,lane===1 ? 64 : 1,start);
      if (range[0]===range[1]) return {b,level:range[0]};
    }
  }
  const unison=view.getUint8(0x8f8)===3 && !dynamics && velocities.every(v=>v[0]===undefined) ? reference(1) : undefined;
  const foot=pedal===undefined ? reference(3) : undefined;
  for (const [id,b] of Object.entries(envelopeWords)) {
    snapshots[id]={voices:blocks.map((k,index)=>{
      if (k===0 && (b===unison?.b || b===foot?.b))
        return {shared:{raw:w(b+1024),predicted:null,reference:true}};
      const v=velocities[index]![0]??unison?.level;
      return {shared:reading(k+b,envelopeBase(k,b),left,v,pressures[index]!,0,foot?.level)};
    })};
  }
  function delayEffect(start:number):Effect {
    const earlier=w(start), raw=w(start+256);
    const unchecked={earlier,raw,predicted:null};
    if (earlier<0 || [3,5,6,7].some(lane=>w(start+32*lane))) return unchecked;
    const speed=w(start+32), depth=w(start+64), touch=w(start+128);
    const multiplier=unique(amountDrift);
    const index=speed ? (dynamics ? gainVelocity(0) : velocities[0]![0]) : 0;
    if (index===undefined || (depth && multiplier===undefined)) return unchecked;
    const bounds:Range=[0,8192];
    if (touch) {
      for (const offset of [0xea,0xf8,0x108,0x10c,0x112,0x11a,0x120,0x134,0xf4,0x13c]) {
        const coefficient=w(offset+512), driftDepth=w(offset+256);
        if (!coefficient || !isolated(offset,4) || (driftDepth && multiplier===undefined)) continue;
        constrain(bounds,coefficient,w(offset+1024)-w(offset),(multiplier??0)*driftDepth);
      }
    }
    const fixedChange=64*index*speed+(multiplier??0)*depth;
    const project=(source:number)=>earlier+Math.floor((fixedChange+source*touch)/8192);
    const predicted=project(bounds[0]);
    if (bounds[0]>bounds[1] || predicted!==project(bounds[1]) || predicted<0 || predicted>32767) return unchecked;
    return {earlier,raw,predicted};
  }
  const effects:Record<string,Effect>={
    'delay.level':delayEffect(0x4b80), 'delay.time':delayEffect(0x4b82), 'delay.feedback':delayEffect(0x4b84),
  };
  return {snapshots,effects};
}

export function effectCheck({raw,predicted}:Effect) {
  if (predicted===null) return 'Unchecked';
  return raw===predicted ? 'Exact' : `Expected ${predicted}`;
}

export function voiceText(voice:Stereo|Shared|Oscillators) {
  if (voice.dds1) return `${voice.dds1.raw} / ${voice.dds2.raw}`;
  if (voice.left) return `${voice.left.raw} / ${voice.right.raw}`;
  const {earlier,raw}=voice.shared;
  return earlier===undefined ? String(raw) : `${earlier} → ${raw}`;
}

export function snapshotSummary({voices,keytrack,blankNotes}:Snapshot) {
  let exact=0, within=0, unchecked=0, references=0;
  const differences:string[]=[];
  voices.forEach((voice,i)=>{
    for (const side of ['left','right','shared','dds1','dds2'] as const) {
      const reading=voice[side];
      if (!reading) continue;
      const {raw,predicted}=reading;
      if (reading.reference) { references++; continue; }
      if (!predicted) { unchecked++; continue; }
      const [lo,hi]=predicted;
      if (raw<lo || raw>hi) {
        const label=side==='dds1' ? ' DDS 1' : side==='dds2' ? ' DDS 2' : side==='shared' ? '' : ' '+side;
        differences.push(`Voice ${i+1}${label} expected ${lo===hi ? lo : lo+' to '+hi}.`);
      } else if (lo===hi) exact++;
      else within++;
    }
  });
  const checks=[exact && exact+' exact',within && within+' in range',references && references+' used as input',unchecked && unchecked+' unchecked'].filter(Boolean);
  for (const n of blankNotes??[]) differences.push(`Voice ${n} has two blank note words.`);
  if (keytrack && keytrack.expected!==null && keytrack.raw!==keytrack.expected)
    differences.push(`Keytrack coefficient ${keytrack.raw} differs from the usual ${keytrack.expected}.`);
  return [checks.length ? checks.join(' · ')+'.' : '',...differences].join(' ').trim();
}
