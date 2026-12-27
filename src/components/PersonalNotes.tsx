import {useSlidingPill} from './ui/transitions';
import {BookOpen,NotePencil,Plus,PushPin} from '@phosphor-icons/react';
import {useConfirmStore} from '../store/useConfirmStore';
import {EmptyState} from './wp/primitives';
import {useNotifStore} from '../store/useNotifStore';
import { useEffect, useState } from 'react';
import { useToastStore } from '../store/useToastStore';

export interface Memo { id:string; title:string; text:string; remind:string; notified?:boolean; pinned?:boolean }
const storageKey=(id:string)=>'wp-personal-'+id;
export function readMemos(id:string):Memo[] {
  try { return JSON.parse(localStorage.getItem(storageKey(id)) || '[]'); }
  catch { return []; }
}
export function useReminders(account?:string,email?:string) {
  useEffect(()=>{
    if(!account)return;
    function check(){
      if(!account || document.hidden)return;
      const notes=readMemos(account);
      const due=notes.filter(n=>n.remind && !n.notified && new Date(n.remind).getTime()<=Date.now());
      if(!due.length)return;
      for(const note of due){
        useToastStore.getState().showToast('Reminder · '+note.title,'info',12000);
        if(email)useNotifStore.setState(s=>({notifications:[{
          id:'memo-'+note.id+'-'+note.remind,title:'Personal reminder',sub:note.title,icon:'clock',
          cardId:null,boardId:null,recipientEmail:email.toLowerCase(),time:new Date().toISOString(),memoId:note.id
        },...s.notifications]}));
        note.notified=true;
      }
      try {localStorage.setItem(storageKey(account),JSON.stringify(notes));}catch{}
    }
    check();
    const timer=setInterval(check,15000);
    window.addEventListener('focus',check);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',check);};
  },[account,email]);
}
export default function PersonalNotes({account,start,copy}:{account:string;start:string;copy:(memo:Memo)=>Promise<void>}) {
  const [notes,setNotes]=useState(()=>readMemos(account));
  const draftKey='wp-personal-draft-'+account;
  const [draft,setDraft]=useState<Memo | undefined>(()=>{
    try {return JSON.parse(sessionStorage.getItem(draftKey)||'null') || notes.find(n=>n.id===start);}
    catch {return notes.find(n=>n.id===start);}
  });
  useEffect(()=>{
    try {
      if(draft)sessionStorage.setItem(draftKey,JSON.stringify(draft));
      else sessionStorage.removeItem(draftKey);
    } catch {toast('Could not keep this draft on this device.','error');}
  },[draft,draftKey]);
  const modeKey='wp-note-view-'+account;
  const [mode,setMode]=useState<'notepad'|'notebook'>(()=>{
    try{return localStorage.getItem(modeKey)==='notebook'?'notebook':'notepad';}catch{return 'notepad';}
  });
  const [query,setQuery]=useState('');
  const modeGlide=useSlidingPill<HTMLDivElement>(mode,'[aria-pressed="true"]');
  const toast=useToastStore(s=>s.showToast);
  function commit(remove=false){
    if(!draft)return;
    const current=readMemos(account);
    const rest=current.filter(n=>n.id!==draft.id);
    const prior=current.find(n=>n.id===draft.id);
    const next=remove?rest:[{...draft,title:noteTitle(draft),notified:prior?.remind===draft.remind && prior?.notified},...rest];
    try { localStorage.setItem(storageKey(account),JSON.stringify(next)); }
    catch {toast('Storage full. Copy your text before closing.','error');return;}
    setNotes(next);setDraft(undefined);setQuery('');
  }
  function noteTitle(note:Memo){
    return note.title.trim()||note.text.split('\n').find(line=>line.trim())?.trim().slice(0,80)||'Untitled note';
  }
  function openNote(note:Memo){
    if(draft?.id===note.id)return;
    const original=notes.find(item=>item.id===draft?.id);
    const unsaved=draft&&(draft.title!== (original?.title||'')||draft.text!==(original?.text||'')||draft.remind!==(original?.remind||'')||!!draft.pinned!==!!original?.pinned);
    if(unsaved){
      useConfirmStore.getState().showConfirm({
        title:'Discard unsaved changes?',message:'Save your current note first if you want to keep your edits.',
        confirmText:'Discard changes',variant:'warning',onConfirm:()=>setDraft(note),
      });
    }else setDraft(note);
  }
  const addNote=()=>openNote({id:crypto.randomUUID(),title:'',text:'',remind:''});
  const matching=notes.filter(note=>(note.title+' '+note.text).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  const canSave=!!(draft?.title.trim()||draft?.text.trim());
  const noteList=<aside className="note-list" aria-label="Saved notes">
    <div className="note-list-tools">
      <input type="search" aria-label="Find a note" placeholder="Find a note" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button type="button" className="wp-btn wp-btn-ghost" aria-label="New note" title="New note" onClick={addNote}><Plus size={18}/></button>
    </div>
    {matching.map(note=><button type="button" className="memo-row" key={note.id} aria-current={draft?.id===note.id?'true':undefined} onClick={()=>openNote(note)}>
      <strong>{note.pinned&&<PushPin size={13} weight="fill"/>}{note.title}</strong>
      <small>{note.text.trim().slice(0,100)||'Empty note'}</small>
    </button>)}
    {!matching.length&&query&&<small>No matching notes.</small>}
  </aside>;
  return <section className={'project-space personal-notes note-view-'+mode} aria-label="Personal notes">
    <header>
      <div ref={modeGlide.barRef} className="ux-pills wp-glide" role="group" aria-label="Note view">{modeGlide.pill}
        {(['notepad','notebook'] as const).map(view=>{
          const Icon=view==='notepad'?NotePencil:BookOpen;
          return <button type="button" key={view} aria-pressed={mode===view} onClick={()=>{
            setMode(view);
            try{localStorage.setItem(modeKey,view);}catch{/* Keep the selected mode for this session. */}
          }}><Icon size={16}/>{view==='notepad'?'Notepad':'Notebook'}</button>;
        })}
      </div>
    </header>
    <div className="note-workspace">
      {(mode==='notebook'||(!draft&&notes.length>0))&&noteList}
      {draft?<section className="note-paper" aria-label="Note editor" onKeyDown={event=>{
        if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){
          event.preventDefault();
          if(canSave)commit();
        }
      }}>
        <div className="note-title-row">
          <input aria-label="Personal note title" placeholder="Untitled note" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>
          {mode==='notebook'&&<button type="button" className="wp-btn wp-btn-ghost" aria-label={draft.pinned?'Unpin note':'Pin note'} aria-pressed={!!draft.pinned} onClick={()=>setDraft({...draft,pinned:!draft.pinned})}><PushPin size={18} weight={draft.pinned?'fill':'regular'}/></button>}
        </div>
        <textarea autoFocus aria-label="Personal note text" placeholder="Start writing…" spellCheck={mode==='notebook'} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/>
        <footer className="note-footer">
          <label>Remind me <input type="datetime-local" value={draft.remind} onChange={e=>setDraft({...draft,remind:e.target.value})}/></label>
          <span className="note-count">{draft.text.length} characters</span>
          <div className="space-tools">
            {notes.some(note=>note.id===draft.id)&&<button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({
              title:'Delete note?',message:'This note and its reminder will be removed.',confirmText:'Delete note',variant:'danger',icon:'trash',onConfirm:()=>commit(true),
            })}>Delete</button>}
            <button className="wp-text-link" disabled={!canSave} onClick={()=>copy({...draft,title:noteTitle(draft)})}>Copy to shared notes</button>
            <button className="wp-btn wp-btn-ghost" onClick={()=>setDraft(undefined)}>Cancel</button>
            <button className="wp-btn wp-btn-primary" disabled={!canSave} onClick={()=>commit()}>Save note</button>
          </div>
        </footer>
      </section>:(!notes.length||mode==='notebook')&&<EmptyState illustration="notes"
        title={notes.length?'Choose a note':'You currently have no notes'}
        action={<button className="wp-btn wp-btn-primary" onClick={addNote}>Add note</button>}/>}
    </div>
  </section>;
}
