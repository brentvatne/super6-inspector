import {destinations, sources} from './desktop.ts';
import {chassis, hardwareDefs, fader, key, knob, lamp, lever, repeat} from './hardware.ts';
import type {Patch, Value} from './patch.ts';

export type Mode = 'panel' | 'shift' | 'mod';
export type PanelState = {mode:Mode; values:boolean; manual:boolean; route:number; showAmount?:boolean; resting?:boolean};
export const startPanel = ():PanelState => ({mode:'panel', values:false, manual:true, route:0});
export function routeLabels(p:Patch,index:number) {
  const route=p.amounts[index];
  const destination=route?.destination.replace('Filter ','VCF ').replace('envelope','ENV').replace(' amount','').replace('resonance','res');
  return {
    count:route?`Route ${index+1} / ${p.amounts.length}`:'Mod Assign',
    name:route?`${route.source.replace('Note number','Note')} → ${destination}`:'None',
  };
}
export function moveRoute(p:Patch, index:number, delta:number, match?:(a:Patch['amounts'][number])=>boolean) {
  for (let i=1; i<=p.amounts.length; i++) {
    const next = (index + i*delta + p.amounts.length) % p.amounts.length;
    if (!match || match(p.amounts[next]!)) return next;
  }
  return index;
}

// The white keys count outwards from 8 for negative amounts, the black keys from A for positive.
export function amountLights(raw:number) {
  const count = Math.min(8, Math.ceil(Math.abs(raw)/4096));
  return keys.map((_,i)=>raw<0 ? i>=8-count && i<8 : i>=8 && i<8+count);
}

type Amount=Patch['amounts'][number];
// A keyboard patch and a Desktop patch can give key 8 different meanings. The wheel has no numbered key.
const sourceKey=(a:Amount)=>a.offset<0xce0 ? (a.offset & 15)>>1 : -1;
export function selectRoute(p:Patch, index:number, end:'source'|'destination'|'target', name:string|number) {
  const route=p.amounts[index];
  const other=end==='source'?'destination':'source';
  const matches=(a:Amount)=>end==='target' ? targetOf(a.destination)===name :
    typeof name==='number' ? sourceKey(a)===name : a[end]===name;
  if(route && !matches(route)) {
    const pair=p.amounts.findIndex(a=>matches(a) && a[other]===route[other]);
    if(pair>=0) return pair;
  }
  return moveRoute(p,index,1,matches);
}

const routeTargets:Record<string,string> = {
  'LFO 1 rate':'lfo1.rate','LFO 1 delay':'lfo1.delay','LFO 1 pitch amount':'dds.lfo','Cross mod':'dds.cross','ENV 1 decay':'env1.decay','ENV 2 release':'env2.release',
  'Filter resonance':'filter.resonance','Delay time':'delay.time','Delay feedback':'delay.feedback','LR phase':'lfo1.phase',
  'DDS 2 tune':'dds2.tune','Delay level':'delay.level','ENV 1 attack':'env1.attack','ENV 1 attack hold':'env1.attack','ENV 1 sustain':'env1.sustain',
  'ENV 1 release':'env1.release','ENV 2 attack':'env2.attack','ENV 2 decay':'env2.decay','ENV 2 sustain':'env2.sustain','Filter cutoff':'filter.cutoff',
  'Filter envelope amount':'filter.env','Filter LFO 1 amount':'filter.lfo','Filter DDS 2 amount':'filter.dds2',
  'VCA level':'amp.level','VCA LFO 1 amount':'amp.lfo','LFO 2 rate':'lfo2.rate','LFO 2 delay':'lfo2.delay','PW / detune':'dds1.detune','Oscillator mix':'mix.balance',
};
export const targetOf = (destination:string) => routeTargets[destination];

