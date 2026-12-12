import {parsePatch, jsonReport, compare, byteDifferences} from '../src/patch.ts';
import {Library} from '../src/library.ts';
import {desktopInit} from '../src/desktop.ts';
import {midiAudit} from './midi-audit.ts';
import {catalog} from './catalog.ts';

const args = Bun.argv.slice(2);
const print = (data: unknown) => console.log(JSON.stringify(data, null, 2));
const read = async (file: string) => parsePatch(new Uint8Array(await Bun.file(file).arrayBuffer()), file);
async function builtins() {
  const library = new Library();
  const {errors} = await library.add(await catalog());
  if (errors.length) throw new Error(errors.join('\n'));
  return library;
}
async function initPatch() {
  const init = (await builtins()).init;
  if (!init) throw new Error('No INIT source in patch-sources.local.json');
  return init.patch;
}
const usage = 'bun analyze <patch.s6> [...] | --midi-audit [patch.s6 ...] | --list [search] | --init | --compare <patch.s6> [other.s6]';
if (args[0] === '--help') console.log(usage);
else if (args[0] === '--midi-audit') {
  print(midiAudit(args.length>1 ? await Promise.all(args.slice(1).map(read)) : (await builtins()).entries.map(e=>e.patch)));
} else if (args[0] === '--compare' && (args.length === 2 || args.length === 3)) {
  const a = await read(args[1]!);
  const b = args[2] ? await read(args[2]) : await initPatch();
  print({left: a.name, right: b.name, bytesChanged: byteDifferences(a,b), changes: compare(a,b)});
} else if (args[0] === '--list') {
  const library = await builtins();
  library.query = args.slice(1).join(' ');
  print(library.shown.map(({pack, path, patch}) => ({pack, path, name: patch.name, bank: patch.bank, slot: patch.slot})));
} else if (args[0] === '--init') {
  print({manual: desktopInit, patch: jsonReport(await initPatch())});
} else if (!args.length || args[0]?.startsWith('--')) {
  console.error(usage);
  process.exitCode = 1;
} else for (const file of args) {
  try { print(jsonReport(await read(file))); }
  catch (error) { console.error(`${file}: ${String(error)}`); process.exitCode = 1; }
}
