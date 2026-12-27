import {CopyMeetingInvitation} from '../CopyMeetingInvitation';
import {createMeeting,isMeetingActive} from '../../lib/meetingAdmission';
import {localDemoEnabled} from '../../lib/supabase';
import {Choice} from '../ui/Select';
import {MeetingAgenda,MeetingHistory} from '../MeetingAgenda';
import type {AccountItem} from '../../lib/accounts';
import { OpenMeeting } from '../MeetingHost';
import { useContext, useState, useEffect } from 'react';
import { VideoCamera, Copy, LinkSimple, ArrowRight, Keyboard, LockSimple } from '@phosphor-icons/react';
import { meetingOrigin, meetingId, pastedMeetingLink } from '../../lib/meetings';
import { canEditBoard, useWorkspace } from '../../lib/workspace';
import { writeItem } from '../../lib/projectItems';
import { useToastStore } from '../../store/useToastStore';

function LocalTime(){
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),10000);
    return ()=>clearInterval(timer);
  },[]);
  return <time dateTime={now.toISOString()}>
    <span>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</span>
    <strong>{now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</strong>
  </time>;
}

export default function MeetingsPage({initialBoard,openChat,items,refresh,focus}:{items:AccountItem[];refresh:()=>Promise<void>;focus?:string;initialBoard?:string;openChat:(id:string)=>void}) {
  const open=useContext(OpenMeeting);
  const {user, boards} = useWorkspace();
  const projects = boards.filter(b=>canEditBoard(b,user?.email));
  const [board,setBoard]=useState(initialBoard || '');
  const [invite,setInvite]=useState('');
  const [link,setLink]=useState('');
  const [busy,setBusy]=useState(false);
  const toast=useToastStore(s=>s.showToast);
  const join=pastedMeetingLink(invite);
  const project=projects.find(p=>p.id===board);
  async function send() {
    if(!user || !link || !project || busy)return;
    setBusy(true);
    try {
      await writeItem({id:crypto.randomUUID(),board_id:project.id,kind:'chat',author:user.name||user.email,
        author_id:user.id,sender:user.email.trim().toLowerCase(),title:'',body:link,folder:'general',
        bytes:0,revision:'',updated_at:''},'insert');
      toast('Meeting posted in '+project.name+' · #general','success');
      openChat(project.id);
    } catch { toast('Could not post the meeting. You can still copy the link.','error'); }
    finally {setBusy(false);}
  }
  async function createInvitation(start:boolean){
    if(!user||busy)return;
    setBusy(true);
    try{
      const invitation=link&&await isMeetingActive(meetingId(link))?link:await createMeeting(user);
      setLink(invitation);
      if(start)open(invitation);
    }catch(error){toast((error as Error).message,'error');}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    function clearEnded(event:Event){
      const ended=(event as CustomEvent<string>).detail;
      setLink(current=>meetingId(current)===ended?'':current);
    }
    window.addEventListener('wp-meeting-ended',clearEnded);
    return ()=>window.removeEventListener('wp-meeting-ended',clearEnded);
  },[]);
  const localDemo=localDemoEnabled;
  return <div className="wp-page"><div className="wp-page-inner meet-home">
    <header className="wp-hero compact"><h1 className="wp-display md">Meetings</h1>
    </header>
    {!meetingOrigin ? <p>Configure a valid HTTPS meeting origin.</p> : <section className="meet-deck">
      <div className="meet-scene">
        <LocalTime/>
        <div className="space-tools">
          <button className="wp-btn meet-start" disabled={busy} onClick={()=>void createInvitation(true)}><VideoCamera weight="fill" size={18}/>Start meeting</button>
          <button className="wp-btn meet-invite" aria-expanded={!!link} disabled={busy} onClick={()=>{if(link)setLink('');else void createInvitation(false);}}><LinkSimple size={18}/>{link?'Clear link':'Create meeting link'}</button>
        </div>
      </div>
      {link&&<div className="meet-share">
        <strong>Meeting code <code className="meet-code">{meetingId(link)}</code></strong>
        <small><LockSimple size={14}/> {localDemo?'Open this link in another tab to test your call.':'Guests need your approval before they can join.'}</small>
        <div className="space-tools">
          <input aria-label="Meeting link" readOnly value={link} onFocus={e=>e.target.select()}/>
            <CopyMeetingInvitation name={user?.name||''} link={link}/>

            <button className="wp-btn wp-btn-ghost" onClick={async()=>{
              try {await navigator.clipboard.writeText(link);toast('Meeting link copied','success');}
              catch {toast('Select the link and copy it manually.','info');}
            }}><Copy size={16}/>Copy link</button>
            <button className="wp-btn wp-btn-ghost" onClick={async()=>{
              try {await navigator.clipboard.writeText(meetingId(link));toast('Meeting code copied','success');}
              catch {toast('Select and copy the code above.','info');}
            }}>Copy code</button>
          </div>
          {!!projects.length && <div className="space-tools">
            <label htmlFor="meeting-project">Share with a project</label>
            <Choice id="meeting-project" value={project?.id || ''} onChange={choice=>setBoard(choice)}>
              <option value="">Choose a project</option>{projects.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
            </Choice>
            <button disabled={!project || busy} className="wp-btn wp-btn-ghost" onClick={send}>Post link in #general</button>
          </div>}
      </div>}
      <form className="meet-join" onSubmit={e=>{e.preventDefault();if(join)open(join);}}>
        <label htmlFor="meeting-invite"><Keyboard size={21}/>Join a meeting</label>
        <input id="meeting-invite" placeholder="Paste an invitation, link, or code" value={invite} onChange={e=>setInvite(e.target.value)}
          onPaste={event=>{
            const link=pastedMeetingLink(event.clipboardData.getData('text'));
            if(link){event.preventDefault();setInvite(link);}
          }}/>
        <button className="wp-btn wp-btn-ghost" disabled={!join}>Join call <ArrowRight size={16}/></button>
        {invite&&!join&&<small role="alert">Enter a valid Waypoint invitation.</small>}
      </form>
    </section>}
    <MeetingAgenda items={items} refresh={refresh} focus={focus}/>
    <MeetingHistory items={items}/>
  </div></div>;
}
