import { isSupabaseConfigured, supabase } from './supabase';

export type Kind = 'chat' | 'note' | 'file' | 'meeting' | 'task';
export interface Item {
  id: string;
  board_id: string;
  kind: Kind;
  author_id: string;
  author: string;
  title: string;
  body: string;
  folder: string;
  bytes: number;
  recipient?: string | null;
  sender?: string;
  series?: string;
  revision: string;
  updated_at: string;
}
export const shared = isSupabaseConfigured();
const columns = 'id,board_id,kind,author_id,author,title,body,folder,bytes,recipient,sender,series,revision,updated_at';
const conflict = 'This item changed. Reload the latest version before saving.';
const unavailable = 'Could not load this project. Check your connection, access and project_items migration.';

// Keep demo files out of the localStorage quota and separate from other accounts.
function local<T>(account: string, run: (store: IDBObjectStore, done: (result: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('waypoint-items-' + account, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('items', { keyPath: 'id' })
      .createIndex('feed', ['board_id', 'kind']);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('items', 'readwrite');
      db.close();
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(new Error(tx.error?.message || conflict));
      run(tx.objectStore('items'), value => { result = value; });
    };
  });
}

export async function listItems(account: string, board: string, kind: Kind): Promise<Item[]> {
  if (!shared) return local(account, (store, done) => {
    const req = store.index('feed').openCursor([board, kind]);
    const result: Item[] = [];
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return done(result);
      const {payload, ...item} = cursor.value;
      result.push(item);
      cursor.continue();
    };
  });
  const items: Item[] = [];
  for (;;) {
    const { data, error } = await supabase.from('project_items').select(columns)
      .eq('board_id', board).eq('kind', kind).order('id').range(items.length, items.length + 499);
    if (error) throw new Error(unavailable);
    items.push(...data);
    if (data.length < 500) return items;
  }
}

export async function writeItem(item: Item, action: 'insert' | 'update' | 'delete', payload?: string) {
  const patch = { title: item.title, body: item.body, folder: item.folder,
    revision: crypto.randomUUID(), updated_at: new Date().toISOString() };
  if (!shared) return local<void>(item.author_id, (store, done) => {
    const read = store.get(item.id);
    read.onsuccess = () => {
      if (action === 'insert') store.add({ ...item, ...patch, payload });
      else if (read.result?.revision !== item.revision) return store.transaction.abort();
      else if (action === 'delete') store.delete(item.id);
      else store.put({ ...read.result, ...patch });
      done();
    };
  });
  const table = supabase.from('project_items');
  const query = action === 'insert' ? table.insert({ ...item, ...patch, payload })
    : (action === 'update' ? table.update(patch) : table.delete()).eq('id', item.id).eq('revision', item.revision);
  const {data, error} = await query.select('id');
  if (error) throw new Error('Could not save. Check your connection and project permissions.');
  if (!data.length) throw new Error(conflict);
}

export async function readPayload(item: Item): Promise<string> {
  if ('audience' in item) return (await import('./accounts')).accountPayload(item);
  const payload = shared
    ? (await supabase.from('project_items').select('payload').eq('id', item.id).single()).data?.payload
    : await local<string>(item.author_id, (store, done) => {
        const req = store.get(item.id);
        req.onsuccess = () => done(req.result?.payload);
      });
  if (!payload) throw new Error('File unavailable.');
  return payload;
}

export async function downloadItem(item: Item) {
  const payload = await readPayload(item);
  const link = document.createElement('a');
  link.href = 'data:application/octet-stream;base64,' + payload;
  link.download = item.title;
  link.click();
}

export async function activeMembers(board_id: string, user_id: string, email: string) {
  if (!shared) return [email];
  const seen_at = new Date().toISOString();
  const {error} = await supabase.from('project_presence').upsert({board_id,user_id,email,seen_at});
  if (error) return [];
  const {data} = await supabase.from('project_presence').select('email')
    .eq('board_id',board_id).gt('seen_at',new Date(Date.now()-45000).toISOString());
  return (data || []).map(row=>row.email as string);
}

export async function searchItems(account:string, boards:string[], term:string):Promise<Item[]> {
  if (!boards.length) return [];
  if (!shared) {
    const results:Item[]=[];
    for(const board of boards) {
      for (const kind of ['note','chat','file'] as const) {
        const items=await listItems(account,board,kind);
        results.push(...items.filter(i=>[i.title,i.body,i.folder,i.author].join(' ').toLowerCase().includes(term)));
      }
    }
    return results;
  }
  const {data,error}=await supabase.rpc('search_project_items',{term});
  if(error) throw new Error(unavailable);
  return data as Item[];
}
