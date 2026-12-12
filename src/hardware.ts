import {transform, type Mechanism} from './motion.ts';

function moving(kind:Mechanism,position:number) {
  return `data-mechanism="${kind}" data-position="${position}" transform="${transform(kind,position)}"`;
}
// Coordinates share the Desktop print's 1578 × 1040 drawing space.
export const repeat = (n:number, draw:(i:number)=>string) => Array.from({length:n},(_,i)=>draw(i)).join('');
const gradient = (id:string, colors:string[], horizontal=false) =>
  `<linearGradient id="${id}" x2="${horizontal?1:0}" y2="${horizontal?0:1}">${colors.map((color,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join('')}</linearGradient>`;
const occlusion = (x:number,y:number,w:number,h:number) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="url(#occlusion)"/>`;
export const hardwareDefs = `<defs>
  ${gradient('steel',['#c7cfd6','#dbe1e6','#d3dae0','#cbd3da','#e0e6ec'])}
  ${gradient('rail',['#b9c1c9','#e7edf3','#e1e8f0','#dbe1e9','#cbd3db'])}
  ${gradient('inset',['#59626b','#505861','#545d64'])}
  ${gradient('rim',['#525962','#aab4bc','#fff','#e2e7ea','#bac5cc','#727c85','#414a51'],true)}
  ${gradient('disc',['#f5f9fa','#e3e9ed','#ced8df'])}
  ${gradient('shade',['#676f79','#505862','#343b44'])}
  ${gradient('lever',['#626973','#9ca3aa','#f7f6ef','#b2bac0','#63696c'],true)}
  ${gradient('cap',['#fbffff','#e9eff3','#cdd6dc','#f8fdff','#c0cad2','#919da7'])}
  ${gradient('darkcap',['#858e97','#616973','#4a525d','#747d86','#5b636d','#31373f'])}
  ${gradient('key',['#fff','#f3f7f9','#d9e1e7','#c8d1d9'])}
  ${gradient('black',['#47494b','#343638','#2d2e30','#1d1f22'])}
  ${gradient('slot',['#121518','#000','#303438'])}
  <radialGradient id="occlusion"><stop stop-opacity=".56"/><stop offset=".62" stop-opacity=".21"/><stop offset="1" stop-opacity="0"/></radialGradient>
  <radialGradient id="lens" cx=".36" cy=".24" r=".77"><stop stop-color="#71777c"/><stop offset=".35" stop-color="#282c30"/><stop offset="1" stop-color="#111317"/></radialGradient>
  <radialGradient id="burn"><stop stop-color="#fffaaf"/><stop offset=".4" stop-color="#ff7344"/><stop offset=".8" stop-color="#fc2819"/><stop offset="1" stop-color="#b1221b"/></radialGradient>
  <radialGradient id="aura"><stop stop-color="#ff3827" stop-opacity=".67"/><stop offset="1" stop-color="#ff331b" stop-opacity="0"/></radialGradient>
  <clipPath id="neg"><path d="M1105 128h134v197h-134z M1246 128h251v197h-251z M834 352h311v194h-311z M1152 352h232v194h-232z"/></clipPath>
  <clipPath id="face"><rect x="42" y="55" width="1488" height="923"/></clipPath>
  <pattern id="grain" width="83" height="79" patternUnits="userSpaceOnUse">
    ${repeat(230,i=>`<circle cx="${(i*47%83)}" cy="${(i*i*13%79)}" r=".62" fill="${i%2?'white':'black'}"/>`)}
  </pattern>
  <g id="knurl">${repeat(42,i=>`<path d="M0 -26.3V-23" stroke="#28303a" stroke-opacity=".29" stroke-width="1" transform="rotate(${i*360/42})"/>`)}</g>
</defs>`;

export const chassis = `<g class="chassis" aria-hidden="true">
  ${repeat(3,i=>`<rect x="32" y="${124+394*i}" width="1509" height="23" rx="5" fill="url(#slot)"/>`)}
  <rect x="39" y="48" width="1495" height="941" rx="6" fill="#616971"/>
  <rect x="40" y="51" width="1493" height="933" rx="4" fill="url(#steel)" stroke="#9ba6ac" stroke-width="3"/>
  <path d="M45 55H1527M45 980H1527" stroke="#f7fcff" stroke-width="4"/>
  <rect x="40" y="52" width="8" height="931" fill="url(#rim)"/><rect x="1525" y="52" width="8" height="931" fill="url(#rim)"/>
  <rect x="48" y="559" width="1477" height="73" fill="#273544" opacity=".25"/>
  <rect x="47" y="558" width="1479" height="68" fill="url(#rail)"/>
  <path d="M47 558H1526" stroke="white" stroke-opacity=".66" stroke-width="2"/>
  <path d="M47 626H1526" stroke="#5f6972" stroke-width="2"/>
  <g clip-path="url(#face)" color="#242b32" fill="#f0f5f7"><use href="#legends"/></g>
  <g clip-path="url(#neg)" color="#f0f3f6" fill="#515a62"><rect width="1530" height="970" fill="url(#inset)"/><use href="#legends"/></g>
  <rect x="48" y="55" width="1477" height="924" fill="url(#grain)" opacity=".046"/>
  <path d="M200 145H250V161" fill="none" stroke="#535e66"/>
  <text x="327" y="849" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="10" fill="#303940">BINAURAL</text>
