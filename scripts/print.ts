import {rotaries, sliders, switches, keys} from '../src/panel.ts';

// Draw a text-based scale when the optional local Desktop illustration is absent.
export function printedLegends() {
  let svg='<defs><g id="legends" fill="currentColor" font-family="Arial Narrow,Arial,sans-serif" text-anchor="middle" font-weight="600">';
  const text=(x:number,y:number,label:string,size=10,anchor='middle')=>{
    svg+=`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}">${label}</text>`;
  };
  const line=(x:number,y:number,x2:number,y2:number,color='currentColor',w=1)=>{
    svg+=`<path d="M${x} ${y}L${x2} ${y2}" stroke="${color}" stroke-width="${w}"/>`;
  };
  const section=(x:number,y:number,end:number,bottom:number,title:string)=>{
    text(x+7,y,title,14,'start');
    line(x+7,y+5,end-6,y+5,'#dd572c',2);
    line(x,y-13,x,bottom);
  };
  text(172,84,'R          OUTPUT          L',9);
  text(975,84,'AUDIO IN      SUSTAIN      CONTROL      MIDI THRU      OUT      IN      USB',9);
  section(180,118,535,326,'LFO 1');
  section(535,118,1101,326,'DDS MODULATOR');
  section(1101,118,1504,326,'OSCILLATORS');
  section(66,342,180,547,'MIXER');
  section(180,342,621,547,'VCF');
  section(621,342,830,547,'VCA');
  section(830,342,1390,547,'ENVELOPES');
  line(1394,332,1394,547);
  section(76,660,539,783,'LFO 2');
  section(539,660,1127,783,'ARPEGGIATOR / SEQUENCER');
  section(1127,660,1404,783,'DELAY');
  section(1404,660,1500,783,'CHORUS');
  section(179,820,368,963,'VOICE ASSIGN');
  line(368,807,368,963);
  text(1285,604,'U · D · O    SUPER 6',31);
  text(1172,145,'1',12);text(1313,145,'2',12);
  text(854,371,'1',12);text(1171,371,'2',12);
  text(766,151,'SUPER (DDS 1)',10);text(843,151,'DETUNE');text(893,151,'SWM');
  const labels=['RATE','DELAY','LR PHASE','LFO 1','ENV 1','PW','PWM','CROSS MOD','FREQ','RES','ENV','LFO 1','DDS 2','LEVEL','LFO 1','A','D','S','R','A','D','S','R','PORTAMENTO'];
  sliders.forEach(([id,x,y],i)=>{
    for(let n=-5;n<=5;n++)line(x-20,y+n*10,x+20,y+n*10,'currentColor',n%5?.65:1.4);
    text(x,y+82,labels[i]!,10);
    const alt:Record<string,string>={'lfo1.phase':'PAN','dds1.detune':'DRIFT','filter.cutoff':'HPF','env1.attack':'AH','env1.decay':'DH','env2.decay':'DH'};
    if(alt[id]) text(x,y+94,alt[id]!,8);
  });
  const modes=['RESET ONCE FREE','DDS2 BOTH DDS1','ON HALF OFF','ENV1 BOTH LFO1','SYNC X-FADE NORM','TRK FIX OFF','2 1 OFF','ENV2 1+2 ENV1','ON HALF OFF','ON HALF OFF','FIX2 FIX1 ENV2','ON HALF OFF','LOOP INV NORM'];
  switches.forEach(([,x,y],i)=>{
    modes[i]!.split(' ').forEach((label,j)=>text(x+15,y-13+j*16,label,8,'start'));
    const name=['MODE','','','','','HPF','DRIVE','','KEYTRACK','DYNAMICS','','KEYTRACK',''][i];
    if(name) text(x,y+38,name,9);
  });
  const pots=['MASTER VOLUME','WAVE','WAVE','WAVE','TUNE','RANGE','RANGE','MIX','RATE','DELAY','TEMPO','LEVEL','TIME','FEEDBACK'];
  rotaries.forEach(([id,x,y],i)=>{
    const steps:Record<string,string[]>={'lfo1.wave':['TRI','SQ','R','SAW','HF','TRK'],'dds1.wave':['SIN','SAW','SQ','TRI','N','ALT'],'dds2.wave':['SIN','SAW','SQ','TRI','N','PW'],'dds1.range':['64','32','16','8','4','2'],'dds2.range':['LFO','32','16','8','4','2']};
    const names=steps[id];
    const n=names?6:31;
    for(let k=0;k<n;k++){
      const a=(k/(n-1)-.5)*(names?150:300)*Math.PI/180;
      const dx=Math.sin(a),dy=-Math.cos(a);
      line(x+29*dx,y+29*dy,x+33*dx,y+33*dy);
      if(names) text(x+41*dx,y+41*dy+2,names[k]!,7);
    }
    text(x,y+43,pots[i]!,10);
  });
  const label=(x:number,top:string,bottom:string,y=732)=>{
    text(x,y-43,top);text(x,y+48,bottom,9);
  };
  label(122,'MW    AT','MODE');
  label(383,'I  DDS  II','');label(439,'VCF','DESTINATION');label(497,'VCA','');
  label(676,'SYNC','EXT CLK');label(735,'RANGE','SWING');label(821,'MODE','');
  label(926,'ON','');label(985,'HOLD','LOAD');label(1044,'SEQ REC','STORE');label(1450,'I      II','');
  label(122,'MANUAL','INIT',893);label(214,'','U. SIZE',893);
  label(439,'MOD AMOUNT','−             +',893);label(521,'MOD ASSIGN','CLEAR',893);
  label(1314,'PATCH','',893);label(1383,'','SHIFT',893);label(1449,'','WAVE',893);
  ['SOLO','LEGATO','UNISON','POLY 1','POLY 2'].forEach((s,i)=>text(258,863+i*16.7,s,8,'start'));
  ['UP','DOWN','U+D','RANDOM','SEQ'].forEach((s,i)=>text(864,702+i*16.7,s,8,'start'));
  ['STEP','SLIDE','ACCENT','REST','LENGTH'].forEach((s,i)=>text(1088,702+i*16.7,s,8,'start'));
  for(let i=0;i<4;i++)text(782,710+i*16.7,String(4-i),9);
  text(587,820,'−100%');text(935,820,'0%');text(1247,820,'+100%');
  keys.forEach((key,i)=>{
    const x=(i<8?588:952)+i%8*42.35;
    line(x-19,827,x+19,827,'currentColor',Math.abs(i-7.5)*.72);
    text(x,842,['DDS 2','LFO 2','ENV 1','VEL','AT','PED/CV','BEND','NOTE','LFO 1','X MOD','ENV-1D','ENV-2R','RES','DLY T','DLY FB','PHASE'][i]!,9);
    text(x,857,key);
    if(i>=8) text(x,941,['MIDI CH','TX/RX E','TX/RX P','DUMP','LOCAL','TUNE','MPE','TRNSP'][i-8]!,8);
    text(x,958,'W'+(i+1),9);
  });
  return svg+'</g></defs>';
}
