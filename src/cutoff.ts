type Range = [low:number, high:number];
type Reading = {raw:number; predicted:Range|null};
const blocks=Array.from({length:6},(_,i)=>3200*i);
const lfo=[0x11a,0x11c,0x124,0x126];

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

export function cutoffSnapshot(view:DataView, slider:number|null) {
  const w=(offset:number)=>view.getInt16(offset,true);
  const track=[0,3277,9830][view.getUint8(0x8de)];
  const base=track===undefined || slider===null ? null : 4*Math.floor((slider-track)/4);
  const dynamics=view.getUint8(0x8df);

  // Both indicators must identify the same velocity index.
  function velocity(k:number, side:number) {
    if (dynamics!==1 && dynamics!==2) return;
    const amp=Math.round((32768-w(k+side+0x4cc))/(256*(dynamics===1 ? .60 : .85)));
    const env=Math.round((w(k+0x918)-w(k+side+0x6c4))/(dynamics===1 ? 51.2 : 128));
    if (amp===env && amp>=1 && amp<=128) return 128-amp;
  }

  // Use other destinations to estimate the inputs. Never fit them to the cutoff.
  const usable=(i:number, first:number)=>{
    const saved=w(i+0x400);
    if (saved===-32768 || saved===32767) return false;
    for (let lane=first;lane<=7;lane++) if (w(i+lane*128)) return false;
    return true;
  };
  const left:Range=[-32768,32767];
  for (const k of blocks) {
    const v=velocity(k,0);
    for (const b of lfo) {
      const i=k+b, depth=w(i+128);
      if (!usable(i,3) || !w(i+256) || (depth && v===undefined)) continue;
      constrain(left,w(i+256),w(i+0x400)-w(i),64*depth*(v??0));
    }
  }
  const drift=unique(left);
  const right:Range=[-32768,32767];
  if (drift!==undefined) {
    // The oscillator pitches should agree across channels before drift.
    for (const k of blocks) for (const osc of [k,k+2]) {
      const pitch=w(osc+0x4c0)-Math.floor(drift*w(osc+0x1c0)/8192);
      constrain(right,w(osc+0x1d0),w(osc+0x4d0)-pitch);
    }
  }
  function leftVelocity(k:number) {
    if (dynamics!==0) return velocity(k,0);
    if (drift===undefined) return;
    const range:Range=[0,127];
    for (const i of [k+0x124,k+0x126]) {
      if (!usable(i,3)) return;
      constrain(range,64*w(i+128),w(i+0x400)-w(i),drift*w(i+256));
    }
    return unique(range);
  }
  function pedalIndex() {
    if (drift===undefined) return;
    const range:Range=[0,127];
    // VCA LFO 1 depth and mixer balance have independent, observed pedal responses.
    for (const [b,route] of [[0x108,0xc4a],[0x13e,0xb3a]] as const) {
      if (!w(route)) continue;
      for (const k of blocks) {
        const i=k+b, v=velocity(k,0), depth=w(i+128);
        if (!usable(i,4) || w(i+384)!==w(route) || (depth && v===undefined)) return;
        const start=b===0x13e ? w(k+0x910) : w(i);
        constrain(range,64*w(route),w(i+0x400)-start,drift*w(i+256)+64*depth*(v??0));
      }
    }
    return unique(range);
  }
  const pedal=pedalIndex();
  function reading(i:number, [lo,hi]:Range, v:number|undefined):Reading {
    const raw=w(i+0x4c4), d=w(i+0x1c4), vel=w(i+0x144), ped=w(i+0x244);
    // A completely unconstrained drift or a range with skipped output values is inconclusive.
    if (base===null || drift===undefined || lo>hi || (vel && v===undefined) || (ped && pedal===undefined)
        || (d && lo===-32768 && hi===32767) || (lo!==hi && Math.abs(d)>8192)) return {raw,predicted:null};
    const controllers=64*(vel*(v??0)+ped*(pedal??0));
    const predict=(m:number)=>base+Math.floor((m*d+controllers)/8192);
    return {raw,predicted:d<0 ? [predict(hi),predict(lo)] : [predict(lo),predict(hi)]};
  }
  return {base,voices:blocks.map(k=>({
    left:reading(k,left,leftVelocity(k)),
    right:reading(k+16,right,velocity(k,16)),
  }))};
}

export function cutoffSummary({voices}:ReturnType<typeof cutoffSnapshot>) {
  let exact=0, within=0, unchecked=0;
  const differences:string[]=[];
  voices.forEach((voice,i)=>{
    for (const side of ['left','right'] as const) {
      const {raw,predicted}=voice[side];
      if (!predicted) { unchecked++; continue; }
      const [lo,hi]=predicted;
      if (raw<lo || raw>hi) {
        differences.push(`Voice ${i+1} ${side} expected ${lo===hi ? lo : lo+' to '+hi}.`);
      } else if (lo===hi) exact++;
      else within++;
    }
  });
  const checks=[exact && exact+' exact',within && within+' in range',unchecked && unchecked+' unchecked'].filter(Boolean);
  return [checks.length ? checks.join(' · ')+'.' : '',...differences].join(' ').trim();
}
