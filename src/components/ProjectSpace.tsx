import {useConfirmStore} from '../store/useConfirmStore';
import {Choice} from './ui/Select';
import { OpenMeeting } from './MeetingHost';
import { roomLink } from '../lib/meetings';
import { conversation, mergeText } from '../lib/collaboration';
import { useContext, useEffect, useRef, useState } from 'react';
import type { Board } from '../types';
import { SpaceFiles } from './SpaceFiles';
import { activeMembers, downloadItem, listItems, shared, writeItem, type Item, type Kind } from '../lib/projectItems';
import { canEditBoard, isBoardOwner, timeAgo } from '../lib/workspace';
import { useAuthStore } from '../store/useAuthStore';
import { useWorkStore } from '../store/useWorkStore';
import { useToastStore } from '../store/useToastStore';
import { formatBytes } from '../utils';
import { FilesTab } from './ProjectViews';
import { Plus, Trash2, Upload } from './ui/icons';

interface Props {
  board: Board;
  target?: Item;
  kind: Exclude<Kind,'meeting'|'task'>;
  onOpenCard: (id: string) => void;
}

function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Cannot read ' + file.name));
    reader.readAsDataURL(file);
  });
}

export default function ProjectSpace(props: Props) {
  const user = useAuthStore(s => s.user)!;
  const [room, setRoom] = useState(props.target?.kind === 'chat' ? conversation(props.target,user.id) : 'general');
  return <Feed {...props} room={room} setRoom={setRoom} key={room}/>;
}

