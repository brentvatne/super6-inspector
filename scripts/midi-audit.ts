import type {Patch,Value} from '../src/patch.ts';

// UDO Super 6 manual, pp. 121–126 and 129–132. Pair ranges only where both tables list the parameter.
const continuous:Record<string,number> = {
  'arp.tempo':3, 'voice.glide':5, 'amp.level':7, 'delay.time':12, 'delay.feedback':13,
  'lfo1.rate':17, 'lfo1.delay':18, 'lfo1.phase':19, 'dds.lfo':21, 'dds.env':22, 'dds1.detune':25,
  'dds.pwm':26, 'dds.cross':28, 'dds2.tune':35, 'mix.balance':37, 'mix.split':37,
  'filter.env':45, 'filter.lfo':46, 'filter.dds2':47,
  'env1.hold':52, 'env1.attack':53, 'env1.decay':54, 'env1.sustain':55, 'env1.release':56,
  'env2.decay':57, 'env2.sustain':58, 'lfo2.rate':62, 'lfo2.delay':63,
  'lfo2.pitch':70, 'filter.resonance':71, 'env2.release':72, 'env2.attack':73, 'filter.cutoff':74,
  'lfo2.vcf':75, 'voice.bend':76, 'voice.filterBend':77, 'delay.level':91, 'amp.lfo':92,
  'voice.drift':94, 'filter.hpfCutoff':95,
};
const half={Off:0,Half:43,On:85};
const on={Off:0,On:64};
const pitches={'32′':21,'16′':43,'8′':64,'4′':85,'2′':107};
const shapes={Sine:0,Saw:21,Square:43,Triangle:64,Noise:85};
const targets={'DDS 1':0,Both:43,'DDS 2':85};
const switches:Record<string,[number,Record<string,number>]> = {
  'lfo1.wave':[16,{Triangle:0,Square:21,Random:43,Saw:64,HF:85,'HF TRK':107}],
  'lfo1.mode':[20,{Once:43}], 'dds.target':[23,targets], 'dds1.super':[24,half],
  'dds.pwmSource':[27,{'LFO 1':0,Both:43,'ENV 1':85}], 'dds1.wave':[29,shapes], 'dds1.range':[30,{'64′':0,...pitches}],
  'dds2.wave':[31,{...shapes,Pulse:107}], 'dds2.range':[34,{LFO:0,...pitches}],
  'dds2.mode':[36,{Normal:0,'X-Fade':43,'Sub osc':43,Sync:85,'Audio in':85}],
  'filter.hpf':[40,{Off:0,Fix:43,Track:85}], 'filter.drive':[41,{Off:0,'1':43,'2':85}],
  'filter.keytrack':[43,half], 'filter.source':[44,{'ENV 1':0,'1 + 2':43,'ENV 2':85}],
  'amp.dynamics':[48,half], 'amp.source':[49,{'ENV 2':0,Gate:43,'Gate + release':85}],
  'env1.mode':[50,{Normal:0,Inverted:43,Loop:85}], 'env1.keytrack':[51,half],
  'lfo2.mode':[60,{'Always on':85}], 'lfo2.dds':[61,targets], 'voice.bendTarget':[61,targets],
  'voice.octave':[67,{'−2':0,'−1':26,'0':51,'+1':77,'+2':102}],
  'voice.mode':[78,{'Poly 2':0,'Poly 1':26,Unison:51,Legato:77,Solo:102}],
  'voice.unison':[79,{'3 voices':0,'6 voices':26,Octave:51,'Octave + fifth':77,'Major chord':102}],
  'voice.binaural':[80,on], 'arp.sync':[81,on],
  'arp.range':[82,{'1 octave':0,'2 octaves':32,'3 octaves':64,'4 octaves':96}], 'arp.swing':[83,{}],
  'arp.mode':[85,{Up:0,Down:26,'Up + down':51,Random:77,Sequence:102}],
  'arp.on':[86,on], 'arp.hold':[87,{}], 'chorus.mode':[93,{Off:0,I:32,II:64,'I + II':96}],
};

function inspect(v:Value) {
  const {id,kind}=v.definition;
  const cc=continuous[id];
  const discrete=switches[id];
  const field={id,kind,raw:v.raw,mirror:v.mirror,reading:v.text,confidence:v.confidence};
  if(cc!==undefined) return {...field,cc,nrpn:1024+cc,issue:v.confidence==='unknown'?'unresolved reading':kind==='raw'?'raw only':'uncalibrated scale'};
  if(!discrete) return {...field,issue:'ambiguous parameter'};
  const reference=v.confidence==='inferred'?discrete[1][v.text]:undefined;
  const slot=id==='dds1.wave' && v.text.startsWith('Wave ');
  return {...field,cc:discrete[0],reference,issue:slot?'wave slot and samples unavailable via CC':
    reference===undefined?'unresolved reading':'unverified switch'};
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
