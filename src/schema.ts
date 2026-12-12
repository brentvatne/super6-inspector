type Labels = Record<number, string> | ((code: number, view: DataView) => string | undefined);
export type Definition = {
  id: string; name: string; group: string; offset: number; max?: number; mirror?: number;
  kind: 'level' | 'enum' | 'raw' | 'candidate'; labels?: Labels;
  pair?: readonly (number | number[])[]; byte?: boolean;
  position?: (raw: number, view: DataView) => number | undefined;
  before4?: {offset: number; note: string} | null;
  expected?: (raw: number) => number; copy?: number;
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
const common = ['1/16 triplet', 'Dotted 1/32', '1/16', '1/8 triplet', 'Dotted 1/16', '1/8', '1/4 triplet', 'Dotted 1/8', '1/4', '1/2 triplet', 'Dotted 1/4', '1/2'];
const delayDivisions = ['1/32 triplet', 'Dotted 1/64', '1/32', ...common, 'Whole triplet'];
const lfoDivisions = ['8 whole notes', '4 whole notes', '2 whole notes', 'Whole', ...common.slice().reverse()];
const driftDepth = (raw: number) => Math.min(32767, Math.round(32768 * Math.max(0, ((raw >> 3) - 81) / 3933) ** 3));
const fullRange = (raw: number) => raw / 32767;
// The squared table has 1,024 entries, with a dead band at either end.
function squaredPosition(raw: number) {
  const step = Math.round(983 * Math.sqrt(raw / 32768));
  if (raw > 0 && raw < 32767 && Math.round(32768 * (step / 983) ** 2) === raw) return ((step + 20) * 32 + 15.5) / 32767;
}
const squaredNote = ' The panel estimates travel by reversing a squared response. The list shows the stored level.';
function dds2Mode(code: number, view: DataView) {
  const range = view.getUint8(0x8cd);
  if (range > 5) return undefined;
  return (range === 0 ? ['Normal', 'Sub osc', 'Audio in'] : ['Normal', 'X-Fade', 'Sync'])[code];
}
export const definitions: Definition[] = [
  choice('dds1.range', 'Range', 'DDS 1', 0x8cc, {0:'64′', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds1.wave', 'Wave selector', 'DDS 1', 0x8c0, {...waveSlots, 17:'Sine', 18:'Saw', 19:'Square', 20:'Triangle', 41:'Wave 25', 46:'Wave 30', 47:'Wave 31'}, 'Slots can contain custom data. Each of the three second-bank codes matches one Pack 3 wave byte for byte. Code 21 fits the noise position but retains different cycles in four saves.'),
  choice('dds1.super', 'Super mode', 'DDS 1', 0x8c1, {0:'Off', 1:'Half', 2:'On'}, 'All three switch states match the three published readouts. The supplied INIT file stores 0, consistent with the INIT diagram. All 151 local files use these codes and agree across their six internal blocks. Inferred, not hardware verified.'),
  level('dds1.detune', 'PW / Detune', 'DDS 1', 0x92c, 'Shared DDS 2 pulse width and Super detune fader. Its half-range copy at 0xEA agrees within two counts in 150 of 151 files. Detune applies with Super enabled.'),
  choice('dds2.range', 'Range', 'DDS 2', 0x8cd, {0:'LFO', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds2.wave', 'Waveform', 'DDS 2', 0x8c6, {0:'Sine', 1:'Saw', 2:'Square', 3:'Triangle', 4:'Noise', 5:'Pulse'}, ccOrder + ' Saw and Triangle match the reference patches.'),
  choice('dds2.mode', 'Mode', 'DDS 2', 0x8c7, dds2Mode, 'LFO range changes the upper two positions. The sync, sub and LFO flags agree in all six blocks of all 151 saves. Audio in has one example.'),
  {id:'dds2.tune', name:'Tune', group:'DDS 2', offset:0x914, kind:'raw', position:fullRange, note:'Range and tune predict the internal pitch in all 135 short files. The knob estimates travel around 16384. LFO range uses a different curve. Values above 32767 stay raw.'},
  level('mix.balance', 'DDS 1 / DDS 2', 'Mixer', 0x910, 'In X-Fade, MIX controls the split point instead. The stored balance can vary between voices.'),
  level('mix.split', 'X-Fade split point', 'Mixer', 0x4b94, 'Only applies in X-Fade. Predicts which oscillator is attenuated in 46 of 48 older records and all six stored mix words in Glisten.'),
  {...choice('dds.target', 'Destination', 'DDS modulator', 0x8d6, ddsTargets, 'The two flags gate the ENV 1 pitch amount for each oscillator in all 906 records.'), pair:both},
  {id:'dds.lfo', name:'LFO 1 → pitch', group:'DDS modulator', offset:0x90a, kind:'candidate', position:fullRange, note:'A cubic curve predicts the modulation word at 0xE8 in all 906 records. The control name still needs a nonzero reference.'},
  level('dds.env', 'ENV 1 → pitch', 'DDS modulator', 0x904),
  {...choice('dds.pwmSource', 'PWM / SWM source', 'DDS modulator', 0x8d8, ['LFO 1', 'Both', 'ENV 1'], 'The two flags gate the PWM amount at 0x56A and 0x6EA in all 906 records.'), pair:both},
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
  {...choice('filter.source', 'Envelope source', 'Filter', 0x8dc, ['ENV 1', '1 + 2', 'ENV 2'], 'Two enable flags between drive and keytrack. INIT selects ENV 1. All nine ENV 2-only saves clear the ENV 1 contribution at 0x4C8.'), pair:both},
  choice('filter.keytrack', 'Keytrack', 'Filter', 0x8de, {0:'Off', 1:'Half', 2:'On'}, 'Three codes correspond to coefficients 0, 14746 and 32767 in both lanes of all 906 records.'),
  {...choice('filter.hpf', 'High-pass mode', 'Filter', 0x8fa, ['Off', 'Fix', 'Track'], 'The cutoff pair at 0x538 is zero exactly when off. In all eight Track saves, the high-pass envelope and keytrack follow the low-pass coefficients.'), pair:[0, 1, 0x100]},
  {...level('filter.hpfCutoff', 'HPF fixed cutoff', 'Filter', 0x930, 'Stored setting for Fix mode only. It predicts the paired high-pass cutoff words in all 14 Fix saves from revision 4 onwards, with three distinct inputs. Earlier revisions lack this setting.'), before4:null},
  choice('filter.drive', 'Drive', 'Filter', 0x8db, {0:'Off',1:'1',2:'2'}, 'The three published patches read Off, 1 and 1. The three codes have distinct gain ceilings, and code 2 also reduces the amplifier baseline. The saved INIT reads 1 while the diagram shows Off.'),
  level('env1.attack', 'Attack', 'Envelope 1', 0x91c),
  level('env1.decay', 'Decay', 'Envelope 1', 0x91e),
  level('env1.sustain', 'Sustain', 'Envelope 1', 0x112),
  level('env1.release', 'Release', 'Envelope 1', 0x90c),
  {id:'env1.hold', name:'Attack hold?', group:'Envelope 1', kind:'candidate', offset:0x116, note:'The manual lists one ENV 1-only hold destination. All five amounts on row 0xC50 match coefficients for this word. The two decay holds still need separate saves.'},
  choice('env1.mode', 'Mode', 'Envelope 1', 0x8e1, {0:'Normal', 1:'Inverted', 2:'Loop'}, 'Normal and Loop match the reference patches. Inverted is the remaining switch position.'),
  choice('env1.keytrack', 'Keytrack', 'Envelope 1', 0x8e2, ['Off', 'Half', 'On'], 'Affects both envelopes. Pitch and this switch predict all 300 nonzero tracked release words in the short Poly and Unison saves.'),
  level('env2.attack', 'Attack', 'Envelope 2', 0x920),
  level('env2.decay', 'Decay', 'Envelope 2', 0x922),
  {...level('env2.sustain', 'Sustain', 'Envelope 2', 0xf4, evidence + squaredNote), position:squaredPosition},
  level('env2.release', 'Release', 'Envelope 2', 0x90e),
  choice('lfo1.wave', 'Waveform / HF', 'LFO 1', 0x8f5, {0:'Triangle', 1:'Square', 2:'Random', 3:'Saw', 4:'HF', 5:'HF TRK'}, ccOrder + ' Triangle, square and saw align with the stored cycles. Random and HF can store a sine cycle.'),
  {...level('lfo1.rate', 'Rate', 'LFO 1', 0x924, 'Outside HF modes the top four bits select a clock division when synced. The saved rate can differ. Only the four saves with Random at maximum rate set the white noise flag at 0x8C4.'),
    context:(raw, view) => {
      const wave = view.getUint8(0x8f5);
      if (wave === 2 && raw === 32767 && view.getUint8(0x8c4) === 1) return 'White noise';
      if (wave < 4 && view.getUint8(0x8e8) === 1) return lfoDivisions[raw >> 11];
    }},
  {id:'lfo1.mode', name:'Mode flags', group:'LFO 1', kind:'candidate', offset:0x8d2, note:'Three flag combinations. The correspondence to Free, Once and Reset or the alternate HF positions is unresolved.'},
  {...level('lfo1.phase', 'L/R phase', 'LFO 1', 0x120, 'The fader controls pan spread with binaural off. The three reference readings match this word.' + squaredNote), position:squaredPosition,
    context:(_, view) => view.getUint8(0x4b60) === 0 ? 'Pan spread' : undefined},
  {id:'lfo1.delay', name:'Delay', group:'LFO 1', kind:'candidate', offset:0x11c, position:fullRange, note:'This word sits between rate and phase and repeats in all six blocks. It matches three zero readings. A nonzero reference would confirm the position estimate.'},
  {id:'lfo2.rate', name:'Rate', group:'LFO 2', offset:0x124, kind:'raw', position:(raw,view)=>raw/(view.getUint32(36,true)>=7?20479:24575), note:'The knob estimate uses 24575 for short files to fit three published readings. Six newer settings fit a 5/8 scale with maximum 20479. Neither scale is calibrated.'},
  {id:'lfo2.delay', name:'Delay', group:'LFO 2', offset:0x126, kind:'candidate', position:fullRange, note:'Follows rate, like LFO 1 delay. All six copies agree in each file. Drift explains the differences at 0x526. A nonzero reference would confirm the control.'},
  {...choice('lfo2.mode', 'Trigger', 'LFO 2', 0x8f2, (code, view) => {
    if (view.getUint8(0x8f4) !== 1 - code) return undefined;
    return ['Always on', 'Triggered'][code];
  }, 'The outer flags at 0x8F2 and 0x8F4 distinguish always on from triggered. The raw word includes 0x8F3 so changes are visible. That byte may distinguish MW from MW + AT. The AT light stays unknown when triggered.'), pair:[[0,0x100],[1,0x101]]},
  {...choice('lfo2.dds', 'DDS destination', 'LFO 2', 0x8fe, ddsTargets, 'Each byte disables one oscillator. The destination and pitch depth predict both pitch coefficients in every record.'), pair:performance},
  level('lfo2.pitch', 'DDS depth', 'LFO 2', 0x902, 'The stored amount follows a cubic curve into the pitch coefficients at 0x5C0 and 0x5C2. Depth alone does not show the trigger mode.'),
  {...level('lfo2.vcf', 'VCF depth', 'LFO 2', 0x932, 'A squared curve predicts the filter coefficient at 0x5C4 in 141 of 145 saves from revision 4 onwards. The button state remains unknown.'),
    before4:{offset:0x5c4, note:'Earlier revisions store a filter coefficient here. The newer depth field is zero in all six older saves. The original control position and button state are unknown.'}},
  level('amp.lfo', 'LFO 1 amount', 'Amplifier', 0x108, 'The maximum of 12,287 agrees with Sunny Synths. The aftertouch and ENV 1 modulation words match the associated coefficient rows.', 12287),
  level('amp.level', 'Level', 'Amplifier', 0x912, 'Voice mode, drive, HPF tracking and this word predict both gain words in all 146 saves above revision 2. The five revision 2 saves use a different calculation.'),
  choice('amp.source', 'Envelope source', 'Amplifier', 0x8e0, ['ENV 2', 'Gate', 'Gate + release'], 'The byte next to Dynamics follows the three envelope modes in the manual. Only the three code 2 saves extend the fixed release at 0x104. Gate has one example.'),
  choice('amp.dynamics', 'Dynamics', 'Amplifier', 0x8df, {0:'Off',1:'Half',2:'On'}, 'Off, Half and Off match the published patches. Switch order follows the Desktop panel.'),
  {...level('delay.time', 'Time', 'Delay', 0x926, 'With sync on, the selector division and tempo predict the shared time in 26 of 27 saves. Glass Arp stores a different time.'),
    context:(raw, view) => view.getUint8(0x8e8) === 1 ? delayDivisions[raw >> 11] : undefined},
  level('delay.level', 'Level', 'Delay', 0x928),
  {...level('delay.feedback', 'Feedback', 'Delay', 0x92a, 'In 46 files the panel reads zero and both shared words agree on a nonzero setting. The knob estimates the shared value in this case. Load-time precedence is unknown.'), mirror:0x4b84, copy:0x4c84},
  choice('chorus.mode', 'Mode', 'Chorus', 0x4b62, {0:'Off', 1:'I', 2:'II', 3:'I + II'}, 'Matches all three detailed references and 55 of 62 unedited cells in the older factory overview. Factory revisions or decoder errors may explain discrepancies.'),
  choice('voice.mode', 'Voice assign', 'Voice', 0x8f8, {0:'Poly 1', 1:'Solo', 2:'Legato', 3:'Unison', 4:'Poly 2'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  choice('voice.binaural', 'Binaural', 'Voice', 0x4b60, {0:'Off', 1:'On'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  choice('voice.unison', 'Unison size', 'Voice', 0x4b61, {1:'6 voices', 2:'Octave', 3:'Octave + fifth', 4:'Major chord'}, 'Stored even outside Unison. Pitch intervals across the six blocks agree with all 19 active Unison examples. No active example of code 0.'),
  choice('voice.octave', 'Octave', 'Voice', 0x8e3, ['−2', '−1', '0', '+1', '+2'], 'The octave offset in the saved pitch words also predicts envelope keytracking. The highest setting has no local example.'),
  level('voice.glide', 'Portamento', 'Voice', 0x91a, 'Matches the reference patches. The internal word at 0x132 follows this setting in Poly 1 and Solo, and stays zero in the other modes.'),
  level('voice.bend', 'DDS bend amount', 'Voice', 0x900),
  {id:'voice.filterBend', name:'VCF bend coefficient', group:'Voice', kind:'raw', offset:0x3c4, note:'The two bend rows carry the same filter coefficient in both lanes of every record. The 0–8191 values are internal depths. The original fader position is unknown.'},
  {...level('voice.drift', 'Drift', 'Voice', 0x92e, 'A cubic curve links this setting and the depth at 0x106. In all 107 conflicts the voice records independently show zero drift at save time. Recall behavior is unknown.'), mirror:0x106, expected:driftDepth},
  {...choice('voice.bendTarget', 'Bend destination', 'Voice', 0x8fc, ddsTargets, 'These flags match the LFO 2 destination in every save. Together with the bend amount they predict pitch coefficients in 150 of 151 saves.'), pair:performance},
  choice('arp.on', 'Arpeggiator', 'Arpeggiator', 0x8ed, {0:'Off', 1:'On'}, 'Matches all 62 unedited cells in the published factory overview.'),
  choice('arp.sync', 'Clock sync', 'Arpeggiator', 0x8e8, offOn, 'Only the first block carries sync. Free timing predicts all 124 delay times. Synced timing predicts 26 of 27.'),
  choice('arp.range', 'Range', 'Arpeggiator', 0x8ea, {0:'1 octave', 12:'2 octaves', 24:'3 octaves', 36:'4 octaves'}, 'Four octave offsets next to the mode and on/off bytes. INIT stores zero. The 36-semitone setting has one example.'),
  {id:'arp.swing', name:'Swing', group:'Arpeggiator', kind:'candidate', offset:0x8eb, byte:true, note:'Between range and mode. Only Swingers Arp and Shinjuku have a nonzero value. The five swing settings need separate saves.'},
  choice('arp.mode', 'Playback mode', 'Arpeggiator', 0x8ec, ['Up', 'Down', 'Up + down', 'Random', 'Sequence'], 'Five codes beside the on/off flag in manual order. INIT stores 0, RandomClunge 3 and Genetic Sequence 4.'),
  level('arp.tempo', 'Tempo', 'Arpeggiator', 0x4b96, 'Relative to the highest stored value observed. The three references agree within 0.05. BPM conversion is unknown.', 19199),
];
export const groups = [...new Set(definitions.map(d => d.group))];
export const referenceURL = 'https://forum.udo-audio.com/t/patch-file-decoding/451';
