import {FILE_SIZE} from './patch.ts';

export function synthetic() {
  const b=new Uint8Array(FILE_SIZE),v=new DataView(b.buffer),enc=new TextEncoder();
  b.set(enc.encode('Synthetic patch'));b.set(enc.encode('SUPER6'),64);
  v.setUint32(36,4,true);v.setUint32(40,FILE_SIZE,true);v.setUint32(44,3200,true);
  for(let i=0;i<6;i++)b.set(enc.encode('SUPER6 PATCH'),96+i*3200);
  return b;
}
