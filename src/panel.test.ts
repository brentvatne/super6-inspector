import {expect,test} from 'bun:test';
import {catalog} from '../scripts/catalog.ts';
import {Library} from './library.ts';
import {parsePatch} from './patch.ts';
import {synthetic} from './synthetic.ts';
import {amountLights, selectRoute, moveRoute, panelSvg, setup, startPanel, targetOf} from './panel.ts';
import {travel} from './motion.ts';

test('startup parks each mechanism at its first physical position',()=>{
  const svg=panelSvg(setup,{...startPanel(),resting:true});
  const positions=[...svg.matchAll(/data-mechanism="(\w+)" data-position="([^"]+)"/g)];
  expect(positions).toHaveLength(51);
  for(const [,kind,n] of positions) {
    expect(kind==='knob'?[-150,-75]:kind==='fader'?[50]:[-1]).toContain(Number(n));
  }
});

test('controls travel within their mechanical limits and finish exactly on target',()=>{
  for(const [kind,start,end] of [['knob',-150,150],['lever',1,-1],['fader',50,-50]] as const) {
    expect(travel(kind,start,end,0)).toBe(start);
    const interrupted=travel(kind,start,end,75);
    expect(interrupted).toBeGreaterThan(Math.min(start,end));
    expect(interrupted).toBeLessThan(Math.max(start,end));
    expect(travel(kind,interrupted,start,0)).toBe(interrupted);
    expect(travel(kind,interrupted,start,360)).toBe(start);
    expect(travel(kind,start,end,360)).toBe(end);
  }
});

test('Desktop manual page 87 shows full positive and half negative on the keys',()=>{
  const lit=(raw:number)=>amountLights(raw).flatMap((on,i)=>on?[i]:[]);
  expect(lit(32767)).toEqual([8,9,10,11,12,13,14,15]);
  expect(lit(-16384)).toEqual([4,5,6,7]);
  expect(lit(0)).toEqual([]);
  expect(lit(1)).toEqual([8]);
  expect(lit(-1)).toEqual([7]);
});
const inputs=await catalog();
const part=(svg:string,id:string)=>svg.split(`data-part="${id}"`)[1]!.split('data-part=')[0]!;
test('master rises from zero to 0 dB on the first patch and stays there',()=>{
  const first=parsePatch(synthetic());
  const bytes=synthetic();
  new DataView(bytes.buffer).setUint16(0x912,32767,true);
  const second=parsePatch(bytes);
  const master=(p:typeof setup,manual:boolean)=>part(panelSvg(p,{...startPanel(),manual}),'master');
  expect(master(setup,true)).toContain('data-position="-150"');
  expect(master(first,false)).toContain('data-position="60"');
  expect(master(second,false)).toEqual(master(first,false));
  expect(master(second,true)).toEqual(master(first,false));
});
test.skipIf(!inputs.some(i=>i.init))('INIT manual positions and stored numbers are independent', async()=>{
  const library=new Library();
  await library.add(inputs.filter(i=>i.init));
  const p=library.init!.patch;
  const pose=(values:boolean)=>panelSvg(p,{...startPanel(),values});
  const positions=(svg:string)=>[...svg.matchAll(/data-position="([^"]+)"/g)].map(m=>m[1]);
  expect(positions(pose(true))).toEqual(positions(pose(false)));
  expect(positions(pose(false))).toHaveLength(51);
  expect(pose(false)).not.toContain('22937');
  expect(pose(true)).not.toContain('22937');
  expect(pose(true)).toContain('Max');
  const saved=panelSvg(p,{...startPanel(),manual:false,values:true});
  const delay=part(saved,'lfo1.delay');
  expect(delay).toContain('Delay · 0.0');
  expect(delay).toContain('data-mechanism="fader" data-position="50"');
  expect(saved).toContain('22937');
  expect(saved).toContain('opacity=".23"');
  expect(part(saved,'filter.hpf')).toContain('High-pass mode · Off');
  expect(part(saved,'lfo2.mode')).toContain('Trigger · Triggered');
  expect(part(saved,'lfo2.mode')).toContain('class="lit"');
  expect(part(saved,'lfo2.mode')).toContain('M-3 0H3');
  expect(part(saved,'lfo2.delay')).toContain('data-position="-150"');
  expect(part(saved,'lfo1.phase')).toContain('data-position=');
  const mono=p.bytes.slice();
  mono[0x4b60]=0;
  const pan=part(panelSvg(parsePatch(mono),{...startPanel(),manual:false,values:true}),'lfo1.phase');
  expect(pan).toContain('Pan spread unknown');
  expect(pan).not.toContain('data-position=');
  const shifted=panelSvg(p,{...startPanel(),mode:'shift',manual:false,values:true});
  expect(shifted).toContain('Attack hold');
  expect(shifted).toContain('>22937</text>');
  expect(shifted).toContain('>HPF</text>');
  const labelsOnly=panelSvg(p,{...startPanel(),mode:'shift',manual:false});
  expect(positions(shifted)).toEqual(positions(labelsOnly));
  expect(panelSvg(p,{...startPanel(),mode:'mod'})).not.toContain('stroke="#ff7138"');
});

