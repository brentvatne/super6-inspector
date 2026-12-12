import {angles, keyX, keys, rotaries, sliders, switches} from '../src/panel.ts';

// Screen printing in the same coordinates as the controls. The chassis supplies
// currentColor separately for the metal face and the dark inset panels.
export function printedLegends() {
  const ink='currentColor', light='#e3e9ee', dark='#242b32';
  let svg='<defs><g id="legends" fill="currentColor" font-family="Arial,Helvetica,sans-serif" text-anchor="middle">';
  const text=(x:number,y:number,label:string,size=11,scale=.72,color=ink,weight=500,anchor='middle')=>{
    svg+=`<text transform="translate(${x} ${y}) scale(${scale} 1)" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${label}</text>`;
  };
  const small=(x:number,y:number,label:string)=>text(x,y,label,8.5,.77);
  const path=(d:string,w=.8,color=ink)=>{
    svg+=`<path d="${d}" stroke="${color}" stroke-width="${w}" fill="none"/>`;
  };
  const box=(x:number,y:number,width:number,height:number,fill='none')=>{
    svg+=`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" stroke="${fill==='none'?ink:fill}" stroke-width=".7"/>`;
  };
  const tag=(x:number,y:number,label:string,width=43,reverse=false)=>{
    box(x-width/2,y-9,width,11,reverse?light:dark);
    text(x,y,label,10.5,.72,reverse?dark:light);
  };
  const outline=(x:number,y:number,label:string,width:number)=>{
    box(x-width/2,y-7,width,9);
    small(x,y,label);
  };
  const section=(x:number,y:number,end:number,bottom:number,title:string)=>{
    text(x+7,y,title,14,1,ink,600,'start');
    path(`M${x+7} ${y+5}H${end-6}`,2.2,'#dc592f');
    path(`M${x} ${y-13}V${bottom}`,1.2);
  };

  // Rear jacks and power
  path('M111 85v-4a4 4 0 0 1 8 0v4M110 81v4m10-4v4M1447 75v7m-3-5a5 5 0 1 0 6 0',1.2);
  path('M168 86H282 M862 86H990 M1004 86H1189');
  small(188,84,'R'); small(261,84,'L'); small(225,95,'OUTPUT');
  small(816,84,'AUDIO IN'); small(890,84,'SUSTAIN'); small(963,84,'CONTROL'); small(926,95,'PEDALS');
  small(1029,84,'THRU'); small(1097,84,'OUT'); small(1163,84,'IN'); small(1097,95,'MIDI'); small(1237,84,'USB');

  section(180,118,535,326,'LFO 1');
  section(535,118,1101,326,'DDS MODULATOR');
  section(1101,118,1509,326,'OSCILLATORS');
  section(66,342,180,547,'MIXER');
  section(180,342,621,547,'VCF');
  section(621,342,830,547,'VCA');
  section(830,342,1394,547,'ENVELOPES');
  section(76,660,539,783,'LFO2');
  section(539,660,1127,783,'ARPEGGIATOR / SEQUENCER');
  section(1127,660,1404,783,'DELAY');
  section(1404,660,1495,783,'CHORUS');
  section(179,820,368,963,'VOICE ASSIGN');
  path('M1504 105V326M1394 329V547M1495 647V783M368 807V963',1.2);
  path('M1037 579V605M1296 579V605',.6,'#747e85');
  text(1003,599,'U·D·O',18,.92,ink,900);
  text(1167,604,'SUPER 6',34,1.55,ink,900);
  text(1402,591,'12 VOICE POLYPHONIC BINAURAL ANALOG-HYBRID',7.8,.94);
  text(1402,600,'SYNTHESIZER WITH SUPER-WAVE TECHNOLOGY',7.8,.94);
  for(const [x,y,w,h,n] of [[1106,129,132,195,1],[1247,129,249,195,2],[835,353,309,192,1],[1153,353,230,192,2]] as const) {
    box(x,y,w,h);
    box(x+3,y+3,16,16);
    text(x+11,y+16,String(n),14,1);
  }

  // Shared fader scales. Each group has twelve divisions between the end stops.
  const scale=(x:number,y:number,width:number,labels=true)=>{
    for(let i=-6;i<=6;i++){
      const major=i%3===0;
      const edge=x+(major?0:5);
      path(`M${edge} ${y+i*50/6}H${2*x+width-edge}`,major?1.05:.6);
    }
    if(labels) for(const mark of [x+2,x+width-2]){
      small(mark,y-54,'10');small(mark,y-3,'5');small(mark,y+59,'0');
    }
  };
  scale(218,226,164,false);
  outline(213,163,'20kHz',25);small(213,173,'50Hz');
  small(213,285,'0.05Hz');outline(213,295,'20Hz',25);
  small(282,173,'10s');small(332,173,'2π');small(282,285,'0');small(332,285,'0');
  scale(544,226,114);scale(811,226,114);scale(1015,226,64);
  scale(249,440,114);scale(447,440,164);scale(1414,440,64);
  scale(705,440,114,false);
  small(709,386,'4dB');small(709,411,'0dB');small(709,499,'−∞');
  small(817,386,'10');small(817,437,'5');small(817,499,'0');
  for(const left of [921,1161]) {
    scale(left,440,205,false);
    for(let i=0;i<4;i++){
      small(left+5+i*53,386,i===2?'10':'10s');
      small(left+5+i*53,499,i===2?'0':'1ms');
    }
  }
  const labels=['RATE','DELAY','LR PHASE','LFO','ENV 1','PW','PWM','CROSS MOD','FREQ','RES','ENV','LFO 1','DDS 2','ENV','LFO 1','A','D','S','R','A','D','S','R','PORTAMENTO'];
  sliders.forEach(([,x,y],i)=>text(x,y+82,labels[i]!));
  text(740,534,'LEVEL');
  box(328,313,44,11);text(350,322,'PAN');
  tag(843,322,'DRIFT');tag(281,534,'HPF');
  tag(953,538,'AH',43,true);tag(1003,538,'DH',43,true);tag(1243,538,'DH',43,true);
  box(723,138,225,13);
  text(766,149,'SUPER (DDS 1)');text(843,149,'DETUNE');text(893,149,'SWM');
  path('M766 151V202M588 305H609M643 305H691V257l-4 6m4-6 4 6M955 250V305H909l6-4m-6 4 6 4');
  path('M233 378V358H281V371l-4-6m4 6 4-6M395 374V358H479V371l-4-6m4 6 4-6M652 511V526H718l-6-4m6 4-6 4');
  outline(233,385,'TRK',18);
  const modes=[
    ['RESET','ONCE','FREE'],['DDS 2','BOTH','DDS 1'],['ON','1/2','OFF'],['ENV 1','BOTH','LFO 1'],['SYNC','X-FADE','NORM'],
    ['','FIX','OFF'],['2','1','OFF'],['ENV 2','1 + 2','ENV 1'],['ON','1/2','OFF'],['ON','1/2','OFF'],['','','ENV 2'],['ON','1/2','OFF'],['LOOP','',''],
  ];
  switches.forEach(([,x,y],i)=>{
    modes[i]!.forEach((label,j)=>{
      if(label) text(x+15,y-14+j*17,label,8.5,.75,ink,500,'start');
    });
    const name=['MODE','','','','','HPF','DRIVE','','KEYTRACK','DYNAMICS','','KEYTRACK',''][i];
    if(name) text(x,y+39,name);
  });
  box(1450,268,29,9);
  path('M672 473v-6h7l4 6M672 490v-6h10v6M886 482l4 8 2-4h7l2-4M886 505l4-8 2 4h7l2 4',1);
  path('M484 158H496V170M496 180V249M496 258V266M496 275V283');
  outline(496,255,'DDS 2',27);outline(496,272,'DDS 1',27);outline(496,289,'NORM',27);
  path('M1262 265V226H1307M1319 226H1362V271H1380M1362 254H1380');
  for(const [y,label] of [[257,'AUDIO IN'],[274,'SUB OSC']] as const) {
    box(1379,y-7,36,9,light);text(1397,y,label,8.5,.75,dark);
  }

  // The six selector positions use a different sweep from continuous pots.
  const glyphs:Record<string,string>={
    sine:'M-5 0q2.5-8 5 0t5 0', saw:'M-5 3L5-3V3', square:'M-5 1V-3H0V3H5V-1',
    triangle:'M-5 3L0-4 5 3', noise:'M-5 1l1-4 2 5 1-6 2 8 2-7 2 4',
    custom:'M-8 0l6-5 10 5-6 5zM-5-2l10 5M-3 3l6-6', pulse:'M-5 3V-3H-3V3H3V-3H5V3',
  };
  const shapes=['sine','saw','square','triangle','noise'];
  const selectors:Record<string,string[]>={
    'dds1.wave':[...shapes,'custom'],'dds2.wave':[...shapes,'pulse'],
    'lfo1.wave':['triangle','square','RND','saw','HF','HF TRK'],
    'dds1.range':['64','32','16','8','4','2'],'dds2.range':['LFO','32','16','8','4','2'],
  };
  const names=['MASTER VOLUME','','','','TUNE','','','MIX','RATE','DELAY','TEMPO','LEVEL','TIME','FEEDBACK'];
  const limits:Record<string,string[]>={
    master:['0','+4dB'],'mix.balance':['DDS 1','DDS 2'],'lfo2.rate':['0.05Hz','50Hz'],'lfo2.delay':['0','5s'],
    'arp.tempo':['30','300BPM'],'delay.level':['0','10'],'delay.time':['1ms','1s'],'delay.feedback':['0','10'],
  };
  rotaries.forEach(([id,x,y],i)=>{
    svg+=`<g transform="translate(${x} ${y})">`;
    const point=(angle:number,r:number)=>{
      const rad=angle*Math.PI/180;
      return [Number((r*Math.sin(rad)).toFixed(2)),Number((-r*Math.cos(rad)).toFixed(2))] as const;
    };
    const options=selectors[id];
    if(options){
      angles.forEach((angle,n)=>{
        path(`M${point(angle-13,34)}A34 34 0 0 1 ${point(angle+13,34)}`);
        const label=options[n]!;
        const [dx,dy]=point(angle,label==='HF TRK'?54:42);
        if(glyphs[label]) {
          svg+=`<g transform="translate(${dx} ${dy})">`;
          path(glyphs[label]!,1);svg+='</g>';
        } else if(label.startsWith('HF')) outline(dx,dy+3,label,n===4?13:30);
        else if(label==='LFO') {
          box(dx-19,dy-4,18,9,light);text(dx-10,dy+3,label,8,.75,dark);
        } else small(dx,dy+3,label);
      });
    } else {
      const tune=id==='dds2.tune';
      path('M-17 29.45A34 34 0 1 1 17 29.45');
      const divisions=tune?24:36;
      for(let n=0;n<=divisions;n++){
        const angle=300*n/divisions-150;
        const major=tune?n%2===0:n%6===0;
        path(`M${point(angle,29)}L${point(angle,major?35:32)}`,major?1:.65);
        if(tune && major){
          const [dx,dy]=point(angle,42);
          small(dx,dy+3,(n>12?'+':'')+String(n/2-6));
        }
      }
      const ends=limits[id];
      if(ends) {
        const offset=id==='mix.balance' || id==='arp.tempo' || id==='lfo2.rate'?31:25;
        small(-offset,36,ends[0]!);small(offset,36,ends[1]!);
      }
    }
    if(names[i]) text(0,46,names[i]!);
    svg+='</g>';
  });
  path('M145 203l5-3',1.6);small(156,202,'0dB');
  outline(122,392,'50/50',24);small(122,403,'1+2');
  outline(90,491,'KB L',19);outline(154,491,'KB R',19);
  box(80,496,84,10);box(80,496,10,10,dark);text(85,504,'×',11,1,light);
  small(100,504,'FADE');small(143,504,'SPLIT POINT');

  text(111,688,'MW');text(135,688,'AT');text(122,780,'MODE');
  text(383,688,'I  DDS  II');text(439,688,'VCF');text(497,688,'VCA');
  text(439,780,'DESTINATION');path('M352 776H403M475 776H525M439 850V785l-4 6m4-6 4 6');
  text(676,688,'SYNC');text(735,688,'RANGE');text(821,688,'MODE');
  text(926,688,'ON');text(985,688,'HOLD');text(1044,688,'SEQ REC');box(1019,682,4,4,ink);
  text(1441,688,'I');text(1459,688,'II');
  tag(676,780,'EXT CLK');tag(735,780,'SWING');tag(985,780,'LOAD');tag(1044,780,'STORE');
  box(85,825,74,127);text(122,850,'MANUAL');tag(122,940,'INIT');tag(214,940,'U. SIZE');tag(521,940,'CLEAR');
  path('M400 907l8 13-8-3m8 3 1-8M478 907l-8 13 8-3m-8 3-1-8');
  text(413,930,'−',13,1);text(465,930,'+',13,1);
  const stack=(x:number,y:number,items:string[])=>items.forEach((s,i)=>{
    text(x,y+i*16.7,s,8.5,.72,ink,500,'start');
  });
  stack(259,863,['SOLO','LEGATO','UNISON','POLY 1','POLY 2']);
  stack(867,703,['UP','DOWN','U+D','RANDOM','SEQ']);
  stack(1089,703,['STEP','SLIDE','ACCENT','REST','LENGTH']);
  stack(780,711,['4','3','2','1']);

  box(389,806,883,13,dark);text(439,817,'MOD AMOUNT',11,.72,light);
  text(918,817,'0%',10,.77,light);
  box(483,823,789,13);text(521,834,'MOD ASSIGN');
  box(568,840,768,13);text(1314,851,'PATCH');
  box(928,929,479,13,dark);text(1383,940,'SHIFT',11,.72,light);
  box(568,946,926,13);text(1449,957,'WAVE');
  path('M521 836V856M1449 927V946');
  const matrix=['DDS 2','LFO 2','ENV 1','VEL','A.T.','PED/CV','BEND','NOTE','LFO 1','X MOD','ENV-1D','ENV-2R','RES','DLY TIME','DLY FB','LFO1 Φ'];
  const settings=['MIDI CH','TX/RX E','TX/RX P','DUMP','LOCAL','TUNE','MPE','TRNSP'];
  keys.forEach((key,i)=>{
    const x=keyX(i);
    const height=1+Math.abs(i-7.5);
    box(x-19.5,817-height,39,height,light);
    if(i===0 || i===15) text(x,816,i?' + 100 %':'− 100 %',8.5,.85,dark);
    text(x,834,matrix[i]!,10.6,.71);
    text(x,851,key);
    if(i>=8) text(x,940,settings[i-8]!,10.6,.71,light);
    text(x,957,'W'+(i+1));
  });
  return svg+'</g></defs>';
}
