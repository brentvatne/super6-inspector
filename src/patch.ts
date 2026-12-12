import {savedAmounts, matrixNote} from './desktop.ts';
import {definitions, referenceURL, type Definition} from './schema.ts';
export const FILE_SIZE = 36224;
const layouts = new Map([[2, FILE_SIZE], [3, FILE_SIZE], [4, FILE_SIZE], [5, FILE_SIZE], [7, 36416], [8, 36416]]);
export function checkSize(size: number) {
  if (![...layouts.values()].includes(size)) throw new Error(`Unsupported file size: ${size.toLocaleString()} bytes. Expected 36,224 or 36,416.`);
}
export const WAVE_OFFSET = 19840;
export const WAVE_SAMPLES = 4096;
export type Value = {definition: Definition; raw: number | null; mirror?: number; normalized: number | null; text: string; confidence: 'inferred' | 'unknown'};
export type Patch = {
  name: string; embeddedName: string; filename: string; bank: string | null; slot: string | null;
  amounts: ReturnType<typeof savedAmounts>; version: number; bytes: Uint8Array; values: Value[]; waves: [number[], number[]]; warnings: string[];
};
const ascii = (b: Uint8Array, start: number, size: number) => new TextDecoder().decode(b.subarray(start, start + size)).split('\0')[0]!.trim();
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
    if (definition.offset === undefined) return {definition, raw: null, normalized: null, text: 'Unknown', confidence: 'unknown'};
    const raw = definition.kind === 'enum' ? view.getUint8(definition.offset) : view.getUint16(definition.offset, true);
    if (definition.kind === 'candidate') return {definition,raw,normalized:null,text:`Candidate ${raw}`,confidence:'unknown'};
    if (definition.kind === 'enum') {
      const text = definition.labels?.[raw];
      return {definition, raw, normalized: null, text: text ?? `Unknown (${raw})`, confidence: text ? 'inferred' : 'unknown'};
    }
    if (definition.kind === 'raw') return {definition, raw, normalized: null, text: `Raw ${raw}`, confidence: 'inferred'};
    if (definition.mirror !== undefined) {
      const mirror = view.getUint16(definition.mirror, true);
      if (mirror !== raw) return {definition, raw, mirror, normalized: null, text: `Unknown (${raw} / ${mirror})`, confidence: 'unknown'};
    }
    const max = definition.max!;
    if (raw > max) {
      warnings.push(`${definition.group} / ${definition.name}: raw value ${raw} is outside the inferred 0–${max} range.`);
      return {definition, raw, normalized: null, text: `Unknown (${raw})`, confidence: 'unknown'};
    }
    return {definition, raw, normalized: raw / max, text: (raw * 10 / max).toFixed(1), confidence: 'inferred'};
  });
  // These are stored cycles, not a simulation of the audible patch or its selected LFO mode.
  const wave = (offset: number) => Array.from({length: WAVE_SAMPLES}, (_, i) => view.getInt16(offset + i * 2, true));
  return {name: (fileName || embeddedName || 'Untitled').replaceAll('_', ' '), embeddedName, filename, bank, slot, version, amounts: savedAmounts(view), bytes, values, waves: [wave(WAVE_OFFSET), wave(WAVE_OFFSET + WAVE_SAMPLES * 2)], warnings};
}
export const value = (patch: Patch, id: string) => patch.values.find(v => v.definition.id === id)!;
export function compare(a: Patch, b: Patch) {
  return a.values.flatMap((left, i) => {
    const right = b.values[i]!;
    return left.raw !== right.raw || left.mirror !== right.mirror ? [{left, right}] : [];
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
    scale: 'Continuous readings are relative to each field maximum (0–10). Physical positions and units are uncalibrated.',
    source: referenceURL,
    parameters: p.values.map(v => ({id: v.definition.id, group: v.definition.group, name: v.definition.name, value: v.text, raw: v.raw, alternateRaw: v.mirror, alternateOffset: v.definition.mirror, maximum: v.definition.max ?? null, offset: v.definition.offset ?? null, confidence: v.confidence, note: v.definition.note})),
    waves: {interpretation: 'Stored DDS 1 and LFO 1 cycles, signed 16-bit little-endian; selection/routing not established.', dds1: p.waves[0], lfo1: p.waves[1]},
    modulation: {note: matrixNote, amounts: p.amounts},
    warnings: p.warnings,
  };
}
export function markdownReport(p: Patch) {
  const escape = (s: string) => s.replaceAll('|', '\\|').replace(/[\r\n]/g, ' ');
  return `# ${escape(p.name)}\n\nSource: ${escape(p.filename)}\n\nExperimental mappings without hardware verification. Level readings use a relative 0–10 scale. Physical control positions and units are uncalibrated.\n\n[Mapping evidence](${referenceURL})\n\n| Section | Parameter | Value | Raw | Offset | Confidence |\n|---|---|---|---|---|---|\n` + p.values.map(v => `| ${v.definition.group} | ${v.definition.name} | ${v.text} | ${v.raw ?? '—'} | ${v.definition.offset === undefined ? '—' : hex(v.definition.offset)} | ${v.confidence} |`).join('\n') + '\n\n## Modulation\n\n' + matrixNote + '\n\n' +
    p.amounts.map(a => `- ${a.source} → ${a.destination} · ${a.amount.toFixed(1)} (raw ${a.raw}, ${hex(a.offset)})`).join('\n') + '\n';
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