function Feed({ board, kind, onOpenCard, target, room, setRoom }: Props & {room:string;setRoom:(s:string)=>void}) {
  const user = useAuthStore(s => s.user)!;
  const openMeeting = useContext(OpenMeeting);
  const toast = useToastStore(s => s.showToast);
  const editable = canEditBoard(board, user.email);
  const manager = isBoardOwner(board, user.email) || board.members?.some(m =>
    m.email?.toLowerCase() === user.email.toLowerCase() && m.role === 'admin');
  const key = JSON.stringify(['wp-draft', user.id, board.id, kind, room]);
  const [draft, setDraft] = useState<Item | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; }
  });
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(target && (kind !== 'chat' || room===conversation(target,user.id)) ? target.id : undefined);
  const [online,setOnline] = useState<string[]>([]);
  const email = user.email.trim().toLowerCase();
  const [mentions,setMentions] = useState(false);
  const [base,setBase] = useState<Item | null>(null);
  useEffect(()=>{
    if(kind!=='chat')return;
    const beat=()=>{if(!document.hidden)activeMembers(board.id,user.id,email).then(setOnline).catch(()=>setOnline([]));};
    beat();
    const timer=setInterval(beat,15000);
    return ()=>clearInterval(timer);
  },[board.id,user.id,email,kind]);
  const [folder, setFolder] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const request = useRef(0);
  const refresh = async () => {
    const seq = ++request.current;
    try {
      const rows = await listItems(user.id, board.id, kind);
      if (seq !== request.current) return;
      setItems(rows.sort((a,b) => b.updated_at.localeCompare(a.updated_at)));
      setError('');
    } catch (e) {
      if (seq === request.current) setError((e as Error).message);
    } finally { if (seq === request.current) setLoaded(true); }
  };
  useEffect(() => {
    refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, kind === 'file' ? 20000 : 4000);
    window.addEventListener('focus', refresh);
    return () => { request.current++; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [board.id, user.id, kind]);
  useEffect(() => {
    if (kind === 'file') return;
    try {
      if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
      else sessionStorage.removeItem(key);
    } catch { toast('Unable to keep a draft on this device.', 'error'); }
  }, [draft, key, kind]);

  function blank(): Item {
    return { id: crypto.randomUUID(), kind, board_id: board.id, author: user.name || user.email,
      author_id: user.id, title: '', body: '', folder: kind==='chat' && !room.startsWith('@') ? room : '',
      sender: email, recipient: kind==='chat' && room.startsWith('@') ? room.slice(1) : null, bytes: 0, updated_at: '', revision: '' };
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try { await work(); }
    catch (e) { toast((e as Error).message, 'error'); }
    finally { setBusy(false); await refresh(); }
  }
  function save() {
    if (!editable || !draft || !(kind === 'chat' ? draft.body.trim() : draft.title.trim())) return;
    run(async () => {
      await writeItem({ ...draft, title: draft.title.trim() }, draft.revision ? 'update' : 'insert');
      sessionStorage.removeItem(key);
      setDraft(null);
      setQuery(''); setFocus(undefined);
      if (kind === 'note') toast('Note saved', 'success');
      else requestAnimationFrame(() => editor.current?.focus());
    });
  }
  function receive(files: File[], prior?: Item) {
    if (!editable || !files.length) return;
    run(async () => {
      for (const file of files) {
        if (!file.size || file.size > 5242880) {
          toast(file.name + ' must contain data and be at most 5 MB.', 'error');
          continue;
        }
        await writeItem({ ...blank(), title: file.name, bytes: file.size, folder: prior?.folder ?? folder.trim(), series: prior?.series || prior?.id || crypto.randomUUID() }, 'insert', await encode(file));
        toast('Added ' + file.name, 'success');
      }
      setQuery(''); setFocus(undefined);
    });
  }
  function task(item: Item) {
    const store = useWorkStore.getState();
    const card = store.addInboxCard((item.title || item.body).trim().split('\n')[0].slice(0,120), board.id);
    store.updateCard(card.id, { description: item.body });
    onOpenCard(card.id);
  }
  const series = new Map<string,Item[]>();
  const files = items.filter(i=>i.kind==='file');
  for(const file of files){
    const id=file.series || file.id;
    if(!series.has(id))series.set(id,[]);
    series.get(id)!.push(file);
  }
  const channels = Array.from(new Set(['general',room,...items.filter(i=>!i.recipient).map(i=>i.folder)]))
    .filter(c=>c && !c.startsWith('@'));
  const members = (board.members || []).filter(m=>m.email && m.email.toLowerCase()!==email);
  const visible = items.filter(item => (!focus || item.id===focus) &&
    (kind!=='file' || focus || series.get(item.series || item.id)?.[0].id===item.id) &&
    (kind!=='chat' || conversation(item,user.id)===room) &&
    (!mentions || item.body.toLowerCase().split(/\s+/).includes('@'+email)) &&
    (kind!=='file' || !folder.trim() || item.folder === folder.trim()) &&
    [item.title,item.body,item.author,item.folder].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const title = {chat:'Project chat', note:'Notes', file:'Project files'}[kind];
  const isNote = kind === 'note';
  const chat = kind === 'chat';
  const conflict = loaded && !error && draft?.revision && !items.some(i => i.id === draft.id && i.revision === draft.revision);
  const latest = items.find(i=>i.id===draft?.id);
  useEffect(()=>{
    if (!conflict || !base || !latest || !draft || latest.id!==base.id || busy) return;
    const body=mergeText(base.body,draft.body,latest.body);
    const title=mergeText(base.title,draft.title,latest.title);
    if (body===null || title===null) return;
    setDraft({...latest,body,title});
    setBase(latest);
    toast('Combined your edits with a new saved version.', 'info');
  },[conflict,base,latest,draft,busy]);
  return <section className="project-space">
    <header>
      <div><h2>{title}</h2>{!editable&&<small>Read only</small>}</div>
      <input type="search" aria-label={'Search ' + title} placeholder={'Search ' + title.toLowerCase()} value={query} onChange={e=>setQuery(e.target.value)} />
      {editable && isNote && !draft && <button className="wp-btn wp-btn-primary" onClick={()=>{setBase(null);setDraft(blank());}}><Plus size={15}/>New note</button>}
    </header>
    {focus && <button className="wp-text-link" onClick={()=>setFocus(undefined)}>Show all results in this view</button>}
    {chat && <div className="space-tools">
      <Choice aria-label="Conversation" value={room} onChange={choice=>setRoom(choice)}>
        <optgroup label="Team channels">{channels.map(c=><option key={c} value={c}># {c}</option>)}</optgroup>
        {shared && <optgroup label="Direct messages">{members.map(m=><option key={m.id} value={'@'+m.email!.toLowerCase()}>
          {online.includes(m.email!.toLowerCase())?'● ':''}{m.name} · {m.email}
        </option>)}</optgroup>}
      </Choice>
      {editable && <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({
        title:'New channel',message:'Everyone in this project can read this channel.',variant:'primary',confirmText:'Create channel',
        field:{label:'Channel name',required:true},onConfirm:name=>{
          const channel=name.replace(/^[@#]+/,'').toLowerCase();
          if(channel)setRoom(channel);
        },
      })}>+ Channel</button>}
      <button className="wp-btn wp-btn-ghost" aria-pressed={mentions} onClick={()=>setMentions(!mentions)}>{mentions?'All messages':'Mentions of me'}</button>
      {shared && <small title={online.join(', ')}>{online.length} active in chat</small>}
      <small>{room.startsWith('@')?'Private conversation with '+room.slice(1):'Everyone in this project can read this channel.'}</small>
    </div>}
    {error && <p role="alert">{error} <button className="wp-text-link" onClick={refresh}>Retry</button></p>}
    {kind === 'file' && <div className="space-upload" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();receive(Array.from(e.dataTransfer.files));}}>
      <Choice aria-label="Folder" value={folder} onChange={choice=>setFolder(choice)}>
        <option value="">All folders</option>
        {[...new Set([...items.map(i=>i.folder),folder].filter(Boolean))].sort().map(f=><option key={f}>{f}</option>)}
      </Choice>
      {editable && <>
        <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({title:'New folder',message:'New uploads will go into this folder.',variant:'primary',confirmText:'Create folder',field:{label:'Folder name',required:true},onConfirm:setFolder})}>+ Folder</button>
        <small>Drop files here · 5 MB each</small>
        <input hidden type="file" multiple ref={upload} onChange={e=>{receive(Array.from(e.target.files || []));e.target.value='';}}/>
        <button className="wp-btn wp-btn-primary" disabled={busy} onClick={()=>upload.current?.click()}><Upload size={15}/>Upload</button>
      </>}
    </div>}
    {editable && (chat || (isNote && draft)) && <div className="space-compose">
      {isNote && <input autoFocus placeholder="Note title" aria-label="Note title" value={draft?.title || ''} disabled={busy}
        onChange={e=>setDraft({...draft!,title:e.target.value})}/>}
      {chat && draft?.title && <div>Replying to {draft.title} <button className="wp-text-link" onClick={()=>setDraft({...draft,title:''})}>Cancel reply</button></div>}
      <textarea ref={editor} rows={chat ? 2 : 9} disabled={busy} aria-label={chat?'Message':'Note text'}
        placeholder={chat?'Write a message…':'Write your notes here…'} value={draft?.body || ''}
        onChange={e=>setDraft({...draft || blank(), body:e.target.value})}
        onKeyDown={e=>{if(!e.nativeEvent.isComposing && e.key==='Enter' && (chat ? !e.shiftKey : e.ctrlKey || e.metaKey)){e.preventDefault();save();}}}/>
      <footer>
        {chat && members.length>0 && <Choice aria-label="Mention a member" value="" onChange={choice=>{
          setDraft({...draft || blank(),body:((draft?.body || '').trimEnd()+' @'+choice+' ').trimStart()});editor.current?.focus();
        }}><option disabled value="">@ Mention</option>{members.filter(m=>!room.startsWith('@') || room==='@'+m.email!.toLowerCase()).map(m=>
          <option key={m.id} value={m.email!.toLowerCase()}>{m.name}</option>)}</Choice>}
        <small>{chat?'Enter to send · Shift + Enter for a new line':'Ctrl or ⌘ + Enter to save'}</small>
        {isNote && <button className="wp-btn wp-btn-ghost" disabled={busy} onClick={()=>setDraft(null)}>Discard</button>}
        {conflict && latest && <details><summary>Compare latest version</summary><p>{latest.title}</p><pre className="space-preview">{latest.body}</pre></details>}
        {conflict ? <button className="wp-btn wp-btn-primary" onClick={()=>setDraft({...blank(),title:draft!.title,body:draft!.body})}>Changed elsewhere · Keep as copy</button>
          : <button className="wp-btn wp-btn-primary" disabled={busy || !(chat?draft?.body:draft?.title)?.trim()} onClick={save}>{chat?'Send':'Save note'}</button>}
      </footer>
    </div>}
    {!error && !visible.length && <p className="space-empty">{!loaded?'Loading…':query?'No matches':chat?'Start a conversation about this project.':isNote?'Keep meeting notes, decisions and ideas here.':'No project uploads here yet.'}</p>}
    {visible.map(item=><article key={item.id}>
      <header>
        <strong>{chat?item.author:item.title}</strong>
        <small>{!chat && item.author+' · '}{item.bytes>0 && (item.folder || 'Root')+' · '+formatBytes(item.bytes)+' · '}{timeAgo(item.updated_at)}</small>
      </header>
      {chat && item.title && <blockquote>{item.title}</blockquote>}
      {chat && roomLink(item.body)===item.body && item.body ? <div className="space-tools">
        <button onClick={()=>openMeeting(item.body)} className="wp-btn wp-btn-primary">Join video meeting</button>
        <small>{new URL(item.body).hostname}</small>
      </div> : item.body && <p>{item.body.split(/(@[^\s]+@[^\s]+)/g).map((part,i)=>i%2?<mark key={i}>{part}</mark>:part)}</p>}
      {kind==='file' && <SpaceFiles item={item} versions={series.get(item.series || item.id)!}
        replace={editable ? f=>receive([f],item) : undefined}/>}
      <footer>
        {kind==='file' && <button className="wp-text-link" onClick={()=>run(()=>downloadItem(item))}>Download</button>}
        {editable && chat && <button className="wp-text-link" disabled={busy} onClick={()=>{
          setDraft({...draft || blank(),title:item.author+' · '+item.body.slice(0,90)});editor.current?.focus();
        }}>Reply</button>}
        {editable && isNote && <button className="wp-text-link" disabled={!!draft} onClick={()=>{setBase(item);setDraft(item);requestAnimationFrame(()=>editor.current?.focus());}}>Edit</button>}
        {editable && kind!=='file' && !item.recipient && <button className="wp-text-link" onClick={()=>task(item)}>Create backlog task</button>}
        {editable && kind==='file' && <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({
          title:'Move file',message:'Leave the folder blank to move this file to the top level.',variant:'primary',confirmText:'Move',
          field:{label:'Folder',value:item.folder},onConfirm:folder=>void run(()=>writeItem({...item,folder},'update')),
        })}>Move</button>}
        {editable && (manager || item.author_id===user.id) && <button className="wp-icon-ghost sm" aria-label={'Delete '+kind} disabled={busy}
          onClick={()=>useConfirmStore.getState().showConfirm({title:'Delete '+(chat?'message':kind)+'?',message:'Everyone with access to this project will lose access to this item.',onConfirm:()=>void run(()=>writeItem(item,'delete'))})}><Trash2 size={14}/></button>}
      </footer>
    </article>)}
    {kind==='file' && <><h3>Task attachments</h3><FilesTab search={query} board={board} onOpenCard={onOpenCard}/></>}
  </section>;
}
