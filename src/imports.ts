import type {Input} from './library.ts';
import {checkSize} from './patch.ts';

type Entry = FileSystemDirectoryEntry | FileSystemFileEntry;
type Handle = FileSystemDirectoryHandle | FileSystemFileHandle;
type Item = File | Entry | Handle;
export type ImportItem = Item | Promise<Item>;

// Drag data is only readable during the drop event. Capture every root before awaiting any of them.
export function droppedItems(data:DataTransfer): ImportItem[] {
  const items:ImportItem[]=[];
  for(const item of data.items) {
    if(item.kind!=='file') continue;
    const entry=item.webkitGetAsEntry?.() as Entry|null;
    if(!entry?.isDirectory) {
      const file=item.getAsFile() ?? entry;
      if(file) items.push(file);
      continue;
    }
    // Chromium can reject directory reads through the older API on file:// pages.
    const source=item as DataTransferItem & {getAsFileSystemHandle?():Promise<Handle|null>};
    const handle=source.getAsFileSystemHandle?.();
    items.push(handle ? handle.then(result=>result ?? entry,()=>entry) : entry);
  }
  return items.length ? items : [...data.files];
}

async function* children(directory:FileSystemDirectoryEntry|FileSystemDirectoryHandle) {
  if('values' in directory) {
    yield* directory.values();
    return;
  }
  const reader=directory.createReader();
  // One read may return only part of the directory. Read until an empty batch.
  while(true) {
    const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));
    if(!batch.length) return;
    yield* batch as Entry[];
  }
}

async function readPatch(item:File|FileSystemFileEntry|FileSystemFileHandle) {
  let file:File;
  if(item instanceof File) file=item;
  else if('getFile' in item) file=await item.getFile();
  else file=await new Promise<File>((resolve,reject)=>item.file(resolve,reject));
  checkSize(file.size);
  return file.arrayBuffer();
}

export async function patchInputs(items:ImportItem[]) {
  const files:Input[]=[];
  const skipped:string[]=[];
  async function collect(item:Item, parent='') {
    const path=(item instanceof File && item.webkitRelativePath) || parent+item.name;
    if('createReader' in item || 'values' in item) {
      try {
        for await(const child of children(item)) await collect(child,path+'/');
      } catch {
        skipped.push(`Couldn’t finish reading ${path}.`);
      }
      return;
    }
    if(!/\.s6$/i.test(item.name)) return;
    files.push({pack:'Imported',path,read:()=>readPatch(item)});
  }
  for(const item of items) await collect(await item);
  files.sort((a,b)=>a.path.localeCompare(b.path,undefined,{numeric:true}));
  return {files,skipped};
}
