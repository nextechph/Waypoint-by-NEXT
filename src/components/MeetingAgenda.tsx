import {useConfirmStore} from '../store/useConfirmStore';
import {CopyMeetingInvitation} from './CopyMeetingInvitation';
import {closeInvitation,createMeeting,rescheduleMeeting} from '../lib/meetingAdmission';
import {EmptyArt} from './wp/EmptyArt';
import {CalendarPlus,CaretDown,VideoCamera} from '@phosphor-icons/react';
import {useContext,useState,useEffect} from 'react';
import {OpenMeeting} from './MeetingHost';
import {addresses,createItem,saveAccount,type AccountItem} from '../lib/accounts';
import {meetingId,readableMeetingCode,roomLink} from '../lib/meetings';
import {useToastStore} from '../store/useToastStore';
import {useAuthStore} from '../store/useAuthStore';

export function MeetingAgenda({items,refresh,range,focus}:{items:AccountItem[];refresh:()=>Promise<void>;range?:[Date,Date];focus?:string}){
  const open=useContext(OpenMeeting);
  const toast=useToastStore(s=>s.showToast);
  const user=useAuthStore(s=>s.user)!;
  const [draft,setDraft]=useState<AccountItem>();
  const [when,setWhen]=useState('');
  const [guests,setGuests]=useState('');
  const [busy,setBusy]=useState(false);
  const meetings=items.filter(m=>m.kind==='meeting' && m.starts_at && roomLink(m.body) && !m.trashed)
    .filter(m=>range ? new Date(m.starts_at!)>=range[0] && new Date(m.starts_at!)<range[1]
      : m.id===focus || Date.parse(m.starts_at!)>Date.now()-86400000)
    .sort((a,b)=>a.starts_at!.localeCompare(b.starts_at!));
  function edit(m?:AccountItem){
    const date=m?new Date(m.starts_at!):new Date(Math.max(range?.[0].getTime()||0,Date.now()+3600000));
    setWhen(new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16));
    setGuests(m?.audience.join(', ')||'');
    setDraft(m || createItem(user,'meeting'));
  }
  async function save(m:AccountItem,remove=false){
    setBusy(true);
    try{
      const exists=items.some(i=>i.id===m.id);
      const startsAt=new Date(when).toISOString();
      if(remove){
        await closeInvitation(meetingId(m.body),user);
        await saveAccount(user,m,'delete');
      }else{
        const id=meetingId(m.body);
        const keepInvitation=exists&&readableMeetingCode.test(id);
        const body=keepInvitation?m.body:await createMeeting(user,{startsAt});
        if(keepInvitation&&startsAt!==m.starts_at)await rescheduleMeeting(id,user,startsAt);
        await saveAccount(user,{...m,body,title:m.title.trim(),audience:addresses(guests),starts_at:startsAt},exists?'edit':'add');
      }
      setDraft(undefined);await refresh();toast(remove?'Meeting canceled':'Meeting saved to Calendar','success');
    }catch(e){toast((e as Error).message,'error');}
    finally{setBusy(false);}
  }
  return <section className="vc-agenda">
    <header><strong>{range?'Meetings in this view':'Upcoming meetings'}</strong>
      <button className="wp-btn wp-btn-ghost" onClick={()=>edit()}><CalendarPlus size={17}/>Schedule meeting</button></header>
    {draft && <form onSubmit={e=>{e.preventDefault();if(!busy)save(draft);}}>
      <label>Meeting title<input required autoFocus maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <label>Local date and time<input type="datetime-local" required value={when} onChange={e=>setWhen(e.target.value)}/></label>
      <label>Invite by account email<input placeholder="Separate emails with commas" value={guests} onChange={e=>setGuests(e.target.value)}/></label>
      <div className="space-tools">
        <button type="button" className="wp-btn wp-btn-ghost" onClick={()=>setDraft(undefined)}>Cancel</button>
        <button disabled={busy || !draft.title.trim()} aria-busy={busy} className="wp-btn wp-btn-primary wp-progress-action">{busy?'Saving…':'Save meeting'}</button>
      </div>
    </form>}
    {meetings.map(m=><article key={m.id} className={focus===m.id?'selected':''}>
      {!range&&<time className="meet-date" dateTime={m.starts_at!}>{new Date(m.starts_at!).toLocaleDateString(undefined,{month:'short'})}<b>{new Date(m.starts_at!).getDate()}</b></time>}
      <div><strong>{m.title}</strong><small>{range?new Date(m.starts_at!).toLocaleString():new Date(m.starts_at!).toLocaleString(undefined,{weekday:'long',hour:'numeric',minute:'2-digit'})} · {m.author_id===user.id?'Organized by you':m.sender}</small></div>
      {m.author_id===user.id && <>
        <button className="wp-text-link" onClick={()=>edit(m)}>Edit</button>
        <button className="wp-text-link" disabled={busy} onClick={()=>useConfirmStore.getState().showConfirm({title:'Cancel meeting?',message:'This meeting will be removed from everyone’s schedule.',confirmText:'Cancel meeting',cancelText:'Keep meeting',onConfirm:()=>void save(m,true)})}>Cancel meeting</button>
      </>}
      <CopyMeetingInvitation name={m.author_id===user.id?user.name||'':m.author||m.sender} link={m.body}/>
      <button className="wp-btn wp-btn-primary" onClick={()=>open(m.body)}>Join</button>
    </article>)}
    {!meetings.length&&!draft&&!range && <div className="meet-empty"><EmptyArt kind="meetings" compact/><div><strong>No meetings scheduled</strong><small>New meetings will also appear on your calendar.</small></div></div>}
  </section>;
}

export function MeetingHistory({items}:{items:AccountItem[]}){
  const open=useContext(OpenMeeting);
  const user=useAuthStore(s=>s.user)!;
  const key='wp-history-'+user.id;
  const read=():{date:string;url:string;summary:string;ended?:boolean}[]=>{
    try{return JSON.parse(localStorage.getItem(key)||'[]');}catch{return [];}
  };
  const [history,setHistory]=useState(read);
  useEffect(()=>{
    const update=()=>setHistory(read());
    window.addEventListener('wp-meeting-history',update);
    return ()=>window.removeEventListener('wp-meeting-history',update);
  },[key]);
  if(!history.length)return null;
  return <section className="vc-agenda meet-history"><header><strong>Recent calls</strong>
    <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({title:'Clear recent calls?',message:'This deletes meeting history and minutes stored with it on this device.',confirmText:'Clear history',onConfirm:()=>{localStorage.removeItem(key);setHistory([]);}})}>Clear history</button></header>
    <div className="meet-records">{history.map(h=>{
      const date=new Date(h.date);
      const title=items.find(i=>i.kind==='meeting'&&i.body===h.url)?.title;
      const [,attendees,...notes]=h.summary.split('\n');
      return <details key={h.date}>
        <summary><VideoCamera size={19}/><span>{title||attendees?.replace(/^Attendees · /,'')||'Video call'}</span>
          <time dateTime={h.date}>{date.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time><CaretDown size={15}/></summary>
        <div className="meet-minutes">
          {title&&<small>{attendees}</small>}
          <p>{notes.join('\n').trim()||'No notes saved for this call.'}</p>
          {h.ended?<small>Meeting ended</small>:roomLink(h.url)&&<button className="wp-btn wp-btn-ghost" onClick={()=>open(h.url)}>Rejoin meeting</button>}
        </div>
      </details>;
    })}</div>
  </section>;
}
