import type {Entry, Input} from './library.ts';

type SavedPatch = {id:string; path:string; bytes:Uint8Array<ArrayBuffer>};

async function transaction(mode:IDBTransactionMode, run:(store:IDBObjectStore)=>void) {
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('super6-inspector',1);
    request.onupgradeneeded=()=>{
      // Keep file order independent of the content hash.
      const store=request.result.createObjectStore('patches',{autoIncrement:true});
      store.createIndex('id','id',{unique:true});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{
      request.onsuccess=()=>request.result.close();
      reject(new Error('Patch library is busy'));
    };
  });
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('patches',mode);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
      run(tx.objectStore('patches'));
    });
  } finally {
    db.close();
  }
}

export async function savedPatches():Promise<Input[]> {
  let records:SavedPatch[]=[];
  await transaction('readonly',store=>{
    const request=store.getAll();
    request.onsuccess=()=>{records=request.result;};
  });
  return records.map(({path,bytes})=>({path,pack:'Imported',read:async()=>bytes.buffer}));
}

export function savePatches(entries:Entry[]) {
  return transaction('readwrite',store=>{
    for(const {id,path,patch} of entries) {
      const request=store.add({id,path,bytes:patch.bytes});
      // A second tab may already have imported this file.
      request.onerror=event=>{
        if(request.error?.name==='ConstraintError') event.preventDefault();
      };
    }
  });
}

export const forgetPatches=()=>transaction('readwrite',store=>store.clear());
