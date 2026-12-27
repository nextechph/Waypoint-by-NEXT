import {DriveMenu,DriveDialog} from './DriveControls';
import {DotsThree,FolderPlus,FolderSimple,ShareNetwork,Star,Trash,Eye,ArrowCounterClockwise} from '@phosphor-icons/react';
import {createMeeting} from '../lib/meetingAdmission';
import {Fragment} from 'react';
import {useSlidingPill} from './ui/transitions';
import {useConfirmStore} from '../store/useConfirmStore';
import {MessageActions} from './MessageActions';
import {Paperclip,DownloadSimple,ArrowBendUpLeft,X,CaretLeft,PencilSimple,ChatCircleDots} from '@phosphor-icons/react';
import {Choice} from './ui/Select';
import {FileFolders} from './FileFolders';
import {SquaresFour,ListBullets,FileText} from '@phosphor-icons/react';
import {ChatPicker,Face,useChatPeople} from './ChatPeople';
import {VoiceMessage,VoicePlayer,isVoiceFile} from './VoiceMessage';
import {useContext,useEffect,useRef,useState} from 'react';
import {VideoCamera,PaperPlaneTilt,Plus,UploadSimple,Check,Phone,Microphone} from '@phosphor-icons/react';
import {accountUploadLimitBytes,accountUploadLimitMB,readAccountFile,createItem,addresses,participants,saveAccount,normalize,type AccountItem,type Account} from '../lib/accounts';
import {roomLink,meetingOrigin,directCallType,isRingingCall,DIRECT_CALL_RING_MS} from '../lib/meetings';
import {shared,downloadItem} from '../lib/projectItems';
import {supabase} from '../lib/supabase';
import {useToastStore} from '../store/useToastStore';
import {timeAgo} from '../lib/workspace';
import {formatBytes} from '../utils';
import {DirectCall,OpenMeeting} from './MeetingHost';
import {SpaceFiles} from './SpaceFiles';

export interface AccountProps {
  user:Account;
  items:AccountItem[];
  focus?:string;
  refresh:()=>Promise<void>;
  error?:string;
}

function useActions({user,refresh}:AccountProps){
  const [busy,setBusy]=useState(false);
  const toast=useToastStore(s=>s.showToast);
  async function run(action:()=>Promise<void>){
    if(busy)return;
    setBusy(true);
    try {await action();await refresh();}
    catch(e){toast((e as Error).message,'error');}
    finally {setBusy(false);}
  }
  const save=(item:AccountItem)=>run(()=>saveAccount(user,item,'edit'));
  return {busy,run,toast,save};
}

function People({user,value,set}:{user:Account;value:string;set:(v:string)=>void}){
  const [matches,setMatches]=useState<{email:string;name:string}[]>([]);
  const term=value.split(/[,;]/).pop()?.trim()||'';
  useEffect(()=>{
    let active=true;
    setMatches([]);
    if(!shared || term.length<3)return;
    const timer=setTimeout(async()=>{
      const {data}=await supabase.from('profiles').select('email,name').ilike(term.includes('@')?'email':'name','%'+term.replace(/[%_]/g,'')+'%').limit(6);
      if(active)setMatches((data||[]).filter(m=>normalize(m.email)!==normalize(user.email)));
    },300);
    return ()=>{active=false;clearTimeout(timer);};
  },[term,user.email]);
  return <div className="people-field">
    <input autoFocus aria-label="Recipients" placeholder={shared?'Find by name or email':'Email addresses, separated by commas'} value={value} onChange={e=>set(e.target.value)}/>
    {matches.map(m=><button type="button" className="wp-text-link" key={m.email} onClick={()=>set([...value.split(/[,;]/).slice(0,-1),m.email,''].join(', '))}>{m.name} · {m.email}</button>)}
  </div>;
}

