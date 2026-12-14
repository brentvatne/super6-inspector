import {existsSync} from 'node:fs';
import {readdir, stat} from 'node:fs/promises';
import {basename, dirname, join, relative, resolve} from 'node:path';
import type {Input} from '../src/library.ts';

export async function files(path: string): Promise<string[]> {
  if ((await stat(path)).isFile()) return /\.s6$/i.test(path) ? [path] : [];
  const result: string[] = [];
  for (const item of (await readdir(path, {withFileTypes: true})).sort((a,b) => a.name.localeCompare(b.name))) {
    if (item.name.startsWith('.')) continue;
    const child = join(path, item.name);
    if (item.isDirectory()) result.push(...await files(child));
    else if (item.isFile() && /\.s6$/i.test(item.name)) result.push(child);
  }
  return result;
}

export function bundledPatches(local: Input[] = []): Input[] {
  const root = resolve(import.meta.dir, '../examples');
  const file = (path: string) => ({path, read: () => Bun.file(join(root, path)).arrayBuffer()});
  const init = 'init_patch_v1.6.s6';
  const inputs = [...local];
  if (!inputs.some(input => input.init) && existsSync(join(root, init))) {
    inputs.unshift({pack: 'INIT', init: true, ...file(init)});
  }
  inputs.push({pack: 'Examples', example: true, ...file('a2/p3_Triplet_Pad.s6')});
  return inputs;
}

export async function catalog(): Promise<Input[]> {
  const config = resolve(import.meta.dir, '../patch-sources.local.json');
  const fallback = resolve(dirname(config), '../patch_banks');
  const sources: {name: string; path: string; init?: boolean}[] = await Bun.file(config).exists()
    ? await Bun.file(config).json()
    : await stat(fallback).then(() => [{name: 'Factory', path: fallback}], error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
  const inputs: Input[] = [];
  for (const source of sources) {
    const root = resolve(dirname(config), source.path);
    const paths = await files(root);
    if (!paths.length) throw new Error(`No patches in ${root}`);
    for (const path of paths) {
      inputs.push({pack: source.name, init: source.init, path: relative(root, path) || basename(path),
        read: () => Bun.file(path).arrayBuffer()});
    }
  }
  return bundledPatches(inputs);
}
