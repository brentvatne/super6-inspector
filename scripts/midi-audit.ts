import type {Patch,Value} from '../src/patch.ts';

// UDO Super 6 manual, pp. 121–126 and 129–132. Pair ranges only where both tables list the parameter.
const continuous:Record<string,number> = {
  'arp.tempo':3, 'voice.glide':5, 'amp.level':7, 'delay.time':12, 'delay.feedback':13,
  'lfo1.rate':17, 'lfo1.delay':18, 'lfo1.phase':19, 'dds.env':22, 'dds1.detune':25,
  'dds.pwm':26, 'dds.cross':28, 'dds2.tune':35, 'mix.balance':37,
  'filter.env':45, 'filter.lfo':46, 'filter.dds2':47,
  'env1.attack':53, 'env1.decay':54, 'env1.sustain':55, 'env1.release':56,
  'env2.decay':57, 'env2.sustain':58, 'lfo2.rate':62, 'filter.resonance':71,
  'env2.release':72, 'env2.attack':73, 'filter.cutoff':74, 'voice.bend':76,
  'delay.level':91, 'amp.lfo':92,
};
const half={Off:0,Half:43,On:85};
const on={Off:0,On:64};
const pitches={'32′':21,'16′':43,'8′':64,'4′':85,'2′':107};
const shapes={Sine:0,Saw:21,Square:43,Triangle:64,Noise:85};
const switches:Record<string,[number,Record<string,number>]> = {
  'lfo1.wave':[16,{Triangle:0,Square:21,Random:43,Saw:64,HF:85,'HF TRK':107}],
  'dds1.super':[24,half], 'dds1.wave':[29,shapes], 'dds1.range':[30,{'64′':0,...pitches}],
  'dds2.wave':[31,{...shapes,Pulse:107}], 'dds2.range':[34,{LFO:0,...pitches}],
  'filter.hpf':[40,{Off:0,Fix:43,Trk:85}], 'filter.drive':[41,{Off:0,'1':43,'2':85}],
  'filter.keytrack':[43,half], 'amp.dynamics':[48,half],
  'env1.mode':[50,{Normal:0,Inverted:43,Loop:85}],
  'voice.mode':[78,{'Poly 2':0,'Poly 1':26,Unison:51,Legato:77,Solo:102}],
  'voice.binaural':[80,on], 'arp.on':[86,on], 'chorus.mode':[93,{Off:0,I:32,II:64,'I + II':96}],
};

function inspect(v:Value) {
  const {id,kind}=v.definition;
  const cc=continuous[id];
  const discrete=switches[id];
  const field={id,raw:v.raw,mirror:v.mirror,reading:v.text,confidence:v.confidence};
  if(cc!==undefined) return {...field,cc,nrpn:1024+cc,issue:v.confidence==='unknown'?'unresolved reading':kind==='raw'?'raw only':'uncalibrated scale'};
  if(!discrete) return {...field,issue:'ambiguous parameter'};
  const reference=discrete[1][v.text];
  return {...field,cc:discrete[0],reference,issue:v.confidence==='unknown'?'unresolved reading':
    reference===undefined?'wave slot and samples unavailable via CC':'unverified switch'};
}

export function midiAudit(patches:Patch[]) {
  const results=patches.map(p=>({
    file:p.filename,revision:p.version,savedAmounts:p.amounts.length,fields:p.values.map(inspect),
  }));
  const fieldsByIssue:Record<string,number>={};
  for(const {fields} of results) for(const {issue} of fields) {
    fieldsByIssue[issue]=(fieldsByIssue[issue]??0)+1;
  }
  return {
    scope:'Offline comparison with the UDO MIDI tables. No hardware verification or MIDI output. Reference values assume the inferred switch label is correct.',
    files:results.length,
    filesWithSavedAmounts:results.filter(r=>r.savedAmounts).length,
    fieldsByIssue,
    results,
  };
}