export function DirectMessages(props:AccountProps){
  const {user,items,focus}=props;
  const {busy,run,toast}=useActions(props);
  const open=useContext(OpenMeeting);
  const dial=useContext(DirectCall);
  const messages=items.filter(i=>i.kind==='chat');
  const rooms=[...new Set(messages.map(m=>participants(m,user.email)))];
  const [mobileDetail,setMobileDetail]=useState(Boolean(focus));
  const [recipient,setRecipient]=useState<string|null>(null);
  const target=messages.find(m=>m.id===focus);
  const room=recipient??(target?participants(target,user.email):rooms[0]||'');
  const [to,setTo]=useState('');
  const people=useChatPeople(items,user.email,to);
  const [filter,setFilter]=useState('');
  const [text,setText]=useState('');
  const [editing,setEditing]=useState<AccountItem>();
  const [replyTo,setReplyTo]=useState<string>();
  const [attachmentDraft,setAttachmentDraft]=useState<File>();
  const attachmentInput=useRef<HTMLInputElement>(null);
  const [recording,setRecording]=useState(false);
  const [toolsOpen,setToolsOpen]=useState(false);
  const composer=useRef<HTMLTextAreaElement>(null);
  const log=useRef<HTMLDivElement>(null);
  const chat=messages.filter(m=>participants(m,user.email)===room).reverse();
  const messagesById=new Map(chat.map(message=>[message.id,message]));
  const replyTarget=replyTo?messagesById.get(replyTo):undefined;
  const senderName=(item:AccountItem)=>item.author_id===user.id?'yourself':people.label(item.sender);
  const quoteText=(item:AccountItem)=>roomLink(item.body)?(directCallType(item.folder)==='voice'?'Voice call':'Video call'):item.body.replace(/\s+/g,' ').trim().slice(0,180);
  function showOriginal(id:string){
    const original=document.getElementById('dm-message-'+id);
    if(!original)return;
    original.focus({preventScroll:true});
    original.scrollIntoView({block:'nearest'});
  }
  useEffect(()=>{
    if(!log.current)return;
    const match=focus && log.current.querySelector('[data-focused=true]');
    if(match)match.scrollIntoView({block:'nearest'});
    else log.current.scrollTop=log.current.scrollHeight;
  },[room,chat.length,focus,mobileDetail]);
  function select(name:string){setMobileDetail(true);setAttachmentDraft(undefined);setRecording(false);setToolsOpen(false);setReplyTo(undefined);setRecipient(name);setText('');setEditing(undefined);setTo('');}
  async function sendFile(file:File){
    if(!file.size || file.size>accountUploadLimitBytes){toast('Choose a nonempty file up to '+accountUploadLimitMB+' MB.','error');return false;}
    let sent=false;
    await run(async()=>{
      const item={...createItem(user,'file'),title:file.name,bytes:file.size,audience:addresses(room)};
      await saveAccount(user,item,'add',await readAccountFile(file));
      await saveAccount(user,{...createItem(user,'chat'),audience:addresses(room),title:item.id,body:/^Voice message\.(webm|ogg|mp4)$/.test(file.name)?'Voice message':'Shared '+file.name,folder:replyTarget?'reply:'+replyTarget.id:''},'add');
      setReplyTo(undefined);
      sent=true;
    });
    return sent;
  }
  function send(body:string,call?:'voice'|'video'){
    if((!call&&!body.trim())||!room)return;
    run(async()=>{
      if(call){
        const audience=addresses(room);
        const link=await createMeeting(user,{access:'invited',guests:audience});
        const invitation={...createItem(user,'chat'),audience,body:link,folder:call==='voice'?'direct-voice-call':'direct-call'};
        await saveAccount(user,invitation,'add');
        dial(invitation,people.label(room));
        return;
      }
      if(editing)await saveAccount(user,{...editing,body:body.trim()},'edit');
      else await saveAccount(user,{...createItem(user,'chat'),audience:addresses(room),body:body.trim(),folder:replyTarget?'reply:'+replyTarget.id:''},'add');
      setText('');setEditing(undefined);setReplyTo(undefined);
    });
  }
  return <section className="project-space account-chat">
    <div className={'chat-layout'+(mobileDetail?' seeing-thread':'')}>
      <aside aria-label="Conversations">
        <h2 className="dm-chats-title">Chats</h2>
        <div className="dm-chat-search-row">
          <input type="search" aria-label="Search chats" placeholder="Search chats" value={filter} onChange={e=>setFilter(e.target.value)}/>
          <button type="button" className="wp-btn wp-btn-ghost dm-icon-control" aria-label="New message" title="New message" onClick={()=>select('')}><PencilSimple size={20}/></button>
        </div>
        {!rooms.length&&<div className="dm-empty-chats"><ChatCircleDots size={24}/><strong>No chats yet</strong>
          <button className="wp-link sm" onClick={()=>select('')}>Start a conversation</button>
        </div>}
        {rooms.filter(r=>normalize(people.label(r)).includes(normalize(filter))||r.includes(normalize(filter))||messages.some(m=>participants(m,user.email)===r&&normalize(m.body).includes(normalize(filter)))).map(r=>{
          const latest=messages.find(m=>participants(m,user.email)===r);
          return <button className="dm-person" title={r} aria-pressed={room===r} key={r} onClick={()=>select(r)}>
            <Face name={people.label(r)}/><span><strong>{people.label(r)}</strong><small>{latest?.author_id===user.id?'You: ':''}{latest&&quoteText(latest)}</small></span>{latest&&<time dateTime={latest.created_at}>{timeAgo(latest.created_at)}</time>}
          </button>;
        })}
      </aside>
      {!room ? <div className="dm-picker-pane">
        <button className="wp-btn wp-btn-ghost dm-mobile-back" onClick={()=>setMobileDetail(false)}><CaretLeft size={17}/>Chats</button>
        <ChatPicker people={people} query={to} setQuery={setTo} open={select} me={user.email}/>
      </div> : <div className="conversation">
        <header><button className="wp-btn wp-btn-ghost dm-mobile-back dm-icon-control" aria-label="Back to chats" onClick={()=>setMobileDetail(false)}><CaretLeft size={20}/></button><Face name={people.label(room)}/><strong title={room}>{people.label(room)}</strong><button className="wp-btn wp-btn-ghost dm-icon-control" aria-label={'Voice call with '+people.label(room)} title={'Voice call with '+people.label(room)} disabled={busy||!meetingOrigin} onClick={()=>send('','voice')}><Phone size={20}/></button><button className="wp-btn wp-btn-ghost dm-icon-control" aria-label={'Video call with '+people.label(room)} title={'Video call with '+people.label(room)} disabled={busy || !meetingOrigin} onClick={()=>send('','video')}><VideoCamera size={20}/></button></header>
        <div className="message-log" role="log" ref={log}>
          {!chat.length && <p className="space-empty">Send the first message to start this conversation.</p>}
          {chat.map((m,index)=>{
            const attachment=m.title?items.find(i=>i.kind==='file'&&i.id===m.title&&!i.trashed):undefined;
            const voice=isVoiceFile(attachment);
            const callType=directCallType(m.folder);
            const callLabel=callType==='voice'?'voice call':'video call';
            const CallIcon=callType==='voice'?Phone:VideoCamera;
            const callExpired=callType&&(!isRingingCall(m.folder)||Date.parse(m.created_at)+DIRECT_CALL_RING_MS<=Date.now());
            const reference=m.folder?.startsWith('reply:')?m.folder.slice(6):undefined;
            const original=reference?messagesById.get(reference):undefined;
            const date=new Date(m.created_at);
            const previous=chat[index-1];
            const newDay=!previous||date.toDateString()!==new Date(previous.created_at).toDateString();
            const sameSender=!newDay&&previous.author_id===m.author_id;
            return <Fragment key={m.id}>
            {newDay&&<time className="dm-day" dateTime={m.created_at}>{date.toDateString()===new Date().toDateString()?'Today':date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</time>}
            <div className={'bubble'+(m.author_id===user.id?' mine':'')+(sameSender?' consecutive':'')} id={'dm-message-'+m.id} tabIndex={-1} data-focused={m.id===focus}>
            <div className="dm-message-meta">
              {!sameSender&&m.author_id!==user.id&&<small title={m.sender}>{people.label(m.sender)}</small>}
              <time dateTime={m.created_at}>{date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</time>
            </div>
            {reference&&(original?<button type="button" className="dm-quote" onClick={()=>showOriginal(original.id)}>
              <strong>Reply to {original.author_id===user.id?'you':people.label(original.sender)}</strong>
              <span>{quoteText(original)}</span>
            </button>:<span className="dm-quote">Original message unavailable</span>)}
            {roomLink(m.body)===m.body && m.body?<div className="dm-call-invite">
              <span>{m.author_id===user.id?(callType==='voice'?'Voice call with ':'Video call with ')+people.label(room):people.label(m.sender)+' invited you to a '+callLabel}</span>
              {callExpired?<small>Call ended</small>:<button className="wp-btn wp-btn-ghost dm-icon-control" aria-label={'Join '+callLabel} title={'Join '+callLabel} onClick={()=>callType?dial(m,people.label(room)):open(m.body)}><CallIcon size={19}/></button>}
            </div>:!voice&&<p>{m.body}</p>}
            {voice&&attachment&&<VoicePlayer file={attachment}/>}
            {m.title && !voice && <button className="wp-text-link" onClick={()=>{
              const file=items.find(i=>i.kind==='file' && i.id===m.title && !i.trashed);
              if(file)downloadItem(file).catch(()=>toast('File unavailable','error'));
              else toast('File unavailable','info');
            }}><DownloadSimple size={16}/>Download file</button>}
            <MessageActions
              reply={()=>{if(editing)setText('');setEditing(undefined);setReplyTo(m.id);composer.current?.focus();}}
              edit={m.author_id===user.id?()=>{setReplyTo(undefined);setEditing(m);setText(m.body);composer.current?.focus();}:undefined}
              remove={m.author_id===user.id?()=>useConfirmStore.getState().showConfirm({
                title:'Delete message?',
                message:'This message will be removed for everyone in the conversation.',
                confirmText:'Delete for everyone',
                variant:'danger',
                icon:'trash',
                onConfirm:()=>void run(async()=>{
                  await saveAccount(user,m,'delete');
                  toast('Message deleted','success');
                }),
              }):undefined}
            />
          </div></Fragment>;})}
        </div>
        {editing && <button className="wp-text-link" onClick={()=>select(room)}>Cancel edit</button>}
        {replyTarget&&<div className="dm-reply-preview">
          <ArrowBendUpLeft size={18} aria-hidden/>
          <div className="dm-quote"><strong>Replying to {senderName(replyTarget)}</strong><span>{quoteText(replyTarget)}</span></div>
          <button type="button" className="wp-btn wp-btn-ghost" aria-label="Cancel reply" onClick={()=>{setReplyTo(undefined);composer.current?.focus();}}><X size={16}/></button>
        </div>}
        <input ref={attachmentInput} type="file" hidden aria-label="Choose an attachment" onChange={e=>{
          const file=e.currentTarget.files?.[0];
          e.currentTarget.value='';
          if(!file)return;
          if(!file.size||file.size>accountUploadLimitBytes){toast('Choose a nonempty file up to '+accountUploadLimitMB+' MB.','error');return;}
          setAttachmentDraft(file);
        }}/>
        {attachmentDraft&&<div className="dm-reply-preview">
          <Paperclip size={18} aria-hidden/>
          <div className="dm-quote"><strong>{attachmentDraft.name}</strong><span>{formatBytes(attachmentDraft.size)}</span></div>
          <button type="button" className="wp-btn wp-btn-ghost" disabled={busy} aria-label="Remove attachment" onClick={()=>setAttachmentDraft(undefined)}><X size={16}/></button>
        </div>}
        {recording?<VoiceMessage key={room} busy={busy} send={sendFile} close={()=>setRecording(false)}/>:<footer className="dm-composer">
          <div className="dm-tools-wrap" onBlur={e=>{
            if(!e.currentTarget.contains(e.relatedTarget))setToolsOpen(false);
          }} onKeyDown={e=>{
            if(e.key==='Escape'&&toolsOpen){
              e.stopPropagation();
              setToolsOpen(false);
              e.currentTarget.querySelector('button')?.focus();
            }
          }}>
            <button type="button" className="wp-btn wp-btn-ghost dm-add" aria-label={toolsOpen?'Close message tools':'Open message tools'}
              aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}><Plus size={19}/></button>
            {toolsOpen&&<div className="wp-menu dm-attachments">
              <button type="button" className="wp-menu-item" disabled={busy} onClick={()=>{
                attachmentInput.current?.click();
                setToolsOpen(false);
              }}><Paperclip size={17}/>Attach file</button>
            </div>}
          </div>
          <textarea ref={composer} aria-label="Message" placeholder="Write a message…" rows={2} disabled={busy} value={text} onChange={e=>setText(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(attachmentDraft){void sendFile(attachmentDraft).then(sent=>{if(sent)setAttachmentDraft(undefined);});}else send(text);}}}/>
          {typeof MediaRecorder!=='undefined'&&!editing&&<button type="button" className="wp-btn wp-btn-ghost dm-icon-control" aria-label="Record voice message" title="Record voice message" disabled={busy} onClick={()=>{setToolsOpen(false);setRecording(true);}}><Microphone size={19}/></button>}
          <button className="wp-btn wp-btn-primary dm-icon-control wp-progress-action" aria-busy={busy} aria-label={attachmentDraft?'Send attachment':editing?'Save message':'Send message'} title={attachmentDraft?'Send attachment':editing?'Save message':'Send message'} disabled={busy||(!attachmentDraft&&!text.trim())} onClick={()=>{
            if(attachmentDraft)void sendFile(attachmentDraft).then(sent=>{if(sent)setAttachmentDraft(undefined);});
            else send(text);
          }}>{editing&&!attachmentDraft?<Check size={19}/>:<PaperPlaneTilt size={19}/>}</button>
        </footer>}
      </div>}
    </div>
  </section>;
}