// Physical INIT positions read from UDO's Desktop illustration, independent of stored words.
// Fader travel is 100 drawing units. Lever positions run from -1 (bottom) to +1.
export const sliders:[string,number,number,number][] = [
  ['lfo1.rate',250,226,.41],['lfo1.delay',300,226,0],['lfo1.phase',350,226,.5],
  ['dds.lfo',576,226,0],['dds.env',626,226,0],['dds1.detune',843,226,.46],
  ['dds.pwm',893,226,0],['dds.cross',1047,226,0],
  ['filter.cutoff',281,440,1],['filter.resonance',331,440,0],['filter.env',479,440,0],
  ['filter.lfo',529,440,0],['filter.dds2',579,440,0],['amp.level',737,440,.75],['amp.lfo',787,440,0],
  ['env1.attack',953,440,0],['env1.decay',1003,440,.54],['env1.sustain',1053,440,0],['env1.release',1103,440,0],
  ['env2.attack',1193,440,0],['env2.decay',1243,440,0],['env2.sustain',1293,440,1],['env2.release',1343,440,0],
  ['voice.glide',1446,440,0],
];
export const switches:[string,number,number,number][] = [
  ['lfo1.mode',436,271,-1],['dds.target',691,226,0],['dds1.super',766,226,-1],
  ['dds.pwmSource',955,226,-1],['dds2.mode',1436,272,-1],
  ['filter.hpf',206,398,-1],['filter.drive',206,485,-1],['filter.source',395,398,-1],
  ['filter.keytrack',395,485,-1],['amp.dynamics',652,398,-1],['amp.source',652,485,-1],
  ['env1.keytrack',866,398,-1],['env1.mode',866,485,-1],
];
export const rotaries:[string,number,number,number][] = [
  ['master',119,218,60],['lfo1.wave',442,185,-74],['dds1.wave',1172,185,-45],['dds2.wave',1313,185,-45],
  ['dds2.tune',1436,185,-10],['dds1.range',1172,276,-15],['dds2.range',1313,276,-15],
  ['mix.balance',122,441,-150],['lfo2.rate',203,732,60],['lfo2.delay',303,732,-150],
  ['arp.tempo',584,732,-43],['delay.level',1172,732,-150],['delay.time',1266,732,26],['delay.feedback',1359,732,0],
];
type ShiftHelp = [label:string, page:number, description:string];
export const shiftFunctions:Record<string,ShiftHelp> = {
  'lfo1.wave':['DDS 1 wave',59,'Turn the LFO 1 waveform selector one step with SHIFT held to copy the current DDS 1 wave, including a custom wave. Noise is excluded. Turn it again without SHIFT to return to the standard LFO shapes.'],
  'dds1.detune':['Drift',63,'Raise PW/DETUNE to introduce random variation in oscillator pitch, filters and envelopes. Small amounts add movement. High settings can push the oscillators far out of tune.'],
  'filter.cutoff':['HPF',41,'With the HPF switch at FIX, move FREQ to set the high-pass cutoff independently of the low-pass filter. Raise it to remove more bass.'],
  'env1.attack':['Attack hold',47,'Delays the start of ENV 1 by up to 10 seconds after a key press. At minimum the attack begins immediately.'],
  'env1.decay':['Decay hold',48,'Holds ENV 1 at its peak for up to 10 seconds before it decays toward sustain. At minimum decay starts as soon as the attack ends.'],
  'env2.decay':['Decay hold',52,'Holds ENV 2 at its peak for up to 10 seconds before it decays toward sustain. When ENV 2 controls the VCA, this extends the loudest part of the note.'],
  'voice.mode':['Unison size',93,'Chooses how voices stack in Unison. One or two LEDs select three or six binaural voices. Three, four or five LEDs spread six voices across an octave, an octave and a fifth, or a major chord.'],
  'arp.range':['Swing',94,'Shifts alternate steps of an arpeggio or sequence away from straight timing. No LEDs means straight timing. One through four LEDs indicate increasing swing.'],
  'arp.sync':['Ext clock',94,'Button 1 sends MIDI clock. Button 2 follows incoming clock and transport instead. Button 3 sends notes from the arp or sequencer with Local on. Button 4 controls how playback responds to MIDI Stop.'],
  'arp.hold':['Load',101,'Press SHIFT + HOLD to see the selected sequence. Buttons 1–8 recall sequences 1–8 and A–H recall 9–16.'],
  'arp.record':['Store',101,'Press SHIFT + SEQ REC, then hold a slot button for three seconds to save the current sequence. This replaces the sequence in that slot. The LEDs flash once when saved.'],
  'assign':['Clear',91,'In Mod Assign, SHIFT + MOD ASSIGN clears every routing. Select a source or destination first to clear only its connections.'],
  'amount':['Global tune',84,'Turn MOD AMOUNT clockwise to raise the pitch of the whole instrument or counterclockwise to lower it. The range is ±100 cents around A = 440 Hz. The LEDs above 1–8 and A–H show the offset.'],
};
export const globalFunctions:ShiftHelp[] = [
  ['MIDI CH',102,'Sets the MIDI channel the Desktop listens to. Buttons 1–8 select channels 1–8 and A–H select 9–16. The lit button shows the current channel.'],
  ['TX/RX E',103,'Button 1 sends control changes when you move panel controls. Button 2 accepts incoming 7-bit CC and 14-bit NRPN changes. Button 3 is the documented high-resolution transmit option, which varies by firmware.'],
  ['TX/RX P',103,'Button 1 sends MIDI Program Change when you recall a patch. Button 2 lets incoming Program Change messages recall patches stored on the synth.'],
  ['DUMP',103,'UDO reserves this button for future use. The manual describes no patch dump command.'],
  ['LOCAL',103,'Connects the panel to the internal sound engine. Turn Local off when a DAW echoes your movements back over MIDI to avoid applying each change twice.'],
  ['TUNE',104,'Starts automatic filter calibration. The LEDs light in sequence and go out when calibration finishes. To adjust concert pitch, use SHIFT + MOD AMOUNT.'],
  ['MPE',104,'Button 1 enables MIDI Polyphonic Expression for per-note control. Button 2 adds a threshold before aftertouch takes effect. Button 3 reduces sensitivity to Y-axis movement.'],
  ['TRNSP',104,'Turn MOD AMOUNT to transpose the whole instrument by up to 12 semitones in either direction. The numbered LEDs flash for downward shifts and the lettered LEDs for upward shifts.'],
];
const physicalNames:Record<string,string> = {
  'dds.lfo':'DDS LFO 1 amount','dds.target':'DDS destination','dds.pwmSource':'PWM source','dds2.mode':'DDS 2 mode',
  'amount':'Mod amount · switch LED display','assign':'Mod Assign','patch':'Patch','manual':'Desktop INIT setup diagram',
  'lfo1.mode':'LFO 1 mode','filter.source':'VCF envelope source','amp.dynamics':'VCA dynamics','amp.source':'VCA source',
  'env1.keytrack':'ENV 1 keytrack','master':'Master volume','lfo2.delay':'LFO 2 delay',
};
export const keys = ['1','2','3','4','5','6','7','8','A','B','C','D','E','F','G','H'];
export const keyX = (i:number) => (i<8?588:952) + (i%8)*42.35;
export const angles = [-75,-45,-15,15,45,75];
function badge(x:number,y:number,label:string,accent=false,limit=150) {
  const width=Math.max(34,label.length*8.8+13);
  return `<g pointer-events="none" transform="translate(${x} ${y}) scale(${Math.min(1,limit/width)} 1)"><rect x="${-width/2}" y="-11.5" width="${width}" height="23" rx="4" fill="${accent?'#a4310e':'#192028'}" stroke="#ffffff" stroke-width=".85"/>
    <text y="5" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#fff">${label}</text></g>`;
}
function button(x:number,y:number,w:number,h:number,label:string,action:string,art:string,id='') {
  const interactive=action?` role="button" tabindex="0" aria-label="${label}" data-action="${action}"`:'';
  return `<g data-part="${id}" transform="translate(${x} ${y})"${interactive}><title>${label}</title>${art}<rect class="hit" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" fill="transparent" rx="4"/></g>`;
}

