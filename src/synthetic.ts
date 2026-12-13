import {FILE_SIZE} from './patch.ts';

export function synthetic(version=4) {
  const b=new Uint8Array(version>=6?36416:FILE_SIZE),v=new DataView(b.buffer),enc=new TextEncoder();
  b[0x8c8]=255;
  b[0x8c5]=b[0x8cb]=b[0x8e7]=1;
  b.set(enc.encode('Synthetic patch'));b.set(enc.encode('SUPER6'),64);
  v.setUint32(36,version,true);v.setUint32(40,b.length,true);v.setUint32(44,3200,true);
  for(let i=0;i<6;i++)b.set(enc.encode('SUPER6 PATCH'),96+i*3200);
  return b;
}