export function Library(props:AccountProps & {notes?:boolean}){
  const {user,items,notes,focus}=props;
  const {busy,run,toast,save}=useActions(props);
  const all=items.filter(i=>i.kind===(notes?'note':'file'));
  const [tab,setTab]=useState('Mine');
  const [folder,setFolder]=useState('');
  const [query,setQuery]=useState('');
  const [sharing,setSharing]=useState('');
  const [to,setTo]=useState('');
  const [draft,setDraft]=useState<AccountItem>();
  const [allowEdit,setAllowEdit]=useState(false);
  const [grid,setGrid]=useState(false);
  const tabPill=useSlidingPill<HTMLDivElement>(tab,'[aria-pressed="true"]');
  const viewPill=useSlidingPill<HTMLDivElement>(grid,'[aria-pressed="true"]');
  const [target,setTarget]=useState(focus);
  const input=useRef<HTMLInputElement>(null);
  const mine=all.filter(i=>i.author_id===user.id);
  const groups=new Map<string,AccountItem[]>();
  for(const item of all){
    const key=item.series||item.id;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(item);
  }
  const [creatingFolder,setCreatingFolder]=useState(false);
  const [driveAction,setDriveAction]=useState<{id:string;type:'preview'|'rename'|'move'|'share';value?:string}>();
  const activeFile=all.find(file=>file.id===driveAction?.id);
  const activeVersions=activeFile?groups.get(activeFile.series||activeFile.id)?.filter(file=>!file.trashed)??[]:[];
  const [dragging,setDragging]=useState(false);
  const scoped=all.filter(i=>{
    if(target)return i.id===target;
    if(tab==='Trash')return i.trashed && groups.get(i.series||i.id)?.find(v=>v.trashed)?.id===i.id;
    if(i.trashed || groups.get(i.series||i.id)?.find(v=>!v.trashed)?.id!==i.id)return false;
    if(tab==='Mine' && i.author_id!==user.id)return false;
    if(tab==='Shared with me' && i.author_id===user.id)return false;
    if(tab==='Starred' && !i.starred)return false;
    return true;
  });
  const visible=scoped.filter(i=>target||((!folder||i.folder===folder)&&[i.title,i.body,i.sender,i.folder].join(' ').toLowerCase().includes(query.toLowerCase())));
  const size=formatBytes(mine.reduce((n,i)=>n+(i.bytes||0),0))||'0 B';
  function show(next:string){setCreatingFolder(false);setTarget('');setTab(next);setFolder('');setQuery('');}
  function upload(files:File[],prior?:AccountItem){
    run(async()=>{
      for(const f of files){
        if(!f.size || f.size>accountUploadLimitBytes){toast(f.name+' must contain data and be at most '+accountUploadLimitMB+' MB.','error');continue;}
        const item={...createItem(user,'file'),title:f.name,folder:prior?.folder??folder,bytes:f.size,
          audience:prior?.audience||[],series:prior?.series||prior?.id||crypto.randomUUID()};
        await saveAccount(user,item,'add',await readAccountFile(f));
        toast('Uploaded '+f.name,'success');
      }
      setTarget('');setQuery('');setTab('Mine');
    });
  }
  return <section className={'project-space account-library'+(!notes?' file-library':'')+(dragging?' dragging':'')}
    onDragOver={e=>{if(!notes){e.preventDefault();setDragging(true);}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragging(false);}}
    onDrop={e=>{if(!notes){e.preventDefault();setDragging(false);if(!busy&&e.dataTransfer.files.length)upload(Array.from(e.dataTransfer.files));}}}>
    <header>
      {notes?<div><h2>Shared notes</h2></div>:<small>{size} stored</small>}
      <input type="search" value={query} placeholder={notes?'Find notes':'Find files'} onChange={e=>{setTarget('');setQuery(e.target.value);}}/>
      {notes?<button className="wp-btn wp-btn-primary" disabled={!!draft} onClick={()=>setDraft(createItem(user,'note'))}>New shared note</button>
        :<DriveMenu label="New" icon={<Plus size={17}/>} primary disabled={busy}>{close=><>
          <button className="wp-menu-item" onClick={()=>{close();if(tab!=='Mine'||target)show('Mine');setCreatingFolder(true);}}><FolderPlus size={17}/>New folder</button>
          <button className="wp-menu-item" onClick={()=>{close();input.current?.click();}}><UploadSimple size={17}/>Upload files</button>
        </>}</DriveMenu>}
      <input type="file" hidden multiple ref={input} onChange={e=>{upload(Array.from(e.target.files||[]));e.target.value='';}}/>
    </header>
    <div className="space-tools">
      <div ref={tabPill.barRef} className="ux-pills wp-glide">{tabPill.pill}{['Mine','Shared with me','Recent','Starred','Trash'].map(t=><button key={t} aria-pressed={!target&&tab===t} onClick={()=>show(t)}>{!notes&&t==='Mine'?'My files':t}</button>)}</div>
      <div ref={viewPill.barRef} className="ux-pills library-view wp-glide">{viewPill.pill}{[false,true].map(g=><button key={String(g)} aria-label={g?'Grid view':'List view'} aria-pressed={grid===g} onClick={()=>setGrid(g)}>{g?<SquaresFour size={18}/>:<ListBullets size={18}/>}</button>)}</div>
    </div>
    {draft && <div className="space-compose">
      <input autoFocus aria-label="Account note title" placeholder="Note title" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>
      <textarea rows={7} aria-label="Account note text" placeholder="Private until you share it" value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value})}/>
      <footer><button className="wp-btn wp-btn-ghost" onClick={()=>setDraft(undefined)}>Cancel</button>
        <button className="wp-btn wp-btn-primary" disabled={busy||!draft.title.trim()} onClick={()=>run(async()=>{
          const own=draft.author_id===user.id;
          await saveAccount(user,draft,!own||all.some(i=>i.id===draft.id)?'edit':'add');
          setDraft(undefined);show(own?'Mine':'Shared with me');
        })}>Save note</button></footer>
    </div>}
    {!notes&&!target&&tab!=='Trash'&&<FileFolders key={tab} account={user.id} personal={tab==='Mine'} folder={folder} query={query}
      creating={creatingFolder} closeCreate={()=>setCreatingFolder(false)} paths={scoped.map(i=>i.folder||'')} navigate={f=>{setFolder(f);setQuery('');}} busy={busy} browse={()=>input.current?.click()}/>}
    {notes&&!target&&tab!=='Trash'&&<div className="space-upload">
      <Choice aria-label="Folder" value={folder} onChange={choice=>setFolder(choice)}>
        <option value="">All folders</option>
        {[...new Set([...all.map(i=>i.folder),folder].filter(Boolean))].sort().map(f=><option key={f}>{f}</option>)}
      </Choice>
    </div>}
    {!visible.length&&(notes||tab!=='Mine'||query||target)&&<p className="space-empty">{query?'No matches found.':tab==='Shared with me'?'Items shared with you will appear here.':tab==='Mine'&&!folder&&!target?'Save a note, then choose who can see it.':'No matching items.'}</p>}
    {!notes&&visible.length>0&&<strong className="library-count">Files · {visible.length}</strong>}
    <div className={'account-results'+(grid?' grid-view':'')}>
    {visible.map(i=>{
      const owner=i.author_id===user.id;
      const versions=groups.get(i.series||i.id)!.filter(v=>v.trashed===i.trashed);
      const trash=(remove:boolean)=>run(async()=>{
        for(const v of versions)await saveAccount(user,{...v,trashed:remove},'edit');
      });
      function removePermanently(){
        useConfirmStore.getState().showConfirm({
          title:'Delete permanently?',
          message:'This file and its versions will be permanently deleted.',
          confirmText:'Delete forever',
          variant:'danger',
          icon:'trash',
          onConfirm:()=>void run(async()=>{for(const version of versions)await saveAccount(user,version,'delete');}),
        });
      }
      if(!notes)return <article key={i.id} className="drive-file">
        <button type="button" className="drive-file-open" disabled={i.trashed} onClick={()=>setDriveAction({id:i.id,type:'preview'})}>
          <FileText size={29} weight="duotone"/>
          <span><strong>{i.title}</strong><small>{formatBytes(i.bytes)} · {timeAgo(i.updated_at)}{i.starred?' · Starred':''}</small></span>
        </button>
        <DriveMenu label={'Actions for '+i.title} icon={<DotsThree size={20} weight="bold"/>} disabled={busy}>{close=><>
          {i.trashed?<>{owner&&<>
            <button className="wp-menu-item" onClick={()=>{close();void trash(false);}}><ArrowCounterClockwise size={17}/>Restore</button>
            <button className="wp-menu-item danger" onClick={()=>{close();removePermanently();}}><Trash size={17}/>Delete forever</button>
          </>}</>:<>
            <button className="wp-menu-item" onClick={()=>{close();setDriveAction({id:i.id,type:'preview'});}}><Eye size={17}/>Open preview</button>
            <button className="wp-menu-item" onClick={()=>{close();void downloadItem(i).catch(()=>toast('Download failed','error'));}}><DownloadSimple size={17}/>Download</button>
            {owner&&<>
              <div className="wp-menu-sep"/>
              <button className="wp-menu-item" onClick={()=>{close();setTo(i.audience.join(', '));setDriveAction({id:i.id,type:'share'});}}><ShareNetwork size={17}/>Share</button>
              <button className="wp-menu-item" onClick={()=>{close();void save({...i,starred:!i.starred});}}><Star size={17}/>{i.starred?'Remove star':'Add star'}</button>
              <button className="wp-menu-item" onClick={()=>{close();setDriveAction({id:i.id,type:'rename',value:i.title});}}><PencilSimple size={17}/>Rename</button>
              <button className="wp-menu-item" onClick={()=>{close();setDriveAction({id:i.id,type:'move',value:i.folder});}}><FolderSimple size={17}/>Move to folder</button>
              <button className="wp-menu-item danger" onClick={()=>{close();void trash(true);}}><Trash size={17}/>Move to trash</button>
            </>}
          </>}
        </>}</DriveMenu>
      </article>;
      return <article key={i.id}>
        <header>{!notes&&<FileText size={26} weight="duotone"/>}<strong>{i.starred?'★ ':''}{i.title}</strong>
          <small>{i.folder && i.folder+' · '}{!notes && formatBytes(i.bytes)+' · '}{timeAgo(i.updated_at)} · {owner?(i.audience.length?'Shared with '+i.audience.length:'Private'):i.sender}</small>
        </header>
        {i.trashed?<footer>
          <button className="wp-text-link" onClick={()=>trash(false)}>Restore</button>
          <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({
            title:'Delete permanently?',
            message:'This item and its versions will be permanently deleted.',
            confirmText:'Delete forever',
            variant:'danger',
            icon:'trash',
            onConfirm:()=>void run(async()=>{for(const version of versions)await saveAccount(user,version,'delete');}),
          })}>Delete forever</button>
        </footer>:<>
          {notes?<p>{i.body}</p>:<SpaceFiles item={i} versions={versions} replace={owner?f=>upload([f],i):undefined}/>}
          <footer>
            {!notes && <button className="wp-text-link" onClick={()=>downloadItem(i).catch(()=>toast('Download failed','error'))}>Download</button>}
            {notes && (owner || i.editable) && <button className="wp-text-link" disabled={!!draft} onClick={()=>setDraft(i)}>Edit</button>}
            {owner && <>
              <button className="wp-text-link" onClick={()=>{setSharing(i.id);setAllowEdit(!!i.editable);setTo(i.audience.join(', '));}}>Share</button>
              <button className="wp-text-link" onClick={()=>save({...i,starred:!i.starred})}>{i.starred?'Unstar':'Star'}</button>
              <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({title:'Rename note',message:'',variant:'primary',confirmText:'Rename',field:{label:'Name',value:i.title,required:true},onConfirm:title=>save({...i,title})})}>Rename</button>
              <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({title:'Move note',message:'Leave the folder blank to move this note to the top level.',variant:'primary',confirmText:'Move',field:{label:'Folder',value:i.folder},onConfirm:folder=>save({...i,folder})})}>Move</button>
              <button className="wp-text-link" onClick={()=>trash(true)}>Move to trash</button>
            </>}
          </footer>
          {sharing===i.id && <div className="space-compose">
            <small>Recipient emails · {notes?'Shared note':'Download access to all versions'} · Clear to revoke access</small>
            {notes && <Choice aria-label="Note permissions" value={allowEdit?'edit':'read'} onChange={choice=>setAllowEdit(choice==='edit')}>
              <option value="read">Can view</option><option value="edit">Can edit</option>
            </Choice>}
            <People user={user} value={to} set={setTo}/>
            <footer><button className="wp-btn wp-btn-ghost" onClick={()=>setSharing('')}>Cancel</button>
              <button className="wp-btn wp-btn-primary" disabled={busy} onClick={()=>run(async()=>{
                for(const v of versions)await saveAccount(user,{...v,audience:addresses(to),editable:notes && allowEdit},'edit');
                setSharing('');toast('Sharing updated','success');
              })}>Save access</button></footer>
          </div>}
        </>}
      </article>;
    })}
    </div>
    {driveAction&&activeFile&&<DriveDialog
      title={driveAction.type==='preview'?activeFile.title:driveAction.type==='share'?'Share file':driveAction.type==='rename'?'Rename file':'Move to folder'}
      close={()=>setDriveAction(undefined)} busy={busy}>
      {driveAction.type==='preview'?<>
        <SpaceFiles key={activeFile.id} item={activeFile} versions={activeVersions} openPreview
          replace={activeFile.author_id===user.id?file=>{upload([file],activeFile);setDriveAction(undefined);}:undefined}/>
        <button className="wp-btn wp-btn-ghost" onClick={()=>void downloadItem(activeFile).catch(()=>toast('Download failed','error'))}><DownloadSimple size={17}/>Download</button>
      </>:<form onSubmit={event=>{
        event.preventDefault();
        if(busy)return;
        const value=driveAction.value?.trim()??'';
        if(driveAction.type==='rename'&&!value)return;
        void run(async()=>{
          for(const version of activeVersions){
            const patch=driveAction.type==='share'?{audience:addresses(to)}:driveAction.type==='rename'?{title:value}:{folder:value};
            await saveAccount(user,{...version,...patch},'edit');
          }
          setDriveAction(undefined);
          toast(driveAction.type==='share'?'Sharing updated':driveAction.type==='rename'?'File renamed':'File moved','success');
        });
      }}>
        {driveAction.type==='share'?<People user={user} value={to} set={setTo}/>:
          <label>{driveAction.type==='rename'?'File name':'Folder path'}<input autoFocus value={driveAction.value||''}
            placeholder={driveAction.type==='move'?'Leave blank for My files':undefined}
            onChange={event=>setDriveAction({...driveAction,value:event.target.value})}/></label>}
        <button className="wp-btn wp-btn-primary" disabled={busy||(driveAction.type==='rename'&&!driveAction.value?.trim())}>{driveAction.type==='move'?'Move':'Save'}</button>
      </form>}
    </DriveDialog>}
  </section>;
}