type PanelData=Pick<Patch,'amounts'|'bank'|'slot'|'values'>;
function panelReading(v:Value) {
  if(v.raw===null) return 'N/A';
  if(v.estimate!==undefined) {
    if(v.definition.kind==='raw' && v.definition.legacy) return String(v.raw);
    const input=v.mirror!==undefined && v.definition.max ? Math.round(v.estimate*v.definition.max) : v.raw;
    return '~'+input;
  }
  if(v.mirror!==undefined) return 'Conflict';
  if(v.definition.kind==='candidate') return '?';
  return v.code!==undefined ? v.text.replace(/ octaves?$/, ' oct') : String(v.raw);
}
export const setup:PanelData={amounts:[],bank:null,slot:null,values:[]};

export function stage(p:PanelData,state:PanelState) {
  return `<div class="stage">${panelSvg(p,state)}</div>
    <div class="overview">
      <svg aria-hidden="true" viewBox="30 46 1514 947"><use href="#panel-art"/></svg>
      <input type="range" aria-label="Pan across the panel" min="0" value="0">
    </div>`;
}

export function panelSvg(p:PanelData,state:PanelState) {
  return `<svg class="instrument" viewBox="30 46 1514 947" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Super 6 Desktop">
    ${hardwareDefs}<g id="panel-art">${chassis}${lamp(200,144,false)}${lamp(442,226,false,4)}${lamp(913,516,false)}
    ${lamp(250,708,false)}${lamp(632,708,false)}${lamp(1305,708,false)}
    <g class="controls">${panelControls(p,state)}</g></g></svg>`;
}