test('stored switch codes use physical positions and leave unsupported states blank',()=>{
  const b=synthetic();
  const render=()=>panelSvg(parsePatch(b),{...startPanel(),manual:false,values:true});
  b.set([0,1],0x8fa); b.set([1,1],0x8d6); b.set([1,0],0x8d8); b.set([0,1],0x8fe);
  b[0x8f2]=0; b[0x8f4]=1; b[0x8cd]=1; b[0x8c7]=1; b[0x8c0]=41;
  const v=new DataView(b.buffer);
  v.setUint16(0x902,24341,true);v.setUint16(0x5c0,873,true);v.setUint16(0x5c2,0,true);
  const saved=render();
  expect(part(saved,'filter.hpf')).toContain('data-position="1"');
  expect(part(saved,'dds.target')).toContain('data-position="0"');
  expect(part(saved,'dds.pwmSource')).toContain('data-position="-1"');
  expect(part(saved,'dds1.wave')).toContain('data-position="75"');
  expect(part(saved,'mix.balance')).toContain('data-action="detail:mix.split"');
  expect(part(saved,'lfo2.dds').match(/class="lit"/g)).toHaveLength(1);
  expect(part(saved,'lfo2.mode')).not.toContain('class="lit"');
  v.setUint16(0x5c0,0,true);
  const conflict=render();
  expect(part(conflict,'lfo2.dds').match(/M-3 0H3/g)).toHaveLength(2);
  expect(part(conflict,'lfo2.dds')).toContain('Pitch coefficients disagree');
  expect(conflict).not.toContain('>DDS 1</text>');
  b[0x8fa]=1; b[0x8fe]=1; b[0x8f4]=0; b[0x8cd]=0;
  const unknown=render();
  expect(part(unknown,'filter.hpf')).not.toContain('data-position=');
  expect(part(unknown,'lfo2.dds').match(/M-3 0H3/g)).toHaveLength(2);
  expect(part(unknown,'lfo2.mode').match(/M-3 0H3/g)).toHaveLength(2);
  expect(part(unknown,'mix.balance')).toContain('data-action="detail:mix.balance"');
});

test('LFO 2 lights follow the switches even with nonzero depths',()=>{
  const b=synthetic(8),v=new DataView(b.buffer);
  b[0x8e7]=b[0x8c5]=b[0x8cb]=0;
  v.setInt16(0x902,24341,true); v.setInt16(0x932,5745,true); v.setInt16(0x934,-5509,true);
  const render=()=>panelSvg(parsePatch(b),{...startPanel(),manual:false,values:true});
  const off=render();
  for(const id of ['lfo2.dds','lfo2.vcf','lfo2.vca']) {
    expect(part(off,id)).toContain(' · Off');
    expect(part(off,id)).not.toContain('class="lit"');
    expect(part(off,id)).not.toContain('M-3 0H3');
  }
  expect(off).toMatch(/translate\(383 760\)[^<]+<rect[^>]+>\s*<text[^>]+>Off<\/text>/);
  b[0x8cb]=1;
  expect(part(render(),'lfo2.vca')).toContain('M-3 0H3');
  v.setInt16(0x934,0,true);
  expect(part(render(),'lfo2.vca')).toContain('class="lit"');
});

test.skipIf(!inputs.some(i=>i.pack==='Factory'))('bank keys, patch keys and modulation sources navigate saved patches',async()=>{
  const library=new Library();
  await library.add(inputs.filter(i=>i.pack==='Factory'));
  const bank=library.preset('E')!;
  library.select(bank);
  const {patch}=library.preset('2')!;
  expect(patch.name).toContain('Sporty Bass');
  expect(moveRoute(patch,0,-1)).toBe(9);
  expect(moveRoute(patch,9,1)).toBe(0);
  expect(moveRoute(patch,0,1,a=>a.source==='Pedal/CV')).toBe(2);
  const svg=panelSvg(patch,{mode:'mod',route:0,manual:false,values:false});
  expect(svg).toContain('data-action="target:dds.cross"');
  expect(svg).toContain('data-action="amount"');
  expect(svg).toContain('data-action="pad:5"');
  expect(svg).not.toContain('M918 813');
  const amounts=panelSvg(patch,{mode:'mod',route:0,manual:false,values:true});
  expect(amounts).toContain('>+25200</text>');
  expect(amounts).toContain('>4942</text>');
  expect(selectRoute(patch,0,'destination','ENV 1 decay')).toBe(2);
  expect(selectRoute(patch,2,'source','Pedal/CV')).toBe(4);
  expect(patch.amounts[3]!.source).toBe('Bend right');
  expect(selectRoute(patch,2,'source',7)).toBe(3);
  expect(selectRoute(patch,2,'source','Note number')).toBe(2);
  for (const name of new Set(library.entries.flatMap(e=>e.patch.amounts.map(a=>a.destination)))) {
    expect(svg).toContain(`data-part="${targetOf(name)}"`);
  }
});

test('a shared attack fader can select ordinary attack and SHIFT hold separately',()=>{
  const b=synthetic();
  const v=new DataView(b.buffer);
  v.setInt16(0xb64,200,true);v.setInt16(0xc52,-300,true);v.setUint16(0x116,18416,true);
  const p=parsePatch(b);
  expect(selectRoute(p,0,'target','env1.attack')).toBe(1);
  expect(selectRoute(p,1,'target','env1.attack')).toBe(0);
  const hold=panelSvg(p,{mode:'mod',route:1,manual:false,values:true});
  expect(part(hold,'env1.attack')).toContain('Attack hold · 5.6');
  expect(hold).toContain('>18416</text>');
});
