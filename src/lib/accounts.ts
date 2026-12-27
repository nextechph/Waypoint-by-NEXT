import {normalize,canRead} from './participants';
export {normalize,addresses,participants,canRead} from './participants';
import {supabase} from './supabase';
import {shared, type Item, type Kind} from './projectItems';

// Hosted account uploads must fit the account_items database constraints.
export const accountUploadLimitMB = shared ? 5 : 25;
export const accountUploadLimitBytes = accountUploadLimitMB * 1024 * 1024;

export interface AccountItem extends Item {
  sender:string;
  audience:string[];
  editable?:boolean;
  starts_at?:string|null;
  done?:boolean;
  starred:boolean;
  trashed:boolean;
  created_at:string;
}
export interface Account {id:string;email:string;name?:string}
export function createItem(user:Account,kind:Kind):AccountItem{
  const time=new Date().toISOString();
  return {id:crypto.randomUUID(),kind,board_id:'',author_id:user.id,sender:normalize(user.email),
    author:user.name||user.email,title:'',body:'',audience:[],starred:false,trashed:false,
    folder:'',bytes:0,revision:crypto.randomUUID(),created_at:time,updated_at:time};
}

// The local demo simulates delivery between accounts in this browser only.
function local<T>(run:(store:IDBObjectStore,done:(value:T)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('waypoint-account-content',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('items',{keyPath:'id'});
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('items','readwrite');
      db.close();
      let result:T;
      tx.onabort=()=>reject(new Error(tx.error?.message || 'This item changed. Refresh and try again.'));
      tx.oncomplete=()=>resolve(result);
      run(tx.objectStore('items'),value=>{result=value;});
    };
  });
}
const fields='id,author_id,sender,kind,title,body,audience,editable,starts_at,done,folder,starred,trashed,bytes,series,revision,created_at,updated_at';
export async function listAccount(user:Account):Promise<AccountItem[]>{
  if(!shared)return local((store,done)=>{
    const req=store.openCursor();
    const rows:AccountItem[]=[];
    req.onsuccess=()=>{
      const c=req.result;
      if(!c)return done(rows);
      const {payload,...item}=c.value;
      if(canRead(item,user))rows.push(item);
      c.continue();
    };
  });
  const rows:AccountItem[]=[];
  for(;;){
    const {data,error}=await supabase.from('account_items').select(fields).order('id').range(rows.length,rows.length+499);
    if(error)throw Error('Account content unavailable. Check your connection and account migration.');
    rows.push(...data.map(r=>({...r,board_id:'',author:r.sender})));
    if(data.length<500)return rows;
  }
}
export async function saveAccount(user:Account,item:AccountItem,action:'add'|'edit'|'delete',payload?:string){
  if(item.author_id!==user.id){
    if(action!=='edit'||item.kind!=='note'||!item.editable)throw Error('Only the owner can change this item.');
    if(!shared)return local<void>((store,done)=>{
      const read=store.get(item.id);
      read.onsuccess=()=>{
        const prior=read.result;
        if(!prior?.editable || prior.kind!=='note' || !canRead(prior,user) || prior.revision!==item.revision)return store.transaction.abort();
        store.put({...prior,title:item.title,body:item.body,revision:crypto.randomUUID(),updated_at:new Date().toISOString()});
        done();
      };
    });
    const {data,error}=await supabase.rpc('edit_account_note',{note_id:item.id,expected:item.revision,new_title:item.title,new_body:item.body});
    if(error || !data)throw Error('Note changed or access revoked. Keep a copy before refreshing.');
    return;
  }
  if(item.audience.some(a=>!/^\S+@[^@\s]+\.[^@\s]+$/.test(a) || normalize(user.email)===a))throw Error('Enter another person’s email address.');
  const {board_id,author,...row}=item;
  const patch={title:item.title,body:item.body,folder:item.folder,starred:item.starred,trashed:item.trashed,
    audience:item.audience,starts_at:item.starts_at,done:item.done,editable:item.editable??false,updated_at:new Date().toISOString(),revision:crypto.randomUUID()};
  if(!shared)return local<void>((store,done)=>{
    const read=store.get(item.id);
    read.onsuccess=()=>{
      if(action==='add')store.add({...item,payload});
      else if(read.result?.author_id!==user.id || read.result.revision!==item.revision)return store.transaction.abort();
      else if(action==='delete')store.delete(item.id);
      else store.put({...read.result,...patch});
      done();
    };
  });
  const table=supabase.from('account_items');
  const query=action==='add'?table.insert({...row,payload}):(action==='delete'?table.delete():table.update(patch)).eq('id',item.id).eq('revision',item.revision);
  const {data,error}=await query.select('id');
  if(error || !data.length)throw Error('Could not save. Refresh to check for changes.');
}
export function readAccountFile(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(';base64,')[1]);
    reader.onerror=()=>reject(new Error('Could not read '+file.name));
    reader.onabort=()=>reject(new Error('Reading was cancelled.'));
    reader.readAsDataURL(file);
  });
}

export async function accountPayload(item:Item){
  const user=(await import('../store/useAuthStore')).useAuthStore.getState().user;
  if(!user)throw Error('Sign in to view this file.');
  const value=shared?(await supabase.from('account_items').select('payload').eq('id',item.id).single()).data?.payload
    :await local<string>((store,done)=>{
      const req=store.get(item.id);
      req.onsuccess=()=>done(req.result && canRead(req.result,user)?req.result.payload:'');
    });
  if(!value)throw Error('This file is unavailable.');
  return value as string;
}
