type Labels = Record<number, string> | ((code: number, view: DataView) => string | undefined);
export type Definition = {
  id: string; name: string; group: string; offset: number; max?: number; mirror?: number;
  kind: 'level' | 'enum' | 'raw' | 'candidate'; labels?: Labels;
  pair?: readonly (number | number[])[]; byte?: boolean; signed?: boolean;
  position?: (raw: number, view: DataView) => number | undefined;
  since?: number;
  legacy?: {offset: number; note: string; when?: (view: DataView) => boolean; position?: Definition['position']};
  check?: (raw: number, stored: number, view: DataView) => string | undefined;
  copy?: number;
  context?: (raw: number, view: DataView) => string | undefined;
  note: string;
};
const evidence = 'Inferred by matching Sporty Bass, Starburst Keys and Crickets to the community decoder screenshots. Not hardware verified.';
const level = (id: string, name: string, group: string, offset: number, note = evidence, max = 32767): Definition => ({id, name, group, offset, max, kind: 'level', note});
const choice = (id: string, name: string, group: string, offset: number, labels: Labels, note = evidence): Definition => ({id, name, group, offset, labels, kind: 'enum', note});
// Each flag occupies a full byte. List the little-endian words in panel order.
const both = [0x0001, 0x0101, 0x0100];
const ddsTargets = ['DDS 1', 'Both', 'DDS 2'];
const performance = [0x0100, 0x0000, 0x0001];
const offOn = ['Off', 'On'];
const ccOrder = 'Inferred from the Desktop panel and MIDI control order in the UDO manual. MIDI values and file codes use different scales.';
const ranges = {1: '32′', 2: '16′', 3: '8′', 4: '4′', 5: '2′'};
const waveSlots = Object.fromEntries(Array.from('12345678ABCDEFGH', (key, i) => [i + 1, 'Wave ' + key]));
// UDO pp. 55–56 and 66–67. The two selectors share 12 divisions in reverse order.
type Division = readonly [label: string, beats: number];
const common: Division[] = [
  ['1/16 triplet',1/6], ['Dotted 1/32',3/16], ['1/16',1/4], ['1/8 triplet',1/3],
  ['Dotted 1/16',3/8], ['1/8',1/2], ['1/4 triplet',2/3], ['Dotted 1/8',3/4],
  ['1/4',1], ['1/2 triplet',4/3], ['Dotted 1/4',3/2], ['1/2',2],
];
const delayDivisions: Division[] = [['1/32 triplet',1/12], ['Dotted 1/64',3/32], ['1/32',1/8], ...common, ['Whole triplet',8/3]];
const lfoDivisions: Division[] = [['8 whole notes',32], ['4 whole notes',16], ['2 whole notes',8], ['Whole',4], ...common.slice().reverse()];
// Compare the selected division to the base word, before per-voice drift or modulation.
function checkClock(raw: number, stored: number, view: DataView, clock: 'lfo' | 'delay') {
  const tempo = view.getUint16(0x4b96,true);
  const divisions = clock === 'lfo' ? lfoDivisions : delayDivisions;
  if (view.getUint8(0x8e8)!==1 || !tempo || tempo>19199) return;
  if (clock === 'lfo' && (view.getUint8(0x8f5)>=4 || view.getUint8(0x8c4)===1)) return;
  const offset = view.getUint32(36,true)<4 ? 539 : 0;
  const ticks = (beats: number) => clock === 'lfo'
    ? Math.round(2048*Math.log2(tempo/beats)-13610.7) - offset
    : Math.round(92160000*beats/tempo);
  const expected = ticks(divisions[raw>>11]![1]);
  if (expected<0 || expected>32767 || Math.abs(stored-expected)<=1) return;
  const match = divisions.find(([,beats])=>Math.abs(ticks(beats)-stored)<=1);
  return match ? 'Stored ≈ '+match[0] : 'Stored raw '+stored;
}
const cubicDepth = (raw: number) => Math.min(32767, Math.round(32768 * Math.max(0, ((raw >> 3) - 81) / 3933) ** 3));
function checkPitch(targetOffset: number, secondOffset: number, label: string): Definition['check'] {
  return (raw,first,view)=>{
    const target = view.getUint16(targetOffset,true);
    if (!performance.includes(target)) return;
    const second = view.getUint16(secondOffset,true);
    const depth = cubicDepth(raw) >> 4;
    if (first !== (target===1 ? 0 : depth) || second !== (target===256 ? 0 : depth)) {
      return `${label} coefficients ${first} / ${second}`;
    }
  };
}
const fullRange = (raw: number) => raw / 32767;
// The four exceptions to the squared response preserve this coefficient-to-input relation.
function filterInput(coefficient: number) {
  if (coefficient > 0 && coefficient <= 9386) return Math.floor(Math.sqrt(114370 * coefficient));
}
// The squared table has 1,024 entries, with a dead band at either end.
const squaredDepth = (index: number) => Math.min(32767, Math.round(32768 * (Math.max(0, index - 20) / 983) ** 2));
function squaredPosition(raw: number) {
  const index = Math.round(983 * Math.sqrt(raw / 32768)) + 20;
  if (raw > 0 && raw < 32767 && squaredDepth(index) === raw) return (index * 32 + 15.5) / 32767;
}
// Pulse width loses one bit. Only use its midpoint when both Super spread words corroborate it.
function detunePosition(raw: number, view: DataView) {
  if (raw || view.getUint32(36,true)>=4 || ![1,2].includes(view.getUint8(0x8c1))) return;
  const input = (view.getUint16(0xea,true) - 16384) * 2;
  if (input<=0 || input>=32767) return;
  const spread = squaredDepth(input>>5) >> 9;
  if (spread && spread===view.getUint16(0xca,true) && spread===view.getUint16(0xda,true)) return fullRange(input + .5);
}
const squaredNote = ' The panel estimates travel by reversing a squared response. The list shows the stored level.';
function dds2Mode(code: number, view: DataView) {
  const range = view.getUint8(0x8cd);
  if (range > 5) return undefined;
  return (range === 0 ? ['Normal', 'Sub osc', 'Audio in'] : ['Normal', 'X-Fade', 'Sync'])[code];
}
export const definitions: Definition[] = [
  choice('dds1.range', 'Range', 'DDS 1', 0x8cc, {0:'64′', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds1.wave', 'Wave selector', 'DDS 1', 0x8c0, {...waveSlots, 17:'Sine', 18:'Saw', 19:'Square', 20:'Triangle', 21:'Noise', 41:'Wave 25', 46:'Wave 30', 47:'Wave 31'}, 'Slots can contain custom data. Each of the three second-bank codes matches one Pack 3 wave byte for byte. Documented noise patches select 21 even when a previous cycle remains in the file.'),
  choice('dds1.super', 'Super mode', 'DDS 1', 0x8c1, {0:'Off', 1:'Half', 2:'On'}, 'All three switch states match the three published readouts. The supplied INIT file stores 0, consistent with the INIT diagram. The codes agree across the six internal blocks of each patch.'),
  {...level('dds1.detune', 'PW / Detune', 'DDS 1', 0x92c, 'Shared DDS 2 pulse width and Super detune. The pulse width base agrees in 159 of 160 files. In one early save both spread words support estimating the missing input from pulse width.'),
    position:detunePosition, mirror:0xea, check:(raw,stored)=>{
      if (stored>=16384 && stored<=32767 && stored!==16384+(raw>>1)) return 'Pulse width base '+stored;
    }},
  choice('dds2.range', 'Range', 'DDS 2', 0x8cd, {0:'LFO', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds2.wave', 'Waveform', 'DDS 2', 0x8c6, {0:'Sine', 1:'Saw', 2:'Square', 3:'Triangle', 4:'Noise', 5:'Pulse'}, ccOrder + ' Saw and Triangle match the reference patches.'),
  choice('dds2.mode', 'Mode', 'DDS 2', 0x8c7, dds2Mode, 'LFO range changes the upper two positions. The sync, sub and LFO flags agree across the six voice records. Audio in has one example.'),
  {id:'dds2.tune', name:'Tune', group:'DDS 2', offset:0x914, kind:'raw', position:fullRange,
    note:'The interval is relative to this file format’s midpoint (16384). It excludes octave, drift and modulation. The knob shows the stored fraction. Newer firmware changes the response near center. LFO range and values above 32767 stay raw.',
    context:(raw,view)=>{
      const range = view.getUint8(0x8cd);
      if (range<1 || range>5 || raw>32767) return;
      const slope = view.getUint32(36,true)>=7 ? 0.0729 : 0.105;
      const cents = Math.round((raw-16384)*slope*1200/2048);
      return '≈'+(cents>0?'+':'')+(cents/100).toFixed(2)+' semitones from center';
    }},
  level('mix.balance', 'DDS 1 / DDS 2', 'Mixer', 0x910, 'In X-Fade, MIX controls the split point instead. The stored balance can vary between voices.'),
  level('mix.split', 'X-Fade split point', 'Mixer', 0x4b94, 'Only applies in X-Fade. With the note index from pitch or envelope tracking, this predicts which oscillator fades in all 48 older records. The exact split key is unverified.'),
  {...choice('dds.target', 'Destination', 'DDS modulator', 0x8d6, ddsTargets, 'The two flags gate the ENV 1 pitch amount for each oscillator in all 960 records.'), pair:both},
  level('dds.lfo', 'LFO 1 → pitch', 'DDS modulator', 0x90a, 'The input predicts the modulation coefficient at 0xE8. Layered Space uses a square LFO to move DDS 1 by an octave. The level shows the input before its cubic response.'),
  level('dds.env', 'ENV 1 → pitch', 'DDS modulator', 0x904),
  {...choice('dds.pwmSource', 'PWM / SWM source', 'DDS modulator', 0x8d8, ['LFO 1', 'Both', 'ENV 1'], 'The two flags gate the PWM amount at 0x56A and 0x6EA in all 960 records.'), pair:both},
  level('dds.pwm', 'PWM amount', 'DDS modulator', 0x906),
  {...level('dds.cross', 'Cross modulation', 'DDS modulator', 0x134, 'The pedal and bend modulation amounts match the corresponding coefficient rows. Hard sync reverses the direction of cross modulation.'),
    context:(_, view) => {
      const mode = dds2Mode(view.getUint8(0x8c7),view);
      if (mode) return mode === 'Sync' ? 'DDS 1 → DDS 2' : 'DDS 2 → DDS 1';
    }},
  level('filter.cutoff', 'Cutoff', 'Filter', 0x916, 'Relative to the INIT maximum, also reported by Sunny Synths. Matches the three readouts within 0.06 on a 0–10 scale.', 22937),
  level('filter.resonance', 'Resonance', 'Filter', 0xe0),
  level('filter.env', 'Envelope amount', 'Filter', 0x918),
  {...level('filter.lfo', 'LFO 1 amount', 'Filter', 0xf8, evidence + squaredNote), position:squaredPosition},
  level('filter.dds2', 'DDS 2 amount', 'Filter', 0x13c, 'Saved DDS 2 filter modulation amounts match the corresponding aftertouch, velocity and ENV 1 coefficient rows.'),
  {...choice('filter.source', 'Envelope source', 'Filter', 0x8dc, ['ENV 1', '1 + 2', 'ENV 2'], 'Two enable flags between drive and keytrack. INIT selects ENV 1. All 11 ENV 2-only saves clear the ENV 1 contribution at 0x4C8.'), pair:both},
  choice('filter.keytrack', 'Keytrack', 'Filter', 0x8de, {0:'Off', 1:'Half', 2:'On'}, 'Three codes correspond to coefficients 0, 14746 and 32767 in both lanes of all 960 records.'),
  {...choice('filter.hpf', 'High-pass mode', 'Filter', 0x8fa, ['Off', 'Fix', 'Track'], 'The cutoff pair at 0x538 is zero exactly when off. In all eight Track saves, the high-pass envelope and keytrack follow the low-pass coefficients.'), pair:[0, 1, 0x100]},
  {...level('filter.hpfCutoff', 'HPF fixed cutoff', 'Filter', 0x930, 'Stored setting for Fix mode only. It predicts the paired high-pass cutoff words in all 22 Fix saves from revision 4 onwards, with ten distinct inputs.'),
    since:4, legacy:{offset:0x538, when:view=>view.getUint16(0x8fa,true)===1 && view.getUint16(0x538,true)>0 && view.getUint16(0x538,true)===view.getUint16(0x53a,true),
      note:'Older Fix patches expose the shared cutoff coefficient when both channels agree. The original control position and frequency are unknown.'}},
  choice('filter.drive', 'Drive', 'Filter', 0x8db, {0:'Off',1:'1',2:'2'}, 'The three published patches read Off, 1 and 1. The three codes have distinct gain ceilings, and code 2 also reduces the amplifier baseline. The saved INIT reads 1 while the diagram shows Off.'),
  level('env1.attack', 'Attack', 'Envelope 1', 0x91c),
  level('env1.decay', 'Decay', 'Envelope 1', 0x91e),
  level('env1.sustain', 'Sustain', 'Envelope 1', 0x112),
  level('env1.release', 'Release', 'Envelope 1', 0x90c),
  level('env1.hold', 'Attack hold', 'Envelope 1', 0x116, 'SHIFT + ENV 1 attack. The long hold in Layered Space and shorter holds in Hammered Strings, Cowbell and both Claps match this word. Its modulation amounts match row 0xC50.'),
  choice('env1.mode', 'Mode', 'Envelope 1', 0x8e1, {0:'Normal', 1:'Inverted', 2:'Loop'}, 'Normal and Loop match the reference patches. Inverted is the remaining switch position.'),
  choice('env1.keytrack', 'Keytrack', 'Envelope 1', 0x8e2, ['Off', 'Half', 'On'], 'Pitch and this switch predict all 300 nonzero tracked release words in the short Poly and Unison saves. The separate SHIFT setting for ENV 2 is unresolved.'),
  {...level('env2.attack', 'Attack', 'Envelope 2', 0x920, 'The panel input at 0x920 and voice base at 0xEE differ in 11 saves. All six voices in each follow the base. The fader shows the panel input. Recall behavior is unknown.'),
    mirror:0xee, check:(raw,stored)=>{
      if (raw===stored) return;
      return stored<=32767 ? `Voice base ${(10*stored/32767).toFixed(1)} (${stored})` : 'Voice raw '+stored;
    }},
  level('env2.decay', 'Decay', 'Envelope 2', 0x922),
  {...level('env2.sustain', 'Sustain', 'Envelope 2', 0xf4, evidence + squaredNote), position:squaredPosition},
  level('env2.release', 'Release', 'Envelope 2', 0x90e),
  choice('lfo1.wave', 'Waveform / HF', 'LFO 1', 0x8f5, {0:'Triangle', 1:'Square', 2:'Random', 3:'Saw', 4:'HF', 5:'HF TRK'}, ccOrder + ' Triangle, square and saw align with the stored cycles. Random and HF can store a sine cycle.'),
  {...level('lfo1.rate', 'Rate', 'LFO 1', 0x924, 'Outside HF modes the top four bits select a clock division when synced. The saved rate at 0x11A can differ from the selection. Random at maximum rate can produce white noise.'),
    mirror:0x11a, check:(raw,stored,view)=>checkClock(raw,stored,view,'lfo'),
    context:(raw, view) => {
      const wave = view.getUint8(0x8f5);
      if (wave === 2 && raw === 32767 && view.getUint8(0x8c4) === 1) return 'White noise';
      if (wave < 4 && view.getUint8(0x8e8) === 1) return lfoDivisions[raw >> 11]?.[0];
    }},
  {id:'lfo1.mode', name:'Mode', group:'LFO 1', kind:'candidate', offset:0x8d2,
    context:(raw,view)=>{
      const wave=view.getUint8(0x8f5);
      if (wave>5) return;
      return (wave>=4 ? ['Norm','DDS 1','DDS 2'] : ['Free','Once','Reset'])[[0,256,1].indexOf(raw)];
    },
    note:'Provisional switch order from INIT and the documented HF routing in Kick, Cowbell, Snare and Open Hat. Clave disagrees. The panel leaves this switch unknown.'},
  {...level('lfo1.phase', 'L/R phase', 'LFO 1', 0x120, 'With binaural off, the hardware fader controls pan spread. The saved phase word does not establish that setting.' + squaredNote), position:squaredPosition,
    context:(_, view) => view.getUint8(0x4b60) === 0 ? 'Pan spread unknown' : undefined},
  {id:'lfo1.delay', name:'Delay', group:'LFO 1', kind:'candidate', offset:0x11c, position:fullRange, note:'This word sits between rate and phase and repeats in all six blocks. It matches three zero readings. A nonzero reference would confirm the position estimate.'},
  {id:'lfo2.rate', name:'Rate', group:'LFO 2', offset:0x124, kind:'raw', position:raw=>raw/20479, note:'Six changed ST49 rates support a 5/8 conversion with maximum 20479. The knob uses that estimate for all files, including earlier saves where the scale is less certain. Frequency is uncalibrated.'},
  {id:'lfo2.delay', name:'Delay', group:'LFO 2', offset:0x126, kind:'candidate', position:fullRange, note:'Follows rate, like LFO 1 delay. In Hammered Strings the velocity amount at 0xC76 matches the coefficient at 0x1A6. A positive delay setting still needs confirmation.'},
  {...choice('lfo2.mode', 'Trigger', 'LFO 2', 0x8f2, (code, view) => {
    if (view.getUint8(0x8f4) !== 1 - code) return undefined;
    return ['Always on', 'Triggered'][code];
  }, 'The outer flags at 0x8F2 and 0x8F4 distinguish always on from triggered. INIT and a captured aftertouch value in Double Arp suggest raw 257 means MW + AT. A known MW-only save is missing, so the AT light stays unknown when triggered.'), pair:[[0,0x100],[1,0x101]]},
  {...choice('lfo2.dds', 'DDS destination', 'LFO 2', 0x8fe, ddsTargets, 'The selected oscillators can retain zero pitch coefficients even with nonzero depth. The LEDs stay unknown when those readings conflict.'), pair:performance},
  {...level('lfo2.pitch', 'DDS depth', 'LFO 2', 0x902, 'Seven percussion patches store a nonzero depth and zero pitch coefficients. Three possible enable flags change together.'),
    mirror:0x5c0, check:checkPitch(0x8fe,0x5c2,'Pitch')},
  {...level('lfo2.vcf', 'VCF depth', 'LFO 2', 0x932, 'The squared response explains 150 of 154 saves from revision 4 onwards. The other four match a second conversion from the filter coefficient. The VCF button state remains unknown.'),
    mirror:0x5c4, check:(raw,stored)=>{
      const expected = 18773 * squaredDepth(raw >> 5) >> 16;
      if (expected !== stored && filterInput(stored) !== raw) return 'Filter coefficient '+stored;
    },
    since:4, legacy:{offset:0x5c4, position:(raw,view)=>{
      if (raw!==view.getUint16(0x5d4,true)) return;
      const input = filterInput(raw);
      return input === undefined ? undefined : fullRange(input);
    }, note:'The raw number is the left filter coefficient. Matching nonzero channels support a depth estimate using a conversion found in later files. The VCF button state remains unknown.'}},
  {id:'lfo2.vca', name:'VCA depth', group:'LFO 2', offset:0x934, since:8, kind:'raw', signed:true,
    context:(_,view)=>{
      const left=view.getInt16(0x5c6,true), right=view.getInt16(0x5d6,true);
      return left===right ? 'VCA coefficient '+left : `VCA coefficients ${left} / ${right}`;
    },
    note:'Signed input in revision 8. Layered Space and Hammered Strings store negative depths with matching channel coefficients. The button state and percentage scale remain unknown. Earlier files lack a confirmed input.'},
  level('amp.lfo', 'LFO 1 amount', 'Amplifier', 0x108, 'The maximum of 12,287 agrees with Sunny Synths. The aftertouch and ENV 1 modulation words match the associated coefficient rows.', 12287),
  level('amp.level', 'Level', 'Amplifier', 0x912, 'Voice mode, drive, HPF tracking and this word predict both gain words in all 155 saves above revision 2. The five revision 2 saves use a different calculation.'),
  choice('amp.source', 'Envelope source', 'Amplifier', 0x8e0, ['ENV 2', 'Gate', 'Gate + release'], 'The byte next to Dynamics follows the three envelope modes in the manual. Only the three code 2 saves extend the fixed release at 0x104. Gate has one example.'),
  choice('amp.dynamics', 'Dynamics', 'Amplifier', 0x8df, {0:'Off',1:'Half',2:'On'}, 'Off, Half and Off match the published patches. Switch order follows the Desktop panel.'),
  {...level('delay.time', 'Time', 'Delay', 0x926, 'With sync on, the selector division and tempo predict the shared time at 0x4B82 in 26 of 27 saves. Glass Arp stores a different time.'),
    mirror:0x4b82, check:(raw,stored,view)=>checkClock(raw,stored,view,'delay'),
    context:(raw, view) => view.getUint8(0x8e8) === 1 ? delayDivisions[raw >> 11]?.[0] : undefined},
  {...level('delay.level', 'Level', 'Delay', 0x928, 'In older files the stored delay level also depends on time and feedback. The two readings disagree after adjustment in SuperBooth Maj3rd Arp.'),
    mirror:0x4b80, check:(raw,stored,view)=>{
      const time = view.getUint16(0x4b82,true), feedback = view.getUint16(0x4b84,true);
      if (time>32767 || feedback>32767 || stored!==view.getUint16(0x4c80,true)) return;
      const gain = Math.min(32767,28672+(time>>1)) - Math.max(0,(feedback>>1)-12288);
      const expected = view.getUint32(36,true)>=7 ? raw : (gain*raw)>>15;
      if (stored!==expected) return `Stored level ${stored} (expected ${expected})`;
    }},
  {...level('delay.feedback', 'Feedback', 'Delay', 0x92a, 'In 46 files the panel reads zero and both shared words agree on a nonzero setting. The knob estimates the shared value in this case. Load-time precedence is unknown.'), mirror:0x4b84, copy:0x4c84},
  choice('chorus.mode', 'Mode', 'Chorus', 0x4b62, {0:'Off', 1:'I', 2:'II', 3:'I + II'}, 'Matches all three detailed references and 55 of 62 unedited cells in the older factory overview. Factory revisions or decoder errors may explain discrepancies.'),
  choice('voice.mode', 'Voice assign', 'Voice', 0x8f8, {0:'Poly 1', 1:'Solo', 2:'Legato', 3:'Unison', 4:'Poly 2'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  choice('voice.binaural', 'Binaural', 'Voice', 0x4b60, {0:'Off', 1:'On'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  choice('voice.unison', 'Unison size', 'Voice', 0x4b61, {1:'6 voices', 2:'Octave', 3:'Octave + fifth', 4:'Major chord'}, 'Stored even outside Unison. Pitch intervals across the six blocks agree with all 19 active Unison examples. No active example of code 0.'),
  choice('voice.octave', 'Octave', 'Voice', 0x8e3, ['−2', '−1', '0', '+1', '+2'], 'The octave offset in the saved pitch words also predicts envelope keytracking. The highest setting has no local example.'),
  level('voice.glide', 'Portamento', 'Voice', 0x91a, 'Matches the reference patches. The internal word at 0x132 follows this setting in Poly 1 and Solo, and stays zero in the other modes.'),
  {...level('voice.bend', 'DDS bend amount', 'Voice', 0x900, 'Several revision 8 files have zero bend coefficients at 0x3C0 and 0x3C2 despite a nonzero input.'),
    mirror:0x3c0, check:checkPitch(0x8fc,0x3c2,'Bend')},
  {id:'voice.filterBend', name:'VCF bend coefficient', group:'Voice', kind:'raw', offset:0x3c4, note:'The same filter coefficient occurs in both bend rows and both channels. HPF Track copies it to the high-pass filter. The original fader position is unknown.'},
  {...level('voice.drift', 'Drift', 'Voice', 0x92e, 'A cubic curve links this setting and the depth at 0x106. In all 107 conflicts the voice records independently show zero drift at save time. Recall behavior is unknown.'),
    mirror:0x106, check:(raw,stored)=>cubicDepth(raw)===stored ? undefined : 'Drift depth '+stored},
  {...choice('voice.bendTarget', 'Bend destination', 'Voice', 0x8fc, ddsTargets, 'These flags match the LFO 2 destination in every save. Together with the bend amount they predict pitch coefficients in 154 of 160 saves.'), pair:performance},
  choice('arp.on', 'Arpeggiator', 'Arpeggiator', 0x8ed, {0:'Off', 1:'On'}, 'Matches all 62 unedited cells in the published factory overview.'),
  choice('arp.sync', 'Clock sync', 'Arpeggiator', 0x8e8, offOn, 'Only the first block carries sync. Free timing predicts all 124 delay times. Synced timing predicts 26 of 27.'),
  choice('arp.range', 'Range', 'Arpeggiator', 0x8ea, {0:'1 octave', 12:'2 octaves', 24:'3 octaves', 36:'4 octaves'}, 'Four octave offsets next to the mode and on/off bytes. INIT stores zero. The 36-semitone setting has one example.'),
  {id:'arp.swing', name:'Swing', group:'Arpeggiator', kind:'candidate', offset:0x8eb, byte:true, note:'Between range and mode. Only Swingers Arp and Shinjuku have a nonzero value. The five swing settings need separate saves.'},
  choice('arp.mode', 'Playback mode', 'Arpeggiator', 0x8ec, ['Up', 'Down', 'Up + down', 'Random', 'Sequence'], 'Five codes beside the on/off flag in manual order. INIT stores 0, RandomClunge 3 and Genetic Sequence 4.'),
  level('arp.tempo', 'Tempo', 'Arpeggiator', 0x4b96, 'Relative to the highest stored value observed. The three references agree within 0.05. BPM conversion is unknown.', 19199),
];
export const groups = [...new Set(definitions.map(d => d.group))];
export const referenceURL = 'https://forum.udo-audio.com/t/patch-file-decoding/451';
