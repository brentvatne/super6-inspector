import {createHash} from 'node:crypto';
import {inflateSync, gunzipSync} from 'node:zlib';

const path=process.argv[2];
if (!path) throw new Error('Usage: bun scripts/inspect-firmware.ts /path/to/xos.bin');
const bytes=new Uint8Array(await Bun.file(path).arrayBuffer());
if(bytes.length<64) throw new Error('Firmware is too short for this inspection.');
const view=new DataView(bytes.buffer);
const hex=(n:number)=>`0x${n.toString(16)}`;
function entropy(data:Uint8Array) {
  const counts=new Map<number,number>();
  for(const n of data) counts.set(n,(counts.get(n)??0)+1);
  return [...counts.values()].reduce((sum,n)=>sum-n/data.length*Math.log2(n/data.length),0);
}
function repeatedBlocks(size:number) {
  const counts=new Map<string,number>();
  for(let o=0x4000;o+size<=bytes.length;o+=size) {
    const key=Buffer.from(bytes.subarray(o,o+size)).toString('hex');
    counts.set(key,(counts.get(key)??0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([data,count])=>({
    count, sha256:createHash('sha256').update(Buffer.from(data,'hex')).digest('hex'), prefix:data.slice(0,32),
  }));
}
function sectorPrefixes() {
  const sectors: Buffer[] = [];
  const counts = new Map<string,number>();
  for(let i=0x4000; i+512<=bytes.length; i+=512) {
    const sector=Buffer.from(bytes.subarray(i,i+512));
    sectors.push(sector);
    const key=sector.toString('hex');
    counts.set(key,(counts.get(key) ?? 0)+1);
  }
  const common = [...counts].sort((a,b)=>b[1]-a[1])[0];
  if (!common) return null;
  const base = Buffer.from(common[0],'hex');
  const prefixLengths: Record<number,number> = {};
  let laterMatch = 0;
  for (const sector of sectors) {
    let offset=0;
    const same = () => sector.subarray(offset,offset+16).equals(base.subarray(offset,offset+16));
    while(offset<512 && same()) offset+=16;
    prefixLengths[offset]=(prefixLengths[offset] ?? 0)+1;
    for(offset+=16;offset<512;offset+=16) {
      if(same()) { laterMatch++; break; }
    }
  }
  return {sectors:sectors.length, residualBytes:bytes.length-0x4000-sectors.length*512,
    prefixBytesMatchingMostFrequentSectorIn16ByteUnits:prefixLengths, sectorsWithLaterMatchingBlock:laterMatch};
}
const vectors:number[]=[];
for(let o=0;o+64<=bytes.length;o+=4) {
  const sp=view.getUint32(o,true), reset=view.getUint32(o+4,true);
  if(sp<0x20000000||sp>=0x20500000||sp%8||!(reset&1)||reset<0x400000||reset>=0x700000)continue;
  let plausible=0;
  for(let i=2;i<16;i++){const v=view.getUint32(o+4*i,true);if(v===0||((v&1)&&v>=0x400000&&v<0x700000))plausible++;}
  if(plausible>=12)vectors.push(o);
}
let zlibCandidates=0,gzipCandidates=0;
const compressionFailures:Record<string,number>={};
const boundedStreams:{offset:string;format:string;decodedBytes:number}[]=[];
for(let o=0x4000;o+2<bytes.length;o++) {
  const a=bytes[o]!,b=bytes[o+1]!;
  const gzip=a===0x1f&&b===0x8b,zlib=a===0x78&&(a*256+b)%31===0;
  if(!gzip&&!zlib)continue;
  if(gzip)gzipCandidates++;else zlibCandidates++;
  try {
    const output=(gzip?gunzipSync:inflateSync)(bytes.subarray(o,o+1048576),{maxOutputLength:1048576});
    boundedStreams.push({offset:hex(o),format:gzip?'gzip':'zlib',decodedBytes:output.length});
  }catch(error) {
    // Random magic bytes usually fail validation. A bounded output refusal is distinct.
    const code=(error as NodeJS.ErrnoException).code;
    if(!code||!['Z_DATA_ERROR','Z_BUF_ERROR','Z_NEED_DICT','ERR_BUFFER_TOO_LARGE'].includes(code))throw error;
    compressionFailures[code]=(compressionFailures[code]??0)+1;
  }
}
console.log(JSON.stringify({
  path,byteLength:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
  initialStack:hex(view.getUint32(0,true)),initialReset:hex(view.getUint32(4,true)),plausibleVectorTables:vectors.map(hex),
  sampleEntropy:[0,0x1000,0x2000,0x3000,0x4000,0x10000].filter(o=>o<bytes.length).map(o=>({offset:hex(o),bitsPerByte:entropy(bytes.subarray(o,o+4096))})),
  sectorPrefixes:sectorPrefixes(),
  repeated16ByteBlocks:repeatedBlocks(16),repeated512ByteBlocks:repeatedBlocks(512),
  compression:{zlibCandidates,gzipCandidates,boundedStreams,failures:compressionFailures,inputAndOutputLimit:1048576},
  suffixHashChecks:[0,0x3000,0x4000].filter(o=>o<bytes.length-32).map(o=>({offset:hex(o),
    sha256:createHash('sha256').update(bytes.subarray(o,-32)).digest().equals(Buffer.from(bytes.subarray(-32))),
    sha1:createHash('sha1').update(bytes.subarray(o,-20)).digest().equals(Buffer.from(bytes.subarray(-20))),
  })),
  caveat:'Entropy and repetition do not identify an encryption or compression algorithm. This script does not decode executable payloads or infer patch parameters.',
},null,2));