export function panelControls(p:PanelData,state:PanelState) {
  const {mode,manual,values,resting}=state;
  const mod=mode==='mod', shifted=mode==='shift';
  const route=mod?p.amounts[state.route]:undefined;
  const selected=route && targetOf(route.destination);
  const meter=route && state.showAmount!==false ? amountLights(route.raw) : undefined;
  let overlay='', controls='', focus='';
  const params=new Map(p.values.map(v=>[v.definition.id,v]));
  const setting=(id:string)=>params.get(id)?.code??null;
  const split=params.get('mix.split');
  if(!manual && split && setting('dds2.mode')===1 && setting('dds2.range')) params.set('mix.balance',split);
  const hold=params.get('env1.hold');
  if(!manual && hold && route?.destination==='ENV 1 attack hold') params.set('env1.attack',hold);
  const panUnknown=(id:string)=>id==='lfo1.phase' && setting('voice.binaural')===0;
  const pitchConflict=params.get('lfo2.pitch')?.mirror!==undefined;
  const ddsOn=setting('lfo2.ddsOn');
  const level=(id:string)=>{
    if(panUnknown(id)) return null;
    const v=params.get(id);
    return v?.estimate??v?.normalized??null;
  };
  function part(id:string,x:number,y:number,w:number,h:number,art:string,action?:string) {
    const v=params.get(id);
    const name=v? v.definition.group+' '+v.definition.name : physicalNames[id]??id;
    const secondary=shifted?(id==='manual'?'Init':shiftFunctions[id]?.[0]):undefined;
    const routed=mod && p.amounts.some(a=>targetOf(a.destination)===id);
    const active=id===selected;

    const glow = active || secondary ? `<rect x="${1-w/2}" y="${-h/2}" width="${w-2}" height="${h}" rx="6" fill="#ff6726" fill-opacity=".16" stroke="#ff6328" stroke-width="3"/>`:'';
    const dot = routed && !active ? lamp(0,-h/2+4,true,4):'';
    const uncertainTarget=id==='lfo2.dds' && (pitchConflict || ddsOn===null);
    const enabled=params.get(id+'On');
    const status=enabled?.code===undefined ? '' : ' · '+enabled.text;
    const label = secondary || (v && !manual ? name+' · '+v.text+status+(id==='lfo2.dds' && pitchConflict?' · Pitch coefficients disagree':'') : name);
    const act = secondary && id!=='manual' ? 'shift:'+id : routed ? 'target:'+id : action??(v?'detail:'+v.definition.id:'');
    const node=button(x,y,w,h,label,act,glow+art+dot,id);
    if (secondary || active || routed || id==='shift' || id==='assign' || id==='amount') focus+=node;
    else controls+=node;
    if(secondary) {
      const short:Record<string,string>={'Attack hold':'AH','Decay hold':'DH','Ext clock':'EXT','Global tune':'Tune'};
      const dy=values && !manual && v && h<100 ? -h/2+6 : h/2-3;
      overlay+=badge(x,y+dy,short[secondary]??secondary,true,id==='voice.mode'?79:Math.max(w,51));
    }
    if(values && manual) {
      const slider=sliders.find(s=>s[0]===id);
      const position=slider?.[3];
      const label=position!==undefined ? (position===0?'Min':position===1?'Max':'≈'+Math.round(position*100)+'%') : undefined;
      if(label) overlay+=badge(x,y+(position!>.5?31:-31),label,false,46);
    }
    else if(values && v) {
      const unknown=panUnknown(id) || uncertainTarget;
      const reading=unknown?'?':id==='lfo2.dds' && !ddsOn?'Off':panelReading(v);
      const pos=level(id);
      const dy=h>100 ? (pos===null?0:pos>.5?31:-31) : h/2-6;
      overlay+=badge(x,y+dy,reading,unknown||v.confidence==='unknown',h>100?46:Math.min(w+6,75));
    }
  }
  for(const [id,x,y,init] of sliders) {
    const estimate=!manual && params.get(id)?.estimate!==undefined;
    const position=resting?0:manual?init:level(id);
    part(id,x,y,49,136,fader(position,['dds.cross','filter.cutoff','voice.glide'].includes(id),estimate));
  }
  for(const [id,x,y,init] of switches) {
    const code=setting(id);
    part(id,x,y,40,62,lever(resting?-1:manual?init:code===null?null:code-1));
  }
  for(const [id,x,y,init] of rotaries) {
    const code=setting(id), n=level(id);
    let angle=n===null?null:300*n-150;
    if(code!==null && id==='dds1.wave') angle=code<=16 || code>21?75:angles[code-17]??null;
    else if(code!==null && (id.endsWith('.wave') || id.endsWith('.range'))) angle=angles[code]??null;
    const minimum=id.endsWith('.wave') || id.endsWith('.range') ? angles[0]! : -150;
    const master=id==='master';
    const position=resting || (master && !p.values.length) ? minimum : manual || master ? init : angle;
    part(id,x,y,70,70,knob(position,master||id==='arp.tempo',false,!manual && params.get(id)?.estimate!==undefined));
  }
  const stack=(n:number,lit:number,x:number,step=16.7)=>repeat(n,i=>lamp(x,(i-(n-1)/2)*step,lit<0&&!manual?null:lit===i,5.1));
  const defaultOn=manual?true:null, defaultOff=manual?false:null;
  const toggle=(id:string,init=false)=>manual?init:setting(id)===null?null:setting(id)===1;
  const trigger=setting('lfo2.mode'), dds=setting('lfo2.dds'), range=setting('arp.range');
  part('lfo2.mode',122,733,46,66,key(manual || trigger===null?[defaultOn,defaultOn]:trigger===0?[false,false]:[true,null]));
  const ddsLights=manual || dds===null || ddsOn===null || pitchConflict ? [defaultOn,defaultOn] : [!!ddsOn && dds!==2,!!ddsOn && dds!==0];
  part('lfo2.dds',383,733,46,66,key(ddsLights));
  const lfoLight=(id:string)=>!manual && params.get(id)?.mirror!==undefined ? null : toggle(id+'On',true);
  part('lfo2.vcf',439,733,46,66,key([lfoLight('lfo2.vcf')]));
  part('lfo2.vca',497,733,46,66,key([lfoLight('lfo2.vca')]));
  part('arp.sync',676,733,46,66,key([toggle('arp.sync')]));
  part('arp.range',735,733,46,66,key([])+stack(4,manual?3:range===null?-1:3-range/12,34));
  part('arp.mode',821,733,46,66,key([])+stack(5,manual?0:setting('arp.mode')??-1,35));
  part('arp.on',926,733,46,66,key([toggle('arp.on')]));
  part('arp.hold',985,733,46,66,key([defaultOff],true));
  part('arp.record',1044,733,46,66,key([defaultOff])+stack(5,-1,35));
  const chorus=setting('chorus.mode');
  part('chorus.mode',1450,733,46,66,key(manual?[false,false]:chorus===null?[null,null]:[!!(chorus&1),!!(chorus&2)]));
  part('manual',122,893,46,66,key([manual]),shifted?'init':'manual');
  part('voice.mode',214,893,46,66,key([])+stack(5,manual?3:[3,0,1,2,4][setting('voice.mode')??-1]??-1,34));
  part('voice.binaural',327,893,46,66,key([toggle('voice.binaural',true)]));
  part('amount',439,893,72,72,knob(null,false,true),route?'amount':mod?'':'mode:mod');
  part('assign',521,893,46,66,key([mod]),'mode:mod');
  keys.forEach((label,i)=>{
    const matches=(a:Amount)=>i<8?sourceKey(a)===i:a.destination===destinations[i-8];
    const match=mod?p.amounts.find(matches):undefined;
    const name=i<8?(match?.source??sources[i]!):destinations[i-8]!;
    const active=mod ? !!route && matches(route) :
      !shifted && (i<8?p.slot===label:p.bank?.[0]===label);
    const available=!!match;
    const dark=i>=8;
    const x=keyX(i);
    const action=mod?(available?'pad:'+i:''):shifted?(dark?'global:'+i:''):'preset:'+i;
    const printed=shifted && dark?globalFunctions[i-8]![0]:undefined;
    const title=mod?name+(available?'':' · no decoded routes'):printed??(dark?'Bank ':'Patch ')+label;
    const marker=mod && available ? `<path d="M-12 21H12" stroke="${active?'#ff7138':dark?'#bac2ca':'#646f78'}" stroke-width="${active?4:2}"/>`:'';
    focus+=button(x,893,42,66,title,action,key([meter ? meter[i]! : active],dark)+marker);
    if(printed)overlay+=badge(x,937,printed,true,40);
  });
  part('patch',1314,893,46,66,key([!mod&&!shifted&&!manual]),mod?'mode:mod':'library');
  part('shift',1383,893,46,66,key([shifted],true),'mode:shift');
  part('wave',1449,893,46,66,key([false]),'waves');
  if(route && values) overlay+=badge(439,940,`${route.raw>0?'+':''}${route.raw}`,true);
  const shade=shifted || route || values ? '<rect x="46" y="56" width="1480" height="922" fill="#151c24" opacity=".23" pointer-events="none"/>':'';
  return `<g role="group" aria-label="${manual?'INIT manual reference':'saved patch'}">${controls}${shifted || route ? shade+focus : focus+shade}${overlay}</g>`;
}
