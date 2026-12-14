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
const factoryEvidence = 'Matches all 62 unedited patches in the published factory overview. The chart comes from another decoder.';
const level = (id: string, name: string, group: string, offset: number, note = evidence, max = 32767): Definition => ({id, name, group, offset, max, kind: 'level', note});
const choice = (id: string, name: string, group: string, offset: number, labels: Labels, note = evidence): Definition => ({id, name, group, offset, labels, kind: 'enum', note});
// Each flag occupies a full byte. List the little-endian words in panel order.
const both = [0x0001, 0x0101, 0x0100];
const ddsTargets = ['DDS 1', 'Both', 'DDS 2'];
const performance = [0x0100, 0x0000, 0x0001];
const lfo1Modes = [0, 256, 1];
const offOn = ['Off', 'On'];
const ccOrder = 'Inferred from the Desktop panel and MIDI control order in the UDO manual. MIDI values and file codes use different scales.';
const ranges = {1: '32′', 2: '16′', 3: '8′', 4: '4′', 5: '2′'};
const waveSlots = Object.fromEntries([
  ...Array.from('12345678ABCDEFGH', (key, i) => [i + 1, 'Wave ' + key]),
  ...[33,35,36,39,40,41,46,47].map(code => [code, 'Wave ' + (code-16)]),
]);
// UDO pp. 55–56 and 66–67. The two selectors share 12 divisions in reverse order.
type Division = readonly [label: string, beats: number];
const common: Division[] = [
  ['1/16 triplet',1/6], ['Dotted 1/32',3/16], ['1/16',1/4], ['1/8 triplet',1/3],
  ['Dotted 1/16',3/8], ['1/8',1/2], ['1/4 triplet',2/3], ['Dotted 1/8',3/4],
  ['1/4',1], ['1/2 triplet',4/3], ['Dotted 1/4',3/2], ['1/2',2],
];
const delayDivisions: Division[] = [['1/32 triplet',1/12], ['Dotted 1/64',3/32], ['1/32',1/8], ...common, ['Whole triplet',8/3]];
const lfoDivisions: Division[] = [['8 whole notes',32], ['4 whole notes',16], ['2 whole notes',8], ['Whole',4], ...common.slice().reverse()];
function lfo1Wave(view:DataView) {
  const code=view.getUint8(0x8f5);
  if (code>5 || view.getUint8(0x8c8)!==(code<4?255:0) || view.getUint8(0x8c9)!==(code===5?255:0)) return;
  return code;
}
// Compare the control to the base word before drift or modulation.
function checkTiming(raw: number, stored: number, view: DataView, clock: 'lfo' | 'delay') {
  const sync=view.getUint8(0x8e8), version=view.getUint32(36,true);
  if (clock==='lfo') {
    const wave=lfo1Wave(view);
    if (wave===undefined || view.getUint8(0x8c4)) return;
    if (wave>=4) {
      // HF ignores sync. Equivalent fits for HF TRK differ by one count.
      const expected=wave===4 ? (version<4 ? 2048 : 2587)+((11469*raw)>>15)
        : (version<4 ? 683 : 1221)+Math.floor(512*raw/3171);
      return Math.abs(stored-expected)<=(wave===5 ? 1 : 0) ? undefined : 'Stored raw '+stored;
    }
    if (sync===0) {
      const offset=stored-Math.floor(3*raw/5);
      if ((version<7 && offset===0) || (version>=4 && offset===539)) return;
      return 'Stored raw '+stored;
    }
  } else if (sync===0) {
    const expected=Math.min(32767, Math.round(32768 * 100 ** ((raw >> 5)/1023 - 1)));
    return stored===expected ? undefined : 'Stored raw '+stored;
  }
  const tempo = view.getUint16(0x4b96,true);
  const divisions = clock === 'lfo' ? lfoDivisions : delayDivisions;
  if (sync!==1 || tempo<1920 || tempo>19199 || tempo!==view.getUint16(0x4c96,true)) return;
  const offset = version<4 ? 539 : 0;
  const ticks = (beats: number) => clock === 'lfo'
    ? Math.round(2048*Math.log2(tempo/beats)-13610.7) - offset
    : Math.min(32767, Math.round(92160000*beats/tempo));
  const expected = ticks(divisions[raw>>11]![1]);
  if (expected<0 || expected>32767 || Math.abs(stored-expected)<=1) return;
  const match = stored===32767 ? undefined : divisions.find(([,beats])=>Math.abs(ticks(beats)-stored)<=1);
  return match ? 'Stored ≈ '+match[0] : 'Stored raw '+stored;
}
export const cubicDepth = (raw: number) => Math.min(32767, Math.round(32768 * Math.max(0, ((raw >> 3) - 81) / 3933) ** 3));
function checkPitch(targetOffset: number, secondOffset: number, label: string, enableOffset?: number): Definition['check'] {
  return (raw,first,view)=>{
    const target = view.getUint16(targetOffset,true);
    if (!performance.includes(target)) return;
    const second = view.getUint16(secondOffset,true);
    const depth = enableOffset && view.getUint8(enableOffset)===0 ? 0 : cubicDepth(raw) >> 4;
    if (first !== (target===1 ? 0 : depth) || second !== (target===256 ? 0 : depth)) {
      return `${label} coefficients ${first} / ${second}`;
    }
  };
}
const fullRange = (raw: number) => raw / 32767;
// Some earlier files preserve this coefficient-to-input relation instead of the squared response.
function filterInput(coefficient: number) {
  if (coefficient > 0 && coefficient <= 9386) return Math.floor(Math.sqrt(114370 * coefficient));
}
// The squared table has 1,024 entries, with a dead band at either end.
export const squaredDepth = (index: number) => Math.min(32767, Math.round(32768 * (Math.max(0, index - 20) / 983) ** 2));
const filterDepth = (raw:number) => (Math.sign(raw)*18773*squaredDepth(Math.abs(raw)>>5))>>16;
export const tuneDelta = (raw:number, view:DataView) => view.getUint32(36,true)>=7 ? raw*729/10000 : raw*21/200;

