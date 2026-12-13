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
// The fixed A–H destinations also have direct assignment rows.
const rows = new Map<number,[destination:string, base?:number]>([
  [0x9e0,['LFO 1 rate',0x11a]], [0x9f0,['LFO 1 delay',0x11c]], [0xa00,['LR phase',0x120]],
  [0xa10,['LFO 1 pitch amount',0xe8]], [0xa30,['PW / detune',0xca]], [0xa50,['Cross mod',0x134]],
  [0xae0,['DDS 2 tune']], [0xaf0,['Delay level',0x4b80]], [0xb00,['Delay time',0x4b82]],
  [0xb10,['Delay feedback',0x4b84]], [0xb30,['Oscillator mix',0x13e]],
  [0xb60,['ENV 1 attack',0x10c]], [0xb70,['ENV 1 decay',0x10e]],
  [0xb80,['ENV 1 sustain',0x112]], [0xb90,['ENV 1 release',0x114]],
  [0xba0,['ENV 2 attack',0xee]], [0xbb0,['ENV 2 decay',0xf0]],
  [0xbc0,['ENV 2 sustain',0xf4]], [0xbd0,['ENV 2 release',0xf6]],
  [0xbe0,['Filter cutoff',0xc4]], [0xbf0,['Filter resonance',0xe0]],
  [0xc00,['Filter envelope amount',0xc8]], [0xc10,['Filter LFO 1 amount',0xf8]],
  [0xc20,['Filter DDS 2 amount',0x13c]], [0xc30,['VCA level',0xc6]],
  [0xc40,['VCA LFO 1 amount',0x108]], [0xc50,['ENV 1 attack hold',0x116]],
  [0xc60,['LFO 2 rate',0x124]], [0xc70,['LFO 2 delay',0x126]],
]);
const fixedRows = [0x9e0,0xa50,0xb70,0xbd0,0xbf0,0xb00,0xb10,0xa00];
export const destinations = fixedRows.map(row=>rows.get(row)![0]);
for(const [i,row] of fixedRows.entries()) rows.set(0x960+16*i,rows.get(row)!);

// Effects have one shared coefficient. Other assignments must agree across all six voices.
function matchesCoefficient(view:DataView, row:number, raw:number, source:number) {
  const base=rows.get(row)?.[1];
  if (base===undefined) return false;
  let expected=raw;
  if (base===0x4b82) expected=Math.trunc(raw*Math.abs(raw)/32768);
  if (row===0xa30 || row===0xa10 || row===0xc60 || (row===0x9e0 && source===5)) expected=raw>>1;
  if (row===0xc30) expected=Math.floor(3*raw/100);
  if (!expected) return false;
  if (base>=0x4b80) return view.getInt16(base+32*source,true)===expected;
  for (let i=0;i<6;i++) {
    const a=base+128*source+3200*i;
    if (view.getInt16(a,true)!==expected) return false;
    if ((base===0xc4 || base===0xc6 || base===0xc8 || base===0xca) && view.getInt16(a+16,true)!==expected) return false;
  }
  return true;
}
function source8(view:DataView, row:number, raw:number) {
  const bend=matchesCoefficient(view,row,raw,6), note=matchesCoefficient(view,row,raw,14);
  return bend===note ? 'Source 8' : bend ? 'Bend right' : 'Note number';
}

export const matrixNote = 'Amounts use a relative scale. Source 8 can be right bend (keyboard) or note number (Desktop). Its label follows the saved coefficients where they distinguish the two. A saved amount does not establish an active route.';
export function savedAmounts(view: DataView, warnings: string[] = []) {
  const amounts: {offset: number; source: string; destination: string; raw: number; amount: number}[] = [];
  for (let row = 0x960; row < 0xce0; row += 16) {
    const destination = rows.get(row)?.[0];
    sources.forEach((label, column) => {
      const offset = row + column * 2;
      const raw = view.getInt16(offset, true);
      if (!raw) return;
      // Only one example of ENV 1 → DDS LFO depth, so require its independent coefficient.
      if (!destination || (row===0xa10 && (column!==2 || !matchesCoefficient(view,row,raw,12)))) {
        warnings.push(`Unmapped word in the modulation table at 0x${offset.toString(16).toUpperCase()} (raw ${raw}).`);
        return;
      }
      const source=column===7 ? source8(view,row,raw) : label;
      const other = amounts.find(a => ((a.offset & 15) >> 1) === column && a.destination === destination);
      if (other && other.raw !== raw) {
        warnings.push(`${source} → ${destination} has two saved amounts, ${other.raw} at 0x${other.offset.toString(16).toUpperCase()} and ${raw} at 0x${offset.toString(16).toUpperCase()}. Recall priority is unknown.`);
      }
      amounts.push({offset, source, destination, raw, amount: raw / 4096});
    });
  }
  // Each 4-byte entry follows the direct assignment rows. Only the second word has a known source.
  for(let offset=0x8d80;offset<view.byteLength;offset+=2) {
    const raw=view.getInt16(offset,true);
    if (!raw) continue;
    const row=0x9e0+16*((offset-0x8d80)>>2);
    const destination=rows.get(row)?.[0];
    if ((offset&2) && destination && matchesCoefficient(view,row,raw,5)) {
      amounts.push({offset,source:'Mod wheel',destination,raw,amount:raw/4096});
    } else {
      warnings.push(`Unidentified extension word at 0x${offset.toString(16).toUpperCase()} (raw ${raw}).`);
    }
  }
  return amounts;
}
