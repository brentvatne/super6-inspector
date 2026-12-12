export const desktopInit = {
  source: 'https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=18',
  recall: 'Hold SHIFT and press MANUAL to recall INIT. For Manual mode, match the physical controls to the diagram.',
  settings: [
    ['Oscillators', 'Both saw, both 16′, DDS 2 NORM, mixer fully DDS 1'],
    ['DDS modulator', 'BOTH, Super off, PW near centre, LFO 1, ENV 1, PWM and cross mod at minimum'],
    ['VCF', 'HPF, drive and keytrack off, frequency at maximum, all other sliders at minimum, ENV 1 selected'],
    ['VCA', 'Dynamics off, ENV 2 selected, level at 0 dB, LFO 1 at minimum'],
    ['ENV 1', 'Keytrack off, normal, decay near centre, attack, sustain and release at minimum'],
    ['ENV 2', 'Sustain at maximum, attack, decay and release at minimum'],
    ['LFO 1', 'Triangle, free, delay at minimum, LR phase near centre'],
    ['Voice', 'Poly 1, binaural on, portamento at minimum'],
    ['Arpeggiator', 'Off, Up, range 1, hold and sync off'],
    ['Effects', 'Delay level at minimum, feedback near centre, both chorus modes off'],
  ],
};

export const sources = ['DDS 2', 'LFO 2', 'ENV 1', 'Velocity', 'Aftertouch', 'Pedal/CV', 'Pitch bend', 'Note number'];
export const destinations = ['LFO 1 rate', 'Cross mod', 'ENV 1 decay', 'ENV 2 release', 'Filter resonance', 'Delay time', 'Delay feedback', 'LR phase'];
// Rows with identified destinations. Leave gaps for unresolved destinations.
const rows = new Map([
  ...destinations.map((name, row): [number,string] => [0x960 + row * 16, name]),
  [0x9e0,'LFO 1 rate'], [0xa00,'LR phase'], [0xa30,'PW / detune'], [0xa50,'Cross mod'], [0xae0,'DDS 2 tune'],
  [0xaf0,'Delay level'], [0xb00,'Delay time'], [0xb10,'Delay feedback'], [0xb30,'Oscillator mix'],
  [0xb60,'ENV 1 attack'], [0xb70,'ENV 1 decay'], [0xb80,'ENV 1 sustain'],
  [0xb90,'ENV 1 release'], [0xba0,'ENV 2 attack'], [0xbc0,'ENV 2 sustain'], [0xbd0,'ENV 2 release'],
  [0xbe0,'Filter cutoff'], [0xbf0,'Filter resonance'], [0xc00,'Filter envelope amount'],
  [0xc10,'Filter LFO 1 amount'], [0xc20,'Filter DDS 2 amount'], [0xc40,'VCA LFO 1 amount'],
  [0xc50,'ENV 1 attack hold?'], [0xc60,'LFO 2 rate'],
]);

export const matrixNote = 'Partial saved amounts on a relative scale. Desktop labels are inferred. A stored value does not establish an active route.';
export function savedAmounts(view: DataView, warnings: string[] = []) {
  const amounts: {offset: number; source: string; destination: string; raw: number; amount: number}[] = [];
  for (let row = 0x960; row < 0xce0; row += 16) {
    const destination = rows.get(row);
    sources.forEach((source, column) => {
      const offset = row + column * 2;
      const raw = view.getInt16(offset, true);
      if (!raw) return;
      if (destination) amounts.push({offset, source, destination, raw, amount: raw / 4096});
      else warnings.push(`Unmapped word in the modulation table at 0x${offset.toString(16).toUpperCase()} (raw ${raw}).`);
    });
  }
  return amounts;
}