// Dedicated controls can write the same coefficient as a matrix assignment.
export function panelCoefficient(offset:number, view:DataView) {
  const version=view.getUint32(36,true);
  if (offset===0xbe2 && version>=4) {
    const enabled=view.getUint8(0x8c5), raw=view.getInt16(0x932,true);
    if (enabled<=1 && raw!==-32768) return enabled ? filterDepth(raw) : 0;
  }
  if (offset===0xae2) {
    const enabled=view.getUint8(0x8e7), target=view.getUint16(0x8fe,true), raw=view.getUint16(0x902,true);
    if (enabled<=1 && performance.includes(target) && raw<=32767) return enabled && target!==256 ? cubicDepth(raw)>>4 : 0;
  }
  if (offset===0xae4) {
    const target=view.getUint16(0x8d6,true), raw=view.getUint16(0x904,true);
    if (both.includes(target) && raw<=32767) return target===1 ? 0 : (cubicDepth(raw)*(version>=7 ? 24576 : 25231))>>16;
  }
}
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
  choice('dds1.range', 'Range', 'DDS 1', 0x8cc, {0:'64′', ...ranges}, 'Range order follows the Desktop panel. The saved pitch check uses envelope timing for drift and up to one pitch per side as input. It checks a shared offset, not the sounding frequency.'),
  choice('dds1.wave', 'Wave selector', 'DDS 1', 0x8c0, {...waveSlots, 17:'Sine', 18:'Saw', 19:'Square', 20:'Triangle', 21:'Noise'}, 'Slots can contain custom data. Each known second-bank code matches a Pack 2 or Pack 3 wave byte for byte. Documented noise patches select 21 even when a previous cycle remains in the file.'),
  choice('dds1.super', 'Super mode', 'DDS 1', 0x8c1, {0:'Off', 1:'Half', 2:'On'}, 'Off, Half and On store 0, 8192 and 32767. The audible gain is unknown. In Half mode the reset mask at 0x8C2 follows DDS 2 at 0x8C3. Off and On clear it.'),
  {...level('dds1.detune', 'PW / Detune', 'DDS 1', 0x92c, 'Super Half and On share a squared spread curve. Off usually clears spread without clearing pulse width. In revisions 4–6 the modulation routes distinguish two scales when possible. Otherwise the first earlier spread selects the scale.'),
    position:detunePosition, mirror:0xea, check:(raw,stored)=>{
      if (stored>=16384 && stored<=32767 && stored!==16384+(raw>>1)) return 'Pulse width base '+stored;
    }},
  choice('dds2.range', 'Range', 'DDS 2', 0x8cd, {0:'LFO', ...ranges}, 'Range order from the Desktop panel, anchored by three reference patches.'),
  choice('dds2.wave', 'Waveform', 'DDS 2', 0x8c6, {0:'Sine', 1:'Saw', 2:'Square', 3:'Triangle', 4:'Noise', 5:'Pulse'}, ccOrder + ' Saw and Triangle match the reference patches.'),
  choice('dds2.mode', 'Mode', 'DDS 2', 0x8c7, dds2Mode, 'LFO range changes the upper two positions. The sync, sub and LFO flags agree across the six voice records. Audio in has one example.'),
  {id:'dds2.tune', name:'Tune', group:'DDS 2', offset:0x914, kind:'raw', position:fullRange,
    note:'The interval excludes octave, drift and modulation. The knob shows the stored fraction within the 0–32767 range. LFO mode uses a separate scale. The six pitch readings include modulation.',
    context:(raw,view)=>{
      const range = view.getUint8(0x8cd);
      if (range<1 || range>5 || raw>32767) return;
      const cents = Math.round(tuneDelta(raw-16384,view)*1200/2048);
      return '≈'+(cents>0?'+':'')+(cents/100).toFixed(2)+' semitones from center';
    }},
  level('mix.balance', 'DDS 1 / DDS 2', 'Mixer', 0x910, 'In X-Fade, MIX controls the split point instead. From revision 7 the saved balance includes modulation and can vary by voice.'),
  level('mix.split', 'X-Fade split point', 'Mixer', 0x4b94, 'In X-Fade the two-octave fade spans C3 to C5 when MIX is centered. The exact split key for this value is unverified.'),
  {...choice('dds.target', 'Destination', 'DDS modulator', 0x8d6, ddsTargets, 'The two flags gate the ENV 1 pitch amount for each oscillator. An empty pair leaves the destination unknown.'), pair:both},
  level('dds.lfo', 'LFO 1 → pitch', 'DDS modulator', 0x90a, 'The input predicts the modulation coefficient at 0xE8. Layered Space uses a square LFO to move DDS 1 by an octave. The level shows the input before its cubic response.'),
  level('dds.env', 'ENV 1 → pitch', 'DDS modulator', 0x904, 'The destination switches gate a cubic response. The pitch depth scale changes at revision 7.'),
  {...choice('dds.pwmSource', 'PWM / SWM source', 'DDS modulator', 0x8d8, ['LFO 1', 'Both', 'ENV 1'], 'The two flags gate the PWM amount at 0x56A and 0x6EA.'), pair:both},
  level('dds.pwm', 'PWM amount', 'DDS modulator', 0x906),
  {...level('dds.cross', 'Cross modulation', 'DDS modulator', 0x134, 'Hard sync reverses the modulation direction. The saved depth can vary by voice with drift. Checks skip voices with other controller routes.'),
    context:(_, view) => {
      const mode = dds2Mode(view.getUint8(0x8c7),view);
      if (mode) return mode === 'Sync' ? 'DDS 1 → DDS 2' : 'DDS 2 → DDS 1';
    }},
  level('filter.cutoff', 'Cutoff', 'Filter', 0x916, 'Slider position relative to the INIT maximum, before keytracking, drift and modulation.', 22937),
  level('filter.resonance', 'Resonance', 'Filter', 0xe0),
  level('filter.env', 'Envelope amount', 'Filter', 0x918, 'The slider precedes Dynamics. Saved depths can be negative. Checks use each channel’s gain, not the extra ENV 1 routing word.'),
  {...level('filter.lfo', 'LFO 1 amount', 'Filter', 0xf8, evidence + squaredNote), position:squaredPosition},
  level('filter.dds2', 'DDS 2 amount', 'Filter', 0x13c, 'Saved DDS 2 filter modulation amounts match the corresponding aftertouch, velocity and ENV 1 coefficient rows.'),
  {...choice('filter.source', 'Envelope source', 'Filter', 0x8dc, ['ENV 1', '1 + 2', 'ENV 2'], 'Two enable flags between drive and keytrack. INIT selects ENV 1. The extra ENV 1 depth at 0x4C8 can also be zero with binaural off.'), pair:both},
  choice('filter.keytrack', 'Keytrack', 'Filter', 0x8de, {0:'Off', 1:'Half', 2:'On'}, 'Three codes correspond to coefficients 0, 14746 and 32767 in both channels.'),
  {...choice('filter.hpf', 'High-pass mode', 'Filter', 0x8fa, ['Off', 'Fix', 'Track'], 'The flags select the mode. Track copies both filter bend amounts and three quarters of the low-pass envelope amount. The saved keytrack coefficient can differ from the mode.'), pair:[0, 1, 0x100]},
  {...level('filter.hpfCutoff', 'HPF fixed cutoff', 'Filter', 0x930, 'Stored setting for Fix mode only. It predicts the paired high-pass cutoff words from revision 4 onwards.'),
    since:4, legacy:{offset:0x538, when:view=>view.getUint16(0x8fa,true)===1 && view.getUint16(0x538,true)>0 && view.getUint16(0x538,true)===view.getUint16(0x53a,true),
      note:'Older Fix patches expose the shared cutoff coefficient when both channels agree. The original control position and frequency are unknown.'}},
  choice('filter.drive', 'Drive', 'Filter', 0x8db, {0:'Off',1:'1',2:'2'}, 'Drive 1 uses voice 1’s saved resonance for both oscillator gain limits. Through revision 6 the gain words also include the mix. From revision 7 balance is separate. These are internal codes, not measured levels.'),
  level('env1.attack', 'Attack', 'Envelope 1', 0x91c),
  level('env1.decay', 'Decay', 'Envelope 1', 0x91e),
  {id:'env1.decayHold', name:'Decay hold', group:'Envelope 1', kind:'candidate', since:8, offset:0x110,
    note:'This word is between decay and sustain. It is positive in four Elements patches. SHIFT + D still needs an isolated check.'},
  level('env1.sustain', 'Sustain', 'Envelope 1', 0x112),
  level('env1.release', 'Release', 'Envelope 1', 0x90c),
  level('env1.hold', 'Attack hold', 'Envelope 1', 0x116, 'SHIFT + ENV 1 attack. The long hold in Layered Space and shorter holds in Hammered Strings, Cowbell and both Claps match this word. Its modulation amounts match row 0xC50.'),
  choice('env1.mode', 'Mode', 'Envelope 1', 0x8e1, {0:'Normal', 1:'Inverted', 2:'Loop'}, 'Normal and Loop match the reference patches. Inverted is the remaining switch position.'),
  choice('env1.keytrack', 'Keytrack', 'Envelope 1', 0x8e2, ['Off', 'Half', 'On'], 'This switch affects both saved releases and ENV 1 decay. From revision 7, ENV 2 decay follows the untracked setting in the files tested. Its separate SHIFT control remains unresolved.'),
  {...level('env2.attack', 'Attack', 'Envelope 2', 0x920, 'The panel input at 0x920 and voice base at 0xEE can differ. The saved voices follow the base. The fader shows the panel input. Recall behavior is unknown.'),
    mirror:0xee, check:(raw,stored)=>{
      if (raw===stored) return;
      return stored<=32767 ? `Voice base ${(10*stored/32767).toFixed(1)} (${stored})` : 'Voice raw '+stored;
    }},
  level('env2.decay', 'Decay', 'Envelope 2', 0x922),
  {id:'env2.decayHold', name:'Decay hold', group:'Envelope 2', kind:'candidate', since:8, offset:0xf2,
    note:'This word is between decay and sustain. Its values in Kick and Claps disagree with the descriptions. SHIFT + D still needs an isolated check.'},
  {...level('env2.sustain', 'Sustain', 'Envelope 2', 0xf4, evidence + squaredNote), position:squaredPosition},
  level('env2.release', 'Release', 'Envelope 2', 0x90e),
  choice('lfo1.wave', 'Waveform / HF', 'LFO 1', 0x8f5, (code,view)=>{
    if (lfo1Wave(view)===undefined) return;
    return ['Triangle','Square','Random','Saw','HF','HF TRK'][code];
  }, ccOrder + ' The waveform must agree with the normal and HF tracking flags. Random retains a sine in all 37 examples. HF can retain other waves.'),
  {...level('lfo1.rate', 'Rate', 'LFO 1', 0x924, 'The saved base at 0x11A follows the rate control or the selected clock division. HF and HF TRK use separate scales. Random at maximum rate can produce white noise.'),
    mirror:0x11a, check:(raw,stored,view)=>checkTiming(raw,stored,view,'lfo'),
    context:(raw, view) => {
      const wave = lfo1Wave(view);
      if (wave===undefined) return;
      if (wave === 2 && raw === 32767 && view.getUint8(0x8c4) === 1) return 'White noise';
      if (wave < 4 && view.getUint8(0x8e8) === 1) return lfoDivisions[raw >> 11]?.[0];
    }},
  {id:'lfo1.mode', name:'Mode', group:'LFO 1', kind:'enum', offset:0x8d2, pair:lfo1Modes,
    labels:(code,view)=>{
      if (code===1 && view.getUint32(36,true)===8 && (lfo1Wave(view)??4)<4 && !view.getUint8(0x8c4)) return 'Once';
    },
    context:(raw,view)=>{
      const wave=lfo1Wave(view);
      if (wave===undefined) return;
      return (wave>=4 ? ['Norm','DDS 1','DDS 2'] : ['Free','Once','Reset'])[lfo1Modes.indexOf(raw)];
    },
    note:'Tom Tom documents Once with Random and code 256 in revision 8. Free, Reset and HF routing remain tentative. Clave disagrees with the suggested HF order.'},
  {...level('lfo1.phase', 'L/R phase', 'LFO 1', 0x120, 'With binaural off, the hardware fader controls pan spread. The saved phase word does not establish that setting.' + squaredNote), position:squaredPosition,
    context:(_, view) => view.getUint8(0x4b60) === 0 ? 'Pan spread unknown' : undefined},
  level('lfo1.delay', 'Delay', 'LFO 1', 0x11c, 'The DDS 2, ENV 1 and velocity amounts in row 0x9F0 identify this base across all six voices. Relative level only. The delay time is uncalibrated.'),
  {...level('lfo2.rate', 'Rate', 'LFO 2', 0x124, 'The later rates fit a 5/8 response. Pewpew reaches 20478, one below the calculated limit. Frequency in Hz is unknown.', 20479),
    since:7, legacy:{offset:0x124, position:raw=>raw/20479, note:'The knob estimate assumes the later scale. Some older rates fall outside the later input grid.'}},
  level('lfo2.delay', 'Delay', 'LFO 2', 0x126, 'Velocity and note number amounts in row 0xC70 identify this base across all six voices. Pebble Flow modulates the two LFO delays in opposite directions. Relative level only.'),
  {...choice('lfo2.mode', 'Trigger', 'LFO 2', 0x8f2, (code, view) => {
    if (view.getUint8(0x8f4) !== 1 - code) return undefined;
    return ['Always on', 'Triggered'][code];
  }, 'The first record selects Always on or Triggered. The trigger level can be nonzero even when all destinations are off. The AT light remains unknown without a confirmed MW-only save.'), pair:[[0,0x100],[1,0x101]]},
  choice('lfo2.ddsOn', 'DDS enabled', 'LFO 2', 0x8e7, offOn, 'First-block switch. When off, both pitch coefficients are zero even if a destination and depth are saved. The exact LED pattern is unverified.'),
  {...choice('lfo2.dds', 'DDS destination', 'LFO 2', 0x8fe, ddsTargets, 'These flags retain the oscillator selection when the DDS switch is off. They match the bend destination in every observed record.'), pair:performance},
  {...level('lfo2.pitch', 'DDS depth', 'LFO 2', 0x902, 'The first-block DDS switch and oscillator selection gate the cubic response at 0x5C0 and 0x5C2.'),
    mirror:0x5c0, check:checkPitch(0x8fe,0x5c2,'Pitch',0x8e7)},
  {...choice('lfo2.vcfOn', 'VCF enabled', 'LFO 2', 0x8c5, offOn, 'DMTF Dreams and Hidden Pastures keep a nonzero filter depth with the switch off and both coefficients zero.'), since:4},
  {...level('lfo2.vcf', 'VCF depth', 'LFO 2', 0x932, 'Signed filter input before the squared response. Pewpew and Pebble Flow have negative inputs and coefficients. Some earlier patches preserve a conversion from the coefficient instead.'),
    signed:true, mirror:0x5c4, check:(raw,stored,view)=>{
      const enabled=view.getUint8(0x8c5);
      const expected=enabled ? filterDepth(raw) : 0;
      const right=view.getInt16(0x5d4,true);
      if (stored!==right || (stored!==expected && !(enabled && filterInput(stored)===raw))) {
        return 'Filter coefficients '+stored+' / '+right;
      }
    },
    since:4, legacy:{offset:0x5c4, position:(raw,view)=>{
      if (raw!==view.getUint16(0x5d4,true)) return;
      const input = filterInput(raw);
      return input === undefined ? undefined : fullRange(input);
    }, note:'The raw number is the left filter coefficient. Matching nonzero channels support a depth estimate using a conversion found in later files. The VCF button state remains unknown.'}},
  {...choice('lfo2.vcaOn', 'VCA enabled', 'LFO 2', 0x8cb, offOn, 'First-block switch. Hammered Strings and Hidden Pastures store the same negative VCA depth. Only Hammered Strings enables it.'), since:6},
  {...level('lfo2.vca', 'VCA depth', 'LFO 2', 0x934, 'Signed input from revision 6. The switch and about 30% of the input predict the paired amplifier coefficients. The hardware percentage is uncalibrated.'),
    signed:true, since:6, mirror:0x5c6,
    context:(_,view)=>{
      const left=view.getInt16(0x5c6,true), right=view.getInt16(0x5d6,true);
      return left===right ? 'VCA coefficient '+left : `VCA coefficients ${left} / ${right}`;
    },
    check:(raw,stored,view)=>{
      const enabled=view.getUint8(0x8cb);
      const expected=enabled ? Math.floor(3*raw/10) : 0;
      const right=view.getInt16(0x5d6,true);
      if (stored!==right || stored!==expected) return 'VCA depth mismatch';
    }},
  level('amp.lfo', 'LFO 1 amount', 'Amplifier', 0x108, 'The maximum of 12,287 agrees with Sunny Synths. The aftertouch and ENV 1 modulation words match the associated coefficient rows.', 12287),
  level('amp.level', 'Level', 'Amplifier', 0x912, 'Level, voice mode, drive and HPF tracking predict both gain words. Before revision 4 the check also uses the first note pair and requires Dynamics off.'),
  choice('amp.source', 'Envelope source', 'Amplifier', 0x8e0, ['ENV 2', 'Gate', 'Gate + release'], 'The byte next to Dynamics follows the three envelope modes in the manual. Code 2 extends the fixed release at 0x104.'),
  choice('amp.dynamics', 'Dynamics', 'Amplifier', 0x8df, {0:'Off',1:'Half',2:'On'}, 'Off, Half and Off match the published patches. Switch order follows the Desktop panel.'),
  {...level('delay.time', 'Time', 'Delay', 0x926, 'The upper ten bits select a delay time on an exponential curve. With sync on, the upper four bits select a division instead. Both are checked against the saved time at 0x4B82.'),
    mirror:0x4b82, check:(raw,stored,view)=>checkTiming(raw,stored,view,'delay'),
    context:(raw, view) => view.getUint8(0x8e8) === 1 ? delayDivisions[raw >> 11]?.[0] : undefined},
  {...level('delay.level', 'Level', 'Delay', 0x928, 'The markers at 0x4B9C and 0x4C9C distinguish direct levels from levels adjusted for time and feedback. The two readings disagree after adjustment in SuperBooth Maj3rd Arp.'),
    mirror:0x4b80, check:(raw,stored,view)=>{
      const time = view.getUint16(0x4b82,true), feedback = view.getUint16(0x4b84,true);
      if (time>32767 || feedback>32767) return;
      const gain = Math.min(32767,28672+(time>>1)) - Math.max(0,(feedback>>1)-12288);
      // Some revision 4 saves also use the direct level. Check the shared format marker.
      const marker=view.getUint16(0x4b9c,true);
      if (marker!==view.getUint16(0x4c9c,true) || (marker!==0 && marker!==32767)) return;
      const expected=marker===32767 ? raw : (gain*raw)>>15;
      if (stored!==expected) return `Stored level ${stored} (expected ${expected})`;
    }},
  {...level('delay.feedback', 'Feedback', 'Delay', 0x92a, 'When the panel input is zero and both shared words agree on a nonzero setting, the knob shows that estimate. Load-time precedence is unknown.'), mirror:0x4b84, copy:0x4c84},
  choice('chorus.mode', 'Mode', 'Chorus', 0x4b62, {0:'Off', 1:'I', 2:'II', 3:'I + II'}, factoryEvidence),
  choice('voice.mode', 'Voice assign', 'Voice', 0x8f8, {0:'Poly 1', 1:'Solo', 2:'Legato', 3:'Unison', 4:'Poly 2'}, factoryEvidence),
  choice('voice.binaural', 'Binaural', 'Voice', 0x4b60, {0:'Off', 1:'On'}, factoryEvidence),
  choice('voice.unison', 'Unison size', 'Voice', 0x4b61, {0:'3 voices', 1:'6 voices', 2:'Octave', 3:'Octave + fifth', 4:'Major chord'}, 'In Unison, voice 1’s left note anchors the pitch check. Earlier revisions alternate the detune direction. Three-voice and revision 8 saves are shown without predictions. Stored notes do not establish which voices sound.'),
  choice('voice.octave', 'Octave', 'Voice', 0x8e3, ['−2', '−1', '0', '+1', '+2'], 'The octave offset in the saved pitch words also predicts envelope keytracking.'),
  level('voice.glide', 'Portamento', 'Voice', 0x91a, 'Matches the reference patches. The six saved results at 0x532 follow this input from revision 6. Earlier files use it in Poly 1 and Solo and store zero in the other modes.'),
  {...level('voice.bend', 'DDS bend amount', 'Voice', 0x900, 'Several revision 8 files have zero bend coefficients at 0x3C0 and 0x3C2 despite a nonzero input.'),
    mirror:0x3c0, check:checkPitch(0x8fc,0x3c2,'Bend')},
  {id:'voice.filterBend', name:'VCF bend coefficient', group:'Voice', kind:'raw', offset:0x3c4, signed:true, note:'The same filter coefficient occurs in both bend rows and both channels. HPF Track copies it to the high-pass filter. The original fader position is unknown.'},
  {...level('voice.drift', 'Drift', 'Voice', 0x92e, 'A cubic curve links this setting and the depth at 0x106. Some patches store a nonzero input with zero drift in the saved voices. Recall behavior is unknown.'),
    mirror:0x106, check:(raw,stored)=>cubicDepth(raw)===stored ? undefined : 'Drift depth '+stored},
  {...choice('voice.bendTarget', 'Bend destination', 'Voice', 0x8fc, ddsTargets, 'The two flags select the oscillators for pitch bend. Some patches retain a destination with zero bend coefficients.'), pair:performance},
  choice('arp.on', 'Arpeggiator', 'Arpeggiator', 0x8ed, {0:'Off', 1:'On'}, factoryEvidence),
  {id:'arp.hold', name:'Hold', group:'Arpeggiator', kind:'candidate', byte:true, offset:0x8ee, context:raw=>offOn[raw],
    note:'This flag follows playback mode and on/off in the order of MIDI controls 85–87. It is set only during playback. The Hold light is unconfirmed.'},
  {id:'arp.sequence', name:'Linked sequence', group:'Arpeggiator', kind:'candidate', byte:true, offset:0x8f9,
    note:'Nonzero codes 2, 5 and 8 occur in synced Sequence patches. The meaning of zero and the mapping to sequence buttons are unknown.'},
  choice('arp.sync', 'Clock sync', 'Arpeggiator', 0x8e8, offOn, 'Only the first block carries sync. It determines when the LFO 1 rate and delay time selectors represent clock divisions.'),
  choice('arp.range', 'Range', 'Arpeggiator', 0x8ea, {0:'1 octave', 12:'2 octaves', 24:'3 octaves', 36:'4 octaves'}, 'Four octave offsets next to the mode and on/off bytes. INIT stores zero. A 36-semitone offset covers four octaves.'),
  {id:'arp.swing', name:'Swing', group:'Arpeggiator', kind:'candidate', offset:0x8eb, byte:true, note:'Between range and mode. Only Swingers Arp and Shinjuku have a nonzero value. The five swing settings need separate saves.'},
  choice('arp.mode', 'Playback mode', 'Arpeggiator', 0x8ec, ['Up', 'Down', 'Up + down', 'Random', 'Sequence'], 'Five codes beside the on/off flag in manual order. INIT stores 0, RandomClunge 3 and Genetic Sequence 4.'),
  {...level('arp.tempo', 'Tempo', 'Arpeggiator', 0x4b96, 'The BPM estimate divides the stored word by 64. It requires matching copies and a value within the manual’s 30–300 BPM range. External clock can override it.', 19199),
    mirror:0x4c96,
    check:(raw,stored)=>raw===stored ? undefined : 'Tempo copy '+stored,
    context:(raw,view)=>raw>=1920 && raw===view.getUint16(0x4c96,true) ? '≈'+Number((raw/64).toFixed(1))+' BPM' : undefined},
];
export const groups = [...new Set(definitions.map(d => d.group))];
export const referenceURL = 'https://forum.udo-audio.com/t/patch-file-decoding/451';
