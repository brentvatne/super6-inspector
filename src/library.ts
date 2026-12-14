import {parsePatch, value, WAVE_OFFSET, WAVE_SAMPLES, type Patch} from './patch.ts';
import {waveNames} from './waves.ts';

export type Source = {pack: string; path: string; init?: boolean; example?: boolean};
export type Bundled = Source & {data: string};
export type Input = Source & {read: () => Promise<ArrayBuffer>};
export type Entry = Source & {id: string; patch: Patch; diagram?:boolean};
export const titleOf=(e:Entry)=>e.diagram?'INIT Setup':e.init?'INIT File':e.patch.name;
export const location = (p: Patch) => p.bank ? `${p.bank}.${p.slot ?? '—'}` : p.slot ? `P${p.slot}` : 'FILE';

export const sourceOf=(e:Entry)=>e.diagram?'UDO · Page 18':e.init?'Desktop · .s6':[e.pack,location(e.patch)].join(' · ');

async function sha256(bytes:Uint8Array<ArrayBuffer>) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function readPatch(buffer:ArrayBuffer, filename:string) {
  const bytes=new Uint8Array(buffer);
  const patch=parsePatch(bytes,filename);
  const size=WAVE_SAMPLES*2;
  const [id,dds,lfo]=await Promise.all([
    sha256(bytes),sha256(bytes.subarray(WAVE_OFFSET,WAVE_OFFSET+size)),
    sha256(bytes.subarray(WAVE_OFFSET+size,WAVE_OFFSET+2*size)),
  ]);
  value(patch,'dds1.wave').storedWave=waveNames[dds]??null;
  value(patch,'lfo1.wave').storedWave=waveNames[lfo]??null;
  return {id,patch};
}

export function unpack(manifest: Bundled[]): Input[] {
  return manifest.map(({data, ...source}) => ({
    ...source, read: async () => {
      if ('fromBase64' in Uint8Array && typeof Uint8Array.fromBase64==='function') return Uint8Array.fromBase64(data).buffer;
      return Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer;
    },
  }));
}

// Prefer literal matches, then the fewest skipped letters in the patch name.
function matchCost(name:string,word:string) {
  let best=Infinity;
  for(let start=name.indexOf(word[0]!);start>=0;start=name.indexOf(word[0]!,start+1)) {
    let end=start;
    for(let i=1;i<word.length && end>=0;i++) end=name.indexOf(word[i]!,end+1);
    if(end>=0) best=Math.min(best,end-start+1-word.length);
  }
  return best;
}

export class Library {
  readonly entries: Entry[] = [];
  current?: Entry;
  diagram?: Entry;
  get choices() {
    const init=this.init;
    return this.diagram && init ? [init,this.diagram,...this.entries.filter(e=>e!==init)] : this.entries;
  }
  async restore(inputs: Input[]) {
    const result = await this.add(inputs);
    if (this.init && !this.diagram) this.diagram={...this.init,diagram:true,id:'setup'};
    this.current = this.init;
    return result;
  }
  private comparison?: Entry;
  get target() {
    if (this.comparison && this.comparison !== this.current) return this.comparison;
    return this.init && this.current !== this.init ? this.init : this.entries.find(e => e !== this.current);
  }
  set target(entry: Entry | undefined) { this.comparison = entry; }
  pack = '';
  bank = '';
  query = '';

  get init() { return this.entries.find(e => e.init); }
  get packs() { return [...new Set(this.entries.map(e => e.pack))]; }
  banksFor(pack: string) {
    return [...new Set(this.entries.flatMap(e => (!pack || e.pack === pack) && e.patch.bank ? [e.patch.bank] : []))].sort();
  }
  filter(pack: string, bank: string, query: string) {
    const words = query.toLowerCase().trim().split(/\s+/);
    const matches = this.choices.filter(e => (!pack || e.pack===pack) && (!bank || e.patch.bank===bank));
    if(!words[0]) return matches;
    return matches.map(entry=>{
      const name=titleOf(entry).toLowerCase();
      const file=entry.diagram?'desktop diagram manual page 18':entry.patch.filename;
      const text=`${entry.pack} ${name} ${file} ${location(entry.patch)}`.toLowerCase();
      const cost=words.reduce((sum,word)=>text.includes(word)?sum:sum+matchCost(name,word),0);
      return {entry,cost};
    }).filter(m=>Number.isFinite(m.cost)).sort((a,b)=>a.cost-b.cost).map(m=>m.entry);
  }
  get shown() { return this.filter(this.pack, this.bank, this.query); }

  private beforeInit?: Entry;
  get canToggleInit() { return this.current!==this.init || !!this.beforeInit; }
  toggleInit() {
    if (!this.canToggleInit) return false;
    this.select(this.current===this.init ? this.beforeInit : this.init);
    return true;
  }
  select(entry: Entry | undefined, reset = false) {
    if (this.current!==entry) this.beforeInit=entry===this.init ? this.current : undefined;
    if (reset) this.pack = this.bank = this.query = '';
    this.current = entry;
  }

  step(delta: 1 | -1) {
    const list = this.shown;
    if (!list.length) return;
    const index = this.current ? list.indexOf(this.current) : -1;
    const start = index < 0 && delta < 0 ? 0 : index;
    const next = list[(start + delta + list.length) % list.length]!;
    if (next === this.current) return;
    this.select(next);
    return next;
  }

  preset(key:string) {
    const active=this.current;
    if (!active) return;
    const {bank,slot}=active.patch;
    const list=this.entries.filter(e=>e.pack===active.pack && !!e.patch.bank);
    if (/^[1-8]$/.test(key)) return list.find(e=>e.patch.bank===bank && e.patch.slot===key);
    const banks=[...new Set(list.map(e=>e.patch.bank!).filter(b=>b.startsWith(key)))];
    if (!banks.length) return;
    const next=banks[(banks.indexOf(bank??'')+1)%banks.length];
    return list.find(e=>e.patch.bank===next && e.patch.slot===slot) ?? list.find(e=>e.patch.bank===next);
  }

  async add(inputs: Input[]) {
    const errors: string[] = [];
    let first: Entry | undefined, added = 0, duplicates = 0;
    for (const {read, ...source} of inputs) {
      try {
        const buffer = await read();
        const {patch,id}=await readPatch(buffer,source.path);
        let entry = this.entries.find(e => e.id === id);
        if (entry) duplicates++;
        else {
          entry = {...source, id, patch};
          this.entries.push(entry);
          added++;
        }
        first ??= entry;
      } catch (error) {
        errors.push(`${source.path}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (first) this.select(first, true);
    return {added, duplicates, errors};
  }
}
