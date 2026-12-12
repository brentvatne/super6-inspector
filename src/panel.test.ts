import {expect,test} from 'bun:test';
import {catalog} from '../scripts/catalog.ts';
import {Library} from './library.ts';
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
  const delay=saved.split('data-part="lfo1.delay"')[1]!.split('data-part=')[0];
  expect(delay).toContain('Candidate 0');
  expect(delay).toContain('data-mechanism="fader" data-position="50"');
  expect(saved).toContain('22937');
  expect(saved).toContain('opacity=".23"');
  expect(saved).toContain('N/A');
  const shifted=panelSvg(p,{...startPanel(),mode:'shift',manual:false,values:true});
  expect(shifted).toContain('Attack hold');
  expect(shifted).toContain('>22937</text>');
  expect(shifted).toContain('>HPF</text>');
  const labelsOnly=panelSvg(p,{...startPanel(),mode:'shift',manual:false});
  expect(positions(shifted)).toEqual(positions(labelsOnly));
  expect(panelSvg(p,{...startPanel(),mode:'mod'})).not.toContain('stroke="#ff7138"');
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
  expect(selectRoute(patch,2,'source','Note number')).toBe(3);
  for (const name of new Set(library.entries.flatMap(e=>e.patch.amounts.map(a=>a.destination)))) {
    expect(svg).toContain(`data-part="${targetOf(name)}"`);
  }
});
