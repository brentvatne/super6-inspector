function taperedGain(ceiling:number, distance:number, slope:number, edge:number, full:number) {
  const linear=32768-Math.floor((slope*distance+11)/23);
  const multiplier=Math.min(full,linear,edge*(512-distance));
  return ceiling*multiplier>>15;
}

export function oscillatorGains(version:number, drive:number, resonance:number, balance?:number) {
  if (drive>2) return;
  const boost=drive===1 ? Math.min(16384,Math.max(0,resonance))*13107>>16 : 0;
  const dds1=drive===2 ? 32767 : 26870+boost;
  const dds2=drive===2 ? 29491 : 23265+boost;
  if (version>=7) return {dds1,dds2};
  if (balance===undefined) return;
  const position=Math.min(1023,Math.max(0,balance>>5));
  const full=version<4 ? 32768 : 32767;
  return {
    dds1:taperedGain(dds1,Math.max(0,position-511),560,520,full),
    dds2:taperedGain(dds2,Math.max(0,512-position),480,560,full),
  };
}

export function amplifierLevel(version:number, mode:number, drive:number, highpass:number, level:number, legacyBias?:number) {
  const origin=[16057,17367,17367,15074,16057][mode];
  if (origin===undefined || drive>2 || ![0,1,256].includes(highpass) || level<0) return;
  if (version<4 && legacyBias!==0 && legacyBias!==-3) return;
  const correction=version<4 && legacyBias===-3 && highpass!==256 ? 983 : 0;
  return origin+(level*13107>>15)+(highpass===256 ? 655 : 0)-(drive===2 ? 3604 : 0)-correction;
}