</g>`;

export function lamp(x:number,y:number,on:boolean|null,r=5.6) {
  return `<g transform="translate(${x} ${y})"><circle r="${r+.9}" cy=".7" fill="#fff" opacity=".45"/>
    <circle r="${r}" fill="url(#lens)" stroke="#171b1e" stroke-width=".9"/>
    ${on===null?'<path d="M-3 0H3" stroke="#ebeef1" stroke-width="1.6"/>':on?`<g class="lit"><circle r="${r}" fill="url(#burn)" stroke="#ad2f1d" stroke-width=".9"/><circle r="${r*3.1}" fill="url(#aura)"/><circle r="${r*.35}" fill="#ffbf73"/></g>`:''}</g>`;
}

const estimateMark = '<path d="M-5 -2q2.5 -2 5 0t5 0M-5 2q2.5 -2 5 0t5 0" fill="none" stroke="#9d3714" stroke-width="1.9" stroke-linecap="round"/>';
export function knob(angle:number|null, dark=false, encoder=false, estimate=false) {
  return `${occlusion(-6,8,43,39)}
  <circle cy="3" r="27" fill="#262b30" opacity=".8"/>
  <circle r="27" fill="url(#rim)" stroke="#59616a"/>
  <use href="#knurl"/>
  <circle cy="-2" r="23.8" fill="url(#${dark?'shade':'disc'})" stroke="${dark?'#252b31':'#9da8b0'}" stroke-width="1.4"/>
  <path d="M-21 -11Q-7 -35 17 -17" fill="none" stroke="#fff" stroke-opacity=".52" stroke-width="1.4"/>
  ${angle===null ? (encoder?'':unknown()) : `<path d="M0 -25V-11" ${moving('knob',angle)} stroke="${dark?'white':'#23292f'}" stroke-width="3.5" stroke-linecap="round"/>${estimate?estimateMark:''}`}`;
}
const unknown = () => '<g class="unknown"><circle r="8.5" fill="#555e66"/><path d="M-4 0H4" stroke="#eff3f5" stroke-width="2"/></g>';
export function fader(level:number|null, dark:boolean, estimate=false) {
  return `<rect x="-4.3" y="-64" width="8.6" height="130" rx="3" fill="#fcffff" opacity=".45"/>
    <rect x="-3.7" y="-64" width="7.4" height="128" rx="2.4" fill="url(#slot)" stroke="#53585c"/>
    ${level===null?unknown():`<g ${moving('fader',50-level*100)}>
    ${occlusion(-4,6,37,24)}
    <rect x="-23" y="-10" width="46" height="26" rx="2" fill="#303940" opacity=".68"/>
    <rect x="-22.5" y="-13" width="45" height="26" rx="2" fill="url(#${dark?'darkcap':'cap'})" stroke="${dark?'#3b444c':'#818b93'}" stroke-width=".9"/>
    <path d="M-21 -12H21 M-21 4H21" stroke="white" stroke-opacity=".65"/>
    <path d="M-22 0H-9M9 0H22" stroke="${dark?'#f5f9fc':'#28313a'}" stroke-linecap="round" stroke-width="3.5"/>
    ${estimate?estimateMark:''}</g>`}`;
}

export function lever(position:number|null) {
  return `<rect x="-11" y="-23" width="22" height="48" rx="11" fill="#f1f5f9" opacity=".55"/>
  <rect x="-11" y="-24" width="22" height="48" rx="11" fill="url(#slot)" stroke="#54595f"/>
  ${position===null ? unknown() : `<rect x="-8" y="-5" width="16" height="28" rx="5" fill="url(#lever)" transform="scale(1 ${-position})"/>
  <g ${moving('lever',position)}>
  <circle r="8.8" fill="#c5cbd0" stroke="#f0f3f4"/>
  <circle r="7.6" fill="#b0b7bc" stroke="#919aa0"/></g>`}`;
}

export function key(lights:(boolean|null)[],black=false) {
  return `<rect x="-22" y="-30" width="44" height="64" rx="2" fill="#0e1114" stroke="#6b7378"/>
    <rect x="-20" y="-29" width="40" height="57" rx="2" fill="url(#${black?'black':'key'})"/>
    <path d="M-20 -6H20V27Q20 30 17 30H-17Q-20 30 -20 27Z" fill="url(#${black?'black':'key'})" stroke="${black?'#121416':'#869098'}"/>
    <path d="M-19 -4H19" stroke="${black?'#545657':'white'}" stroke-width="2"/>
    ${lights.map((on,i)=>lamp((i-(lights.length-1)/2)*16,-17,on)).join('')}`;
}
