export type Definition = {
  id: string; name: string; group: string; offset?: number; max?: number; mirror?: number;
  kind: 'level' | 'enum' | 'raw' | 'candidate' | 'unknown'; labels?: Record<number, string>;
  note: string;
};
const evidence = 'Inferred by matching Sporty Bass, Starburst Keys and Crickets to the community decoder screenshots. Not hardware verified.';
const level = (id: string, name: string, group: string, offset: number, note = evidence, max = 32767): Definition => ({id, name, group, offset, max, kind: 'level', note});
const choice = (id: string, name: string, group: string, offset: number, labels: Record<number, string>, note = evidence): Definition => ({id, name, group, offset, labels, kind: 'enum', note});
const unknown = (id: string, name: string, group: string, note: string): Definition => ({id, name, group, kind: 'unknown', note});
const ccOrder = 'Inferred from the Desktop panel and MIDI control order in the UDO manual. MIDI values and file codes use different scales.';
const ranges = {1: '32′', 2: '16′', 3: '8′', 4: '4′', 5: '2′'};
const waveSlots = Object.fromEntries(Array.from('12345678ABCDEFGH', (key, i) => [i + 1, 'Wave ' + key]));
export const definitions: Definition[] = [
  choice('dds1.range', 'Range', 'DDS 1', 0x8cc, {0:'64′', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds1.wave', 'Wave selector', 'DDS 1', 0x8c0, {...waveSlots, 17:'Sine', 18:'Saw', 19:'Square', 20:'Triangle'}, 'Slot labels follow the panel order. Of 54 slot selections, 52 match the corresponding factory wave byte for byte. Slots can contain custom data. Shapes 17–20 follow the stored harmonics.'),
  choice('dds1.super', 'Super mode', 'DDS 1', 0x8c1, {0:'Off', 1:'Half', 2:'On'}, 'All three switch states match the three published readouts. The supplied INIT file stores 0, consistent with the INIT diagram. All 151 local files use these codes and agree across their six internal blocks. Inferred, not hardware verified.'),
  level('dds1.detune', 'PW / Detune', 'DDS 1', 0x92c, 'Shared DDS 2 pulse width and Super detune fader. Its half-range copy at 0xEA agrees within two counts in 150 of 151 files. Detune applies with Super enabled.'),
  choice('dds2.range', 'Range', 'DDS 2', 0x8cd, {0:'LFO', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds2.wave', 'Waveform', 'DDS 2', 0x8c6, {0:'Sine', 1:'Saw', 2:'Square', 3:'Triangle', 4:'Noise', 5:'Pulse'}, ccOrder + ' Saw and Triangle match the reference patches.'),
  {id:'dds2.tune', name:'Tune', group:'DDS 2', offset:0x914, kind:'raw', note:'Inferred from its relationship to DDS 2 range and internal pitch in the shorter files. Raw only. Octave, LFO mode and later layouts complicate conversion.'},
  level('mix.balance', 'DDS 1 / DDS 2', 'Mixer', 0x910),
  level('dds.env', 'ENV 1 → pitch', 'DDS modulator', 0x904),
  level('dds.pwm', 'PWM amount', 'DDS modulator', 0x906),
  level('dds.cross', 'Cross modulation', 'DDS modulator', 0x134, 'The pedal and bend modulation amounts for this destination exactly match the corresponding coefficient rows. Relative stored value only.'),
  level('filter.cutoff', 'Cutoff', 'Filter', 0x916, 'Relative to the INIT maximum, also reported by Sunny Synths. Matches the three readouts within 0.06 on a 0–10 scale.', 22937),
  level('filter.resonance', 'Resonance', 'Filter', 0xe0),
  level('filter.env', 'Envelope amount', 'Filter', 0x918),
  level('filter.lfo', 'LFO 1 amount', 'Filter', 0xf8),
  level('filter.dds2', 'DDS 2 amount', 'Filter', 0x13c, 'Saved DDS 2 filter modulation amounts match the corresponding aftertouch, velocity and ENV 1 coefficient rows.'),
  choice('filter.keytrack', 'Keytrack', 'Filter', 0x8de, {0:'Off', 1:'Half', 2:'On'}, 'Three codes correspond to coefficients 0, 14746 and 32767 in all 135 shorter files. The longer files lack this cross-check.'),
  unknown('filter.hpf', 'High-pass mode', 'Filter', 'The reference patches all show Off; the switch is not mapped.'),
  choice('filter.drive', 'Drive', 'Filter', 0x8db, {0:'Off',1:'1',2:'2'}, 'The three published patches read Off, 1 and 1. The three codes have distinct gain ceilings, and code 2 also reduces the amplifier baseline. The saved INIT reads 1 while the diagram shows Off.'),
  level('env1.attack', 'Attack', 'Envelope 1', 0x91c),
  level('env1.decay', 'Decay', 'Envelope 1', 0x91e),
  level('env1.sustain', 'Sustain', 'Envelope 1', 0x112),
  level('env1.release', 'Release', 'Envelope 1', 0x90c),
  {id:'env1.hold', name:'Hold', group:'Envelope 1', kind:'candidate', offset:0x116, note:'Candidate after the ENV 1 release word. All three references are zero. The associated LFO 2 coefficients match four nonzero modulation cells, but the destination name is unverified.'},
  choice('env1.mode', 'Mode', 'Envelope 1', 0x8e1, {0:'Normal', 1:'Inverted', 2:'Loop'}, 'Normal and Loop match the reference patches. Inverted is the remaining switch position.'),
  level('env2.attack', 'Attack', 'Envelope 2', 0x920),
  level('env2.decay', 'Decay', 'Envelope 2', 0x922),
  level('env2.sustain', 'Sustain', 'Envelope 2', 0xf4),
  level('env2.release', 'Release', 'Envelope 2', 0x90e),
  choice('lfo1.wave', 'Waveform / HF', 'LFO 1', 0x8f5, {0:'Triangle', 1:'Square', 2:'Random', 3:'Saw', 4:'HF', 5:'HF TRK'}, ccOrder + ' Triangle, square and saw align with the stored cycles. Random and HF can store a sine cycle.'),
  level('lfo1.rate', 'Rate', 'LFO 1', 0x924),
  level('lfo1.phase', 'L/R phase', 'LFO 1', 0x120, 'Matches the reference decoder, whose author explicitly warns this is not a linear slider-position scale.'),
  {id:'lfo1.delay', name:'Delay', group:'LFO 1', kind:'candidate', offset:0x11c, note:'The ≈ mark shows an estimated position on a 0–32767 scale. This word sits between LFO 1 rate and phase and repeats in all six blocks. It matches three zero readings. We still need a nonzero reference to confirm the mapping.'},
  {id:'lfo2.rate', name:'Rate', group:'LFO 2', offset:0x124, kind:'raw', note:'Matches the ordering of the reference readouts and the modulation coefficient row. Reported scales disagree. Raw only.'},
  level('amp.lfo', 'LFO 1 amount', 'Amplifier', 0x108, 'The maximum of 12,287 agrees with Sunny Synths. The aftertouch and ENV 1 modulation words match the associated coefficient rows.', 12287),
  level('amp.level', 'Level', 'Amplifier', 0x912, 'Inferred from the amplifier baseline at 0x4C6, accounting for voice mode and drive in 138 of 151 files. Relative travel only. The published decoder gives different levels.'),
  choice('amp.dynamics', 'Dynamics', 'Amplifier', 0x8df, {0:'Off',1:'Half',2:'On'}, 'Off, Half and Off match the published patches. Switch order follows the Desktop panel.'),
  level('delay.time', 'Time', 'Delay', 0x926),
  level('delay.level', 'Level', 'Delay', 0x928),
  {...level('delay.feedback', 'Feedback', 'Delay', 0x92a, 'The panel and shared delay words agree in 105 of 151 files. Where they differ, both words are shown and the effective value is unknown.'), mirror:0x4b84},
  choice('chorus.mode', 'Mode', 'Chorus', 0x4b62, {0:'Off', 1:'I', 2:'II', 3:'I + II'}, 'Matches all three detailed references and 55 of 62 unedited cells in the older factory overview. Factory revisions or decoder errors may explain discrepancies.'),
  choice('voice.mode', 'Voice assign', 'Voice', 0x8f8, {0:'Poly 1', 1:'Solo', 2:'Legato', 3:'Unison', 4:'Poly 2'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  choice('voice.binaural', 'Binaural', 'Voice', 0x4b60, {0:'Off', 1:'On'}, 'Matches all three detailed references and 60 of 62 unedited overview cells. Two old overview patches differ.'),
  level('voice.glide', 'Portamento', 'Voice', 0x91a),
  level('voice.bend', 'DDS bend amount', 'Voice', 0x900),
  choice('arp.on', 'Arpeggiator', 'Arpeggiator', 0x8ed, {0:'Off', 1:'On'}, 'Matches all 62 unedited cells in the published factory overview.'),
  level('arp.tempo', 'Tempo', 'Arpeggiator', 0x4b96, 'Relative to the highest stored value observed. The three references agree within 0.05. BPM conversion is unknown.', 19199),
];
export const groups = [...new Set(definitions.map(d => d.group))];
export const referenceURL = 'https://forum.udo-audio.com/t/patch-file-decoding/451';
