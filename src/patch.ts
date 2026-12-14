import {savedAmounts, matrixNote, coefficientNote} from './desktop.ts';
import {effectCheck, savedState, snapshotSummary, voiceText, type Effect, type Snapshot} from './voices.ts';
import {definitions, referenceURL, type Definition} from './schema.ts';
export const FILE_SIZE = 36224;
const layouts = new Map([[2, FILE_SIZE], [3, FILE_SIZE], [4, FILE_SIZE], [5, FILE_SIZE], [6, 36416], [7, 36416], [8, 36416]]);
export function checkSize(size: number) {
  if (![...layouts.values()].includes(size)) throw new Error(`Unsupported file size: ${size.toLocaleString()} bytes. Expected 36,224 or 36,416.`);
}
export const WAVE_OFFSET = 19840;
export const WAVE_SAMPLES = 4096;
export type Value = {
  definition: Definition; raw: number | null; code?: number; mirror?: number; copy?: number;
  normalized: number | null; estimate?: number; text: string; confidence: 'inferred' | 'unknown';
  snapshot?: Snapshot;
  effect?: Effect;
  storedWave?: string|null;
};
export type Patch = {
  name: string; embeddedName: string; filename: string; bank: string | null; slot: string | null;
  amounts: ReturnType<typeof savedAmounts>; version: number; bytes: Uint8Array; values: Value[]; waves: [number[], number[]]; warnings: string[];
};
const ascii = (b: Uint8Array, start: number, size: number) => new TextDecoder().decode(b.subarray(start, start + size)).split('\0')[0]!.trim();
const width = (d: Definition) => d.byte || (d.kind === 'enum' && !d.pair) ? 1 : 2;
export function parsePatch(input: Uint8Array, filename = 'patch.s6'): Patch {
  checkSize(input.length);
  const bytes = new Uint8Array(input);
  const view = new DataView(bytes.buffer);
  if (ascii(bytes, 64, 32) !== 'SUPER6' || ascii(bytes, 96, 32) !== 'SUPER6 PATCH') throw new Error('Not a supported Super 6 patch: the file signature is missing.');
  if (view.getUint32(40, true) !== bytes.length || view.getUint32(44, true) !== 3200) throw new Error('Unsupported Super 6 header layout.');
  const version = view.getUint32(36, true);
  if (layouts.get(version) !== bytes.length) throw new Error(`Unsupported header revision ${version} for ${bytes.length} bytes.`);
  for (let i = 0; i < 6; i++) {
    const start = 96 + i * 3200;
    if (ascii(bytes, start, 32) !== 'SUPER6 PATCH') throw new Error(`Missing internal block header ${i + 1}.`);
  }
  const embeddedName = ascii(bytes, 0, 32);
  const leaf = filename.split(/[\\/]/).at(-1) ?? filename;
  const fileName = leaf.replace(/^p[1-8]_/i, '').replace(/\.s6$/i, '');
  const bank = /(?:^|[\\/])([a-h][12])[\\/]/i.exec(filename)?.[1]?.toUpperCase() ?? null;
  const slot = /^p([1-8])(?:_|\.)/i.exec(leaf)?.[1] ?? null;
  const warnings: string[] = [];
  const values = definitions.map((definition): Value => {
    if (definition.since!==undefined && version<definition.since) {
      if (!definition.legacy || (definition.legacy.when && !definition.legacy.when(view))) {
        return {definition, raw: null, normalized: null, text: 'Unknown', confidence: 'unknown'};
      }
      const {offset,note,position} = definition.legacy;
      definition = {...definition, offset, note, position, kind: 'raw', max: undefined, signed:undefined, mirror:undefined, check:undefined};
    }
    const raw = width(definition) === 1 ? view.getUint8(definition.offset)
      : definition.signed ? view.getInt16(definition.offset,true) : view.getUint16(definition.offset,true);
    const position = definition.position?.(raw, view);
    const estimate = position !== undefined && position >= 0 && position <= 1 ? position : undefined;
    if (definition.kind === 'enum') {
      const {labels, pair} = definition;
      const code = pair ? pair.findIndex(entry => Array.isArray(entry) ? entry.includes(raw) : entry === raw) : raw;
      const text = typeof labels === 'function' ? labels(code, view) : labels?.[code];
      if (text || !definition.context) {
        return {definition, raw, code: text ? code : undefined, normalized: null, text: text ?? `Unknown (${raw})`, confidence: text ? 'inferred' : 'unknown'};
      }
      // A tentative label supplies context without selecting a switch position.
      definition = {...definition, kind:'candidate'};
    }
    if (definition.kind === 'candidate') {
      const label=definition.context?.(raw,view);
      return {definition,raw,estimate,normalized:null,text:label ? `${label}? (${raw})` : `Candidate ${raw}`,confidence:'unknown'};
    }
    const hint = estimate===undefined ? '' : ' · ≈'+(estimate*10).toFixed(1)+'/10';
    if (definition.kind === 'raw') {
      const context = definition.context?.(raw,view);
      return {definition, raw, estimate, normalized: null,
        text: `Raw ${raw}`+(context ? ' · '+context : '')+(definition.legacy ? hint : ''), confidence: 'inferred'};
    }
    const max = definition.max!;
    if (raw > max) {
      warnings.push(`${definition.group} / ${definition.name}: raw value ${raw} is outside the inferred 0–${max} range.`);
      return {definition, raw, normalized: null, text: `Unknown (${raw})`, confidence: 'unknown'};
    }
    const context = definition.context?.(raw, view);
    const normalized = Math.max(-1, raw / max);
    const text = (normalized * 10).toFixed(1) + (context ? ' · ' + context : '');
    if (definition.mirror !== undefined) {
      const mirror = definition.signed ? view.getInt16(definition.mirror, true) : view.getUint16(definition.mirror, true);
      if (definition.copy !== undefined && mirror !== raw) {
        const copy = view.getUint16(definition.copy, true);
        const shared = raw === 0 && mirror === copy && mirror <= max;
        const reading = shared ? `Shared ${(mirror * 10 / max).toFixed(1)}` : 'Unknown';
        return {definition, raw, mirror, copy, normalized:null, estimate:shared ? mirror / max : undefined,
          text:`${reading} (${raw} / ${mirror})`, confidence:'unknown'};
      }
      // The panel input can be known even when the saved voice used a different value.
      const difference = definition.check?.(raw,mirror,view);
      if (difference) {
        return {definition,raw,mirror,normalized,estimate,
          text:`Panel ${text} · ${difference}${hint}`,confidence:'unknown'};
      }
    }
    return {definition, raw, normalized, estimate, text, confidence: 'inferred'};
  });
  const cutoff=values.find(v=>v.definition.id==='filter.cutoff')!;
  const trigger=values.find(v=>v.definition.id==='lfo2.mode')!;
  const {snapshots,effects}=savedState(view,cutoff.normalized===null ? null : cutoff.raw,trigger.code);
  for (const v of values) {
    const saved=snapshots[v.definition.id];
    if (saved) v.snapshot=saved;
    const effect=effects[v.definition.id];
    if (effect) v.effect=effect;
  }
  // These are stored cycles, not a simulation of the audible patch or its selected LFO mode.
  const wave = (offset: number) => Array.from({length: WAVE_SAMPLES}, (_, i) => view.getInt16(offset + i * 2, true));
  return {name: (fileName || embeddedName || 'Untitled').replaceAll('_', ' '), embeddedName, filename, bank, slot, version, amounts: savedAmounts(view,warnings), bytes, values, waves: [wave(WAVE_OFFSET), wave(WAVE_OFFSET + WAVE_SAMPLES * 2)], warnings};
}
export const value = (patch: Patch, id: string) => patch.values.find(v => v.definition.id === id)!;
export function compare(a: Patch, b: Patch) {
  return a.values.flatMap((left, i) => {
    const right = b.values[i]!;
    return left.raw !== right.raw || left.mirror !== right.mirror || left.copy !== right.copy || left.text !== right.text ? [{left, right}] : [];
  });
}
export function byteDifferences(a: Patch, b: Patch, start = 0, end = Math.max(a.bytes.length, b.bytes.length)) {
  let n = 0;
  for (let i = start; i < end; i++) if (a.bytes[i] !== b.bytes[i]) n++;
  return n;
}
export function jsonReport(p: Patch) {
  return {
    name: p.name, embeddedName: p.embeddedName, filename: p.filename, bank: p.bank, slot: p.slot,
    headerRevision: p.version, byteLength: p.bytes.length,
    mapping: 'Experimental mappings inferred from reference readouts, the manual and patch data. No hardware verification.',
    scale: 'Continuous readings are relative to each field maximum (0–10, signed depths −10 to +10). Physical positions and units are uncalibrated.',
    source: referenceURL,
    parameters: p.values.map(v => ({
      id: v.definition.id, group: v.definition.group, name: v.definition.name, kind: v.definition.kind, value: v.text, raw: v.raw,
      alternateRaw: v.mirror, alternateOffset: v.definition.mirror, copyRaw: v.copy, copyOffset: v.definition.copy,
      maximum: v.raw === null ? null : v.definition.max ?? null, estimatedPosition: v.estimate,
      offset: v.raw === null ? null : v.definition.offset, byteLength: v.raw === null ? 0 : width(v.definition),
      signed:v.definition.signed, confidence: v.confidence, note: v.definition.note, snapshot:v.snapshot, effect:v.effect, storedWave:v.storedWave,
    })),
    waves: {interpretation: 'Stored signed 16-bit little-endian cycles. Waveform parameters identify sample matches separately from the selected mode.', dds1: p.waves[0], lfo1: p.waves[1]},
    modulation: {note: matrixNote(p.amounts), amounts: p.amounts},
    warnings: p.warnings,
  };
}
export function markdownReport(p: Patch) {
  const escape = (s: string) => s.replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
  const rows=p.values.flatMap(({definition:d,snapshot:s})=>{
    if (!s) return [];
    const label=({'filter.drive':'Drive (DDS 1 / DDS 2)','filter.hpf':'HPF cutoff','dds1.range':'Pitch','dds2.tune':'Pitch','dds1.detune':'Spread','voice.unison':'Unison notes'} as Record<string,string>)[d.id]??d.name;
    const base=s.base===undefined ? '' : 'Keytracked base '+(s.base??'unknown')+'. ';
    return ['| '+[d.group+' · '+label,...s.voices.map(voiceText),base+snapshotSummary(s)].join(' | ')+' |'];
  });
  const voices='\n\n## Saved voice values\n\nDrive pairs show DDS 1 / DDS 2. Other pairs show left / right. Arrows connect earlier and final saved words. Checks use saved coefficients and inferred controller inputs, not measured audio.'+
    '\n\n| Parameter | 1 | 2 | 3 | 4 | 5 | 6 | Check |\n|---|---:|---:|---:|---:|---:|---:|---|\n'+rows.join('\n');
  const delay='\n\n## Shared delay values\n\nOne saved result per control, not per voice. The check starts from the stored base, not the panel setting.'+
    '\n\n| Parameter | Base | Final | Check |\n|---|---:|---:|---|\n'+p.values.flatMap(({definition,effect})=>effect
      ? [`| ${definition.name} | ${effect.earlier} | ${effect.raw} | ${effectCheck(effect)} |`] : []).join('\n');
  const stored=p.values.filter(v=>v.storedWave!==undefined);
  const waves=stored.length ? '\n\n## Stored waveforms\n\n'+stored.map(v=>`- ${v.definition.group} · ${v.storedWave??'Unrecognized'}`).join('\n') : '';
  return `# ${escape(p.name)}\n\nSource: ${escape(p.filename)}\n\nExperimental mappings without hardware verification. Levels use a relative 0–10 scale and signed depths use −10 to +10. Physical control positions and units are uncalibrated.\n\n[Mapping evidence](${referenceURL})\n\n| Section | Parameter | Value | Raw | Offset | Confidence |\n|---|---|---|---|---|---|\n` + p.values.map(v => `| ${v.definition.group} | ${v.definition.name} | ${v.text} | ${v.raw ?? '—'} | ${v.raw === null ? '—' : hex(v.definition.offset)} | ${v.confidence} |`).join('\n') + voices + delay + waves + '\n\n## Modulation\n\n' + matrixNote(p.amounts) + '\n\n' +
    p.amounts.map(a => [`- ${a.source} → ${a.destination} · ${a.amount.toFixed(1)} (raw ${a.raw}, ${hex(a.offset)}, coefficient ${a.coefficient??'unknown'})`, coefficientNote(a)].filter(Boolean).join(' · ')).join('\n') + '\n' +
    (p.warnings.length ? '\n## Warnings\n\n' + p.warnings.map(w => '- ' + escape(w)).join('\n') + '\n' : '');
}
export const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
export const regions = [
  {name: 'File header', start: 0, end: 96},
  ...Array.from({length: 6}, (_, i) => ({name: `Internal block ${i + 1}`, start: 96 + i * 3200, end: 96 + (i + 1) * 3200})),
  {name: 'Shared state', start: 19296, end: WAVE_OFFSET},
  {name: 'DDS 1 wave', start: WAVE_OFFSET, end: WAVE_OFFSET + 8192},
  {name: 'LFO 1 wave', start: WAVE_OFFSET + 8192, end: FILE_SIZE},
  {name: 'Additional data', start: FILE_SIZE, end: 36416},
];
