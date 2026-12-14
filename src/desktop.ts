import {panelCoefficient, tuneDelta} from './schema.ts';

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
const rows = new Map<number,[destination:string, base:number]>([
  [0x9e0,['LFO 1 rate',0x11a]], [0x9f0,['LFO 1 delay',0x11c]], [0xa00,['LR phase',0x120]],
  [0xa10,['LFO 1 pitch amount',0xe8]], [0xa30,['PW / detune',0xca]], [0xa50,['Cross mod',0x134]],
  [0xae0,['DDS 2 tune',0xc2]], [0xaf0,['Delay level',0x4b80]], [0xb00,['Delay time',0x4b82]],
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

const lanes=[13,10,12,1,4,3,7,6,5];
type Amount = {
  offset:number; source:string; destination:string; raw:number; amount:number;
  coefficient:number|null; match:'assignment'|'panel'|'other'|'unknown'; otherOffset?:number;
};

function expectedCoefficient(view:DataView, row:number, column:number, raw:number) {
  if (((row===0x9b0 || row===0xb00) && column!==2) || (row===0x980 && column===4)
      || ((row===0x970 || row===0x9a0) && column===3)) return Math.trunc(raw*Math.abs(raw)/32768);
  if (row===0xae0) return Math.floor(tuneDelta(raw,view));
  if (row===0xa30 && column===4 && [1,2,3,4,5].some(i=>view.getUint32(0x84+3200*i,true)===2)) return (raw>>9)<<8;
  if (row===0xc30) return Math.floor(3*raw/100);
  if (row===0x960 && column===4) return raw>>2;
  if (row===0xa10 || row===0xa30 || row===0xc60 || (row===0x960 && (column===1 || column===5))
      || (row===0x9e0 && view.getUint32(36,true)>=7)) return raw>>1;
  return raw;
}

// Effects have one shared coefficient. Require agreement across every other copy.
function storedCoefficient(view:DataView, base:number, lane:number) {
  if (base>=0x4b80) return view.getInt16(base+32*lane,true);
  const start=base+128*lane, value=view.getInt16(start,true);
  const paired=base>=0xc2 && base<=0xca;
  for (let i=0;i<6;i++) {
    const a=start+3200*i;
    if (view.getInt16(a,true)!==value || (paired && view.getInt16(a+16,true)!==value)) return null;
  }
  return value;
}

function readAmount(view:DataView, row:number, column:number, offset:number, raw:number):Amount|undefined {
  const target=rows.get(row);
  if (!target) return;
  const [destination,base]=target;
  const expected=expectedCoefficient(view,row,column,raw);
  let source=column===8 ? 'Mod wheel' : sources[column]!;
  let coefficient=storedCoefficient(view,base,lanes[column]!);
  if (column===7) {
    const note=storedCoefficient(view,base,14);
    const bendMatches=coefficient===expected, noteMatches=note===expected;
    if (!expected || bendMatches===noteMatches) {
      source='Source 8';
      if (note!==coefficient) coefficient=null;
    } else if (noteMatches) coefficient=note;
    else source='Bend right';
  }
  // Require a nonzero match for the extension and the sparsely observed pitch-depth row.
  if (row===0xa10 && column!==2 && column!==3) return;
  if ((row===0xa10 || column===8) && (!expected || coefficient!==expected)) return;
  const match=coefficient===expected ? 'assignment' : coefficient===panelCoefficient(offset,view) ? 'panel' : 'unknown';
  return {offset,source,destination,raw,amount:raw/4096,coefficient,match};
}

export function coefficientNote(a:Amount) {
  if (a.match==='other') return 'Coefficient matches 0x'+a.otherOffset!.toString(16).toUpperCase();
  if (a.match==='panel') return 'Coefficient matches panel depth';
  if (a.match==='unknown') return 'Coefficient unconfirmed';
  if (a.coefficient===0) return 'Rounds to zero';
  if (a.source==='Source 8') return 'Both sources match';
  return '';
}

export function matrixNote(amounts:Amount[]) {
  let note='Amounts use a relative scale. Unmarked amounts match their saved coefficients. Active routing is unverified.';
  if (amounts.some(a=>a.source==='Source 8')) note+=' Source 8 could be right bend or note number.';
  if (amounts.some(a=>a.source==='Pedal/CV')) note+=' In RBN-1 ribbon mode on firmware 1.6, a Pedal/CV assignment disconnects the ribbon from intelligent pitch.';
  return note;
}
export function savedAmounts(view: DataView, warnings: string[] = []) {
  const amounts: Amount[] = [];
  for (let row = 0x960; row < 0xce0; row += 16) {
    sources.forEach((_, column) => {
      const offset = row + column * 2;
      const raw = view.getInt16(offset, true);
      if (!raw) return;
      const current=readAmount(view,row,column,offset,raw);
      if (!current) {
        warnings.push(`Unmapped word in the modulation table at 0x${offset.toString(16).toUpperCase()} (raw ${raw}).`);
        return;
      }
      const {source,destination}=current;
      const other = amounts.find(a => ((a.offset & 15) >> 1) === column && a.destination === destination);
      if (other && other.raw !== raw) {
        const [matched,unmatched]=current.match==='assignment' ? [current,other] : [other,current];
        let evidence='';
        if (matched.match==='assignment' && unmatched.match==='unknown' && matched.source===unmatched.source && matched.coefficient===unmatched.coefficient) {
          unmatched.match='other';
          unmatched.otherOffset=matched.offset;
          evidence=` The stored coefficient matches 0x${matched.offset.toString(16).toUpperCase()}.`;
        }
        warnings.push(`${source} → ${destination} has two saved amounts, ${other.raw} at 0x${other.offset.toString(16).toUpperCase()} and ${raw} at 0x${offset.toString(16).toUpperCase()}.${evidence} Recall priority is unknown.`);
      }
      amounts.push(current);
    });
  }
  // Each 4-byte entry follows the direct assignment rows. Only the second word has a known source.
  for(let offset=0x8d80;offset<view.byteLength;offset+=2) {
    const raw=view.getInt16(offset,true);
    if (!raw) continue;
    const row=0x9e0+16*((offset-0x8d80)>>2);
    const current=(offset&2) && readAmount(view,row,8,offset,raw);
    if (current) {
      amounts.push(current);
    } else {
      warnings.push(`Unidentified extension word at 0x${offset.toString(16).toUpperCase()} (raw ${raw}).`);
    }
  }
  return amounts;
}
