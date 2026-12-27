import {useConfirmStore} from '../store/useConfirmStore';
import {processCameraBackground,type CameraBackground} from '../lib/cameraBackground';
import {ShareScreenControl,type ShareSurface} from './ShareScreenControl';
import {CopyMeetingInvitation} from './CopyMeetingInvitation';
import {requestAdmission,waitingGuests,decideAdmission,withdrawAdmission,isMeetingActive,endMeeting,type AdmissionRequest} from '../lib/meetingAdmission';
import {recordMeeting,downloadMeetingArtifact,type MeetingRecording} from '../lib/meetingRecording';
import {Record,Stop,DownloadSimple,X,FloppyDisk,PaperPlaneTilt,ArrowRight,LockSimple,ImageSquare} from '@phosphor-icons/react';
import {meetingReactions,ReactionPicker,ReactionBurst,type MeetingReaction} from './MeetingReactions';
import {localDemoEnabled} from '../lib/supabase';
import {Choice} from './ui/Select';
import {motion,useReducedMotion} from 'framer-motion';
import {callLayout} from '../lib/motion';
import {createContext, useEffect, useRef, useState, type ReactNode,type CSSProperties} from 'react';
import {Camera,Microphone,MicrophoneSlash,VideoCamera,VideoCameraSlash,Hand,Phone,ChatCircle,Users,NotePencil,PhoneDisconnect,Minus,ArrowsOut,FolderOpen} from '@phosphor-icons/react';
import {incomingMeeting,meetingId,roomLink,directCallType,isRingingCall,DIRECT_CALL_RING_MS} from '../lib/meetings';
import {localRoom,type Events,type Signal,type Media,type Source,type Connection,type Peer} from '../lib/call';
import {useToastStore} from '../store/useToastStore';
import {useAuthStore} from '../store/useAuthStore';
import {useWorkStore} from '../store/useWorkStore';
import {canEditBoard,useWorkspace} from '../lib/workspace';
import {accountUploadLimitBytes,accountUploadLimitMB,createItem,readAccountFile,saveAccount,listAccount,addresses,type AccountItem} from '../lib/accounts';

export const OpenMeeting=createContext<(url:string)=>void>(()=>{});
export const DirectCall=createContext<(invitation:AccountItem,name:string)=>void>(()=>{});

export function MeetingHost({children,items,refresh}:{children:ReactNode;items:AccountItem[];refresh:()=>Promise<void>}){
  const user=useAuthStore(s=>s.user);
  const [url,setUrl]=useState(incomingMeeting);
  const [direct,setDirect]=useState<{invitation:AccountItem;name:string;outgoing:boolean}>();
  const [handled,setHandled]=useState<string[]>([]);
  const [now,setNow]=useState(Date.now);
  const incoming=items.find(item=>item.kind==='chat'&&isRingingCall(item.folder)&&
    item.author_id!==user?.id&&item.audience.includes(user?.email.toLowerCase()||'')&&
    Date.parse(item.created_at)+DIRECT_CALL_RING_MS>Math.max(now,Date.now())&&roomLink(item.body)===item.body&&!handled.includes(item.id));
  useEffect(()=>{
    if(!incoming)return;
    const timer=window.setTimeout(()=>setNow(Date.now()),Math.max(0,Date.parse(incoming.created_at)+DIRECT_CALL_RING_MS-Date.now()));
    return ()=>clearTimeout(timer);
  },[incoming?.id]);
  function open(link:string){
    if(!link || roomLink(link)!==link)return;
    const openInvitation=()=>{setDirect(undefined);setUrl(link);};
    if(url&&url!==link){
      useConfirmStore.getState().showConfirm({
        title:'Switch meetings?',message:'You’ll leave the current room and open the new invitation.',
        confirmText:'Switch meetings',variant:'primary',onConfirm:openInvitation,
      });
    }else openInvitation();
  }
  function dial(invitation:AccountItem,name:string){
    if(url)return;
    setHandled(ids=>[...ids,invitation.id]);
    setDirect({invitation,name,outgoing:invitation.author_id===user?.id});
    setUrl(invitation.body);
  }
  function close(){
    const outgoing=direct?.outgoing?(items.find(item=>item.id===direct.invitation.id)??direct.invitation):undefined;
    setUrl('');
    setDirect(undefined);
    if(user&&outgoing&&isRingingCall(outgoing.folder)){
      void saveAccount(user,{...outgoing,folder:outgoing.folder+'-ended'},'edit').then(refresh).catch(()=>{});
    }
  }
  const caller=incoming&&(incoming.author!==incoming.sender?incoming.author:incoming.sender.split('@')[0].replace(/[._+-]+/g,' '));
  const incomingKind=directCallType(incoming?.folder);
  const IncomingIcon=incomingKind==='voice'?Phone:VideoCamera;
  const incomingLabel='Incoming '+incomingKind+' call';
  return <OpenMeeting.Provider value={open}><DirectCall.Provider value={dial}>{children}
    {!url&&incoming&&<section className="dm-ringing" aria-label={incomingLabel}>
      <div className="dm-ring-avatar"><IncomingIcon size={24}/></div>
      <div><small>{incomingLabel}</small><strong>{caller}</strong></div>
      <button className="wp-btn dm-answer" aria-label={'Accept '+incomingKind+' call'} title={'Accept '+incomingKind+' call'} onClick={()=>dial(incoming,caller||'Caller')}><IncomingIcon size={20}/></button>
      <button className="wp-btn dm-decline" aria-label={'Decline '+incomingKind+' call'} title={'Decline '+incomingKind+' call'} onClick={()=>setHandled(ids=>[...ids,incoming.id])}><PhoneDisconnect size={20}/></button>
    </section>}
    {url&&<Call key={url} url={url} close={close} direct={direct} refresh={refresh}/>}
  </DirectCall.Provider></OpenMeeting.Provider>;
}

function Playback({track,audio=false,onAspect,pauseWhenHidden=false}:{track:MediaStreamTrack;audio?:boolean;onAspect?:(ratio:number)=>void;pauseWhenHidden?:boolean}){
  const ref=useRef<HTMLVideoElement>(null);
  const [blocked,setBlocked]=useState(false);
  useEffect(()=>{
    const el=ref.current!;
    el.srcObject=new MediaStream([track]);
    el.play().catch(()=>{if(audio)setBlocked(true);});
    return ()=>{el.srcObject=null;};
  },[track,audio]);
  useEffect(()=>{
    if(!pauseWhenHidden)return;
    const video=ref.current!;
    const update=()=>{
      if(document.hidden)video.pause();
      else void video.play().catch(()=>{});
    };
    update();
    document.addEventListener('visibilitychange',update);
    return ()=>{
      document.removeEventListener('visibilitychange',update);
      if(video.srcObject)void video.play().catch(()=>{});
    };
  },[track,pauseWhenHidden]);
  function reportAspect(){
    const video=ref.current;
    if(video?.videoWidth&&video.videoHeight)onAspect?.(video.videoWidth/video.videoHeight);
  }
  return <><video ref={ref} autoPlay playsInline muted={!audio} hidden={audio} onLoadedMetadata={reportAspect} onResize={reportAspect}/>
    {blocked && <button className="wp-btn wp-btn-primary" onClick={()=>ref.current?.play().then(()=>setBlocked(false))}>Enable sound</button>}</>;
}

async function captureScreen(surface?:ShareSurface){
  type FocusController={setFocusBehavior:(behavior:'no-focus-change')=>void};
  const CaptureController=(window as Window & {CaptureController?:new()=>FocusController}).CaptureController;
  const options:DisplayMediaStreamOptions & {controller?:FocusController}={
    video:{displaySurface:surface,width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:surface==='browser'?24:30}},
  };
  if(CaptureController){
    try{
      const controller=new CaptureController();
      controller.setFocusBehavior('no-focus-change');
      options.controller=controller;
    }catch{/* Screen capture still works when the browser cannot retain focus. */}
  }
  const stream=await navigator.mediaDevices.getDisplayMedia(options);
  const [track]=stream.getVideoTracks();
  if(track){
    const browserTab=(track.getSettings().displaySurface??surface)==='browser';
    track.contentHint=browserTab?'motion':'detail';
    // Apply caps after the picker. Display capture does not accept max constraints on every browser.
    await track.applyConstraints({width:{max:1920},height:{max:1080},frameRate:{max:browserTab?24:30}}).catch(()=>{});
  }
  return stream;
}

function SharedStage({track,name,pauseWhenHidden}:{track:MediaStreamTrack;name:string;pauseWhenHidden:boolean}){
  const [ratio,setRatio]=useState(()=>{
    const {width,height}=track.getSettings();
    return width&&height?width/height:16/9;
  });
  return <div className="vc-share-space">
    <div className="vc-tile vc-present" style={{'--share-ratio':ratio} as CSSProperties}>
      <Playback track={track} onAspect={setRatio} pauseWhenHidden={pauseWhenHidden}/>
      <small>{name} is presenting</small>
    </div>
  </div>;
}

function Tile({peer,local,raised}:{peer:Peer;local?:boolean;raised?:boolean}){
  const reduce=useReducedMotion();
  return <motion.div layoutId={local&&!reduce?'waypoint-self-preview':undefined}
    transition={callLayout} data-self={local||undefined} className={'vc-tile'+(peer.speaking?' speaking':'')}>
    {peer.media.camera?<Playback track={peer.media.camera}/>:<span className="vc-initial">{peer.name.slice(0,1).toUpperCase()}</span>}
    {!local && peer.media.mic && <Playback audio track={peer.media.mic}/>}
    <small>{raised && <Hand size={16}/>} {!peer.media.mic && <MicrophoneSlash size={15}/>} {peer.name}{local?' (you)':''}</small>
  </motion.div>;
}
type Panel='Chat'|'People'|'Notes'|'Files';
const panels=[['Chat',ChatCircle],['People',Users],['Notes',NotePencil],['Files',FolderOpen]] as const;

function Call({url,close,direct,refresh}:{url:string;close:()=>void;refresh:()=>Promise<void>;direct?:{invitation:AccountItem;name:string;outgoing:boolean}}){
  const user=useAuthStore(s=>s.user)!;
  const {boards}=useWorkspace();
  const toast=useToastStore(s=>s.showToast);
  const voiceOnly=directCallType(direct?.invitation.folder)==='voice';
  const CallIcon=voiceOnly?Phone:VideoCamera;
  const reduce=useReducedMotion();
  const [waiting,setWaiting]=useState(false);
  const waitingRef=useRef(false);
  const leaveDialog=useRef<HTMLDialogElement>(null);
  const [exitOptions,setExitOptions]=useState(false);
  const [ending,setEnding]=useState(false);
  const endingRef=useRef(false);
  const closingRef=useRef(false);
  const notifyClosed=useRef(()=>{});
  const [isHost,setIsHost]=useState(false);
  const [admissions,setAdmissions]=useState<AdmissionRequest[]>([]);
  const [deciding,setDeciding]=useState<string>();
  const [joining,setJoining]=useState(false);
  const [compact,minimize]=useState(false);
  const stage=useRef<HTMLDivElement>(null);
  const recording=useRef<MeetingRecording | undefined>(undefined);
  const lastRecorders=useRef(new Map<string,{name:string;seen:number}>());
  const [recorders,setRecorders]=useState<string[]>([]);
  const recordingDialog=useRef<HTMLDialogElement>(null);
  const [recordingPrompt,setRecordingPrompt]=useState(false);
  const [recordingNotice,setRecordingNotice]=useState('');
  const [recordingStarting,setRecordingStarting]=useState(false);
  const [recordingFile,setRecordingFile]=useState<File>();
  const [recordingActive,setRecordingActive]=useState(false);
  const [minutesTitle,setMinutesTitle]=useState('');
  const [joined,setJoined]=useState(false);
  const [busy,setBusy]=useState(false);
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [selection,select]=useState({mic:'',camera:''});
  const [media,setMedia]=useState<Media>({});
  const streams=useRef<Media>({});
  const [cameraStarting,setCameraStarting]=useState(false);
  const [background,setBackground]=useState<CameraBackground>('none');
  const backgroundDialog=useRef<HTMLDialogElement>(null);
  const backgroundInput=useRef<HTMLInputElement>(null);
  const customBackground=useRef<string>(undefined);
  const cameraProcessor=useRef<Awaited<ReturnType<typeof processCameraBackground>>>(undefined);
  const releaseCamera=useRef<() => void>(undefined);
  const alive=useRef(true);
  const link=useRef<Connection | undefined>(undefined);
  const [people,setPeople]=useState<Peer[]>([]);
  const handAudio=useRef<AudioContext | undefined>(undefined);
  const raisedHands=useRef(new Set<string>());
  const lastChime=useRef(-Infinity);
  const [reactions,setReactions]=useState<MeetingReaction[]>([]);
  const [hands,setHands]=useState<Record<string,boolean>>({});
  const [panel,setPanel]=useState<Panel|null>(null);
  const [message,setMessage]=useState('');
  const [messages,setMessages]=useState<{name:string;text:string}[]>([]);
  const [unread,setUnread]=useState(0);
  const [adding,setAdding]=useState(false);
  const [boardId,setBoard]=useState('');
  const [task,setTask]=useState('');
  const [tasks,setTasks]=useState<string[]>([]);
  const [files,setFiles]=useState<AccountItem[]>([]);
  const [recipients,setRecipients]=useState('');
  const [status,setStatus]=useState('');
  const draftKey='wp-call-'+user.id+'-'+meetingId(url);
  const [notes,setNotes]=useState(()=>sessionStorage.getItem(draftKey)||'');
  const started=useRef(new Date());
  const attendees=useRef(new Set([user.name||'You']));
  const local:Peer={id:'self',name:user.name||'You',media};
  const all=[local,...people];
  const screen=all.find(p=>p.media.screen);
  const cloud=!localDemoEnabled;
  useEffect(()=>{
    alive.current=true;
    const stop=()=>{
      alive.current=false;
      if(waitingRef.current){
        waitingRef.current=false;
        void withdrawAdmission(meetingId(url),user).catch(()=>{});
      }
      recording.current?.stop();
      recording.current=undefined;
      if(handAudio.current){
        void handAudio.current.close().catch(()=>{});
        handAudio.current=undefined;
      }
      link.current?.close();
      releaseCamera.current?.();
      if(customBackground.current)URL.revokeObjectURL(customBackground.current);
      Object.values(streams.current).forEach(t=>t.stop());
    };
    window.addEventListener('pagehide',stop);
    return ()=>{window.removeEventListener('pagehide',stop);stop();};
  },[]);
  useEffect(()=>{
    if(panel==='Files')listAccount(user).then(rows=>setFiles(rows.filter(i=>i.kind==='file'&&!i.trashed&&i.author_id===user.id))).catch(()=>toast('Drive unavailable','error'));
    if(panel==='Chat')setUnread(0);
  },[panel,user]);
  useEffect(()=>{
    try {sessionStorage.setItem(draftKey,notes);}catch{/* Editing remains available. */}
  },[draftKey,notes]);
  const answered=useRef(false);
  useEffect(()=>{
    if(!direct)return;
    const timer=window.setTimeout(()=>void join(),0);
    return ()=>clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!direct?.outgoing)return;
    if(people.length)answered.current=true;
    if(answered.current)return;
    const timer=window.setTimeout(()=>{
      toast('No answer','info');
      close();
    },Math.max(0,Date.parse(direct.invitation.created_at)+DIRECT_CALL_RING_MS-Date.now()));
    return ()=>clearTimeout(timer);
  },[direct,people.length,close,toast]);
  useEffect(()=>{
    const dialog=recordingDialog.current;
    if(dialog&&!dialog.open)dialog.showModal();
    return ()=>dialog?.close();
  },[recordingPrompt,recordingNotice]);
  useEffect(()=>{
    if(!joined||!isHost||direct)return;
    let active=true;
    async function update(){
      try{
        const pending=await waitingGuests(meetingId(url),user);
        if(active)setAdmissions(pending);
      }catch{/* Retry on the next interval. */}
    }
    void update();
    const timer=window.setInterval(update,1500);
    return ()=>{active=false;clearInterval(timer);};
  },[joined,isHost,direct,url,user]);
  async function decide(guest:string,admit:boolean){
    setDeciding(guest);
    try{
      await decideAdmission(meetingId(url),user,guest,admit?'admitted':'declined');
      setAdmissions(current=>current.filter(item=>item.guest_id!==guest));
    }catch{toast('Could not update the waiting room','error');}
    finally{setDeciding(undefined);}
  }

  useEffect(()=>{
    const dialog=leaveDialog.current;
    if(dialog&&!dialog.open)dialog.showModal();
    return ()=>dialog?.close();
  },[exitOptions]);
  useEffect(()=>{
    if(!joined||direct)return;
    let watching=true;
    async function check(){
      try{
        const active=await isMeetingActive(meetingId(url));
        if(watching&&!active&&!endingRef.current){
          watching=false;
          notifyClosed.current();
        }
      }catch{/* Keep the call connected through temporary network errors. */}
    }
    const timer=window.setInterval(check,2500);
    function onStorage(event:StorageEvent){
      if(event.key==='wp-meeting-room-'+meetingId(url))void check();
    }
    if(!cloud)window.addEventListener('storage',onStorage);
    return ()=>{watching=false;clearInterval(timer);window.removeEventListener('storage',onStorage);};
  },[joined,direct,url]);
  function exitClosedMeeting(){
    if(closingRef.current)return;
    window.dispatchEvent(new CustomEvent('wp-meeting-ended',{detail:meetingId(url)}));
    toast('The host ended the meeting','info');
    finishCall(true);
  }
  notifyClosed.current=exitClosedMeeting;
  function chooseExit(){
    if(joined&&isHost&&!direct){setExitOptions(true);return;}
    leave();
  }
  async function endForEveryone(){
    endingRef.current=true;
    setEnding(true);
    try{
      await endMeeting(meetingId(url),user);
      window.dispatchEvent(new CustomEvent('wp-meeting-ended',{detail:meetingId(url)}));
      toast('Meeting ended. The invitation link is closed.','success');
      finishCall(true);
    }catch{
      toast('Could not end the meeting. Try again.','error');
    }finally{
      endingRef.current=false;
      setEnding(false);
    }
  }
  function audioTracks(){
    return all.flatMap(peer=>peer.media.mic?[peer.media.mic]:[]);
  }
  useEffect(()=>{
    recording.current?.updateAudio(audioTracks());
  },[media,people]);
  useEffect(()=>{
    if(!joined||direct)return;
    const interval=window.setInterval(()=>{
      if(recording.current)void link.current?.send({type:'recording',value:'on'}).catch(()=>{});
      let changed=false;
      for(const [id,state] of lastRecorders.current){
        if(Date.now()-state.seen>15000){lastRecorders.current.delete(id);changed=true;}
      }
      if(changed)setRecorders(Array.from(lastRecorders.current.values(),state=>state.name));
    },4000);
    return ()=>clearInterval(interval);
  },[joined,direct]);
  function stopRecording(){
    recording.current?.stop();
    recording.current=undefined;
    setRecordingActive(false);
    void link.current?.send({type:'recording',value:'off'}).catch(()=>{});
  }
  async function saveRecording(blob:Blob,recordedAt:Date){
    const timestamp=recordedAt.toISOString().slice(0,19).replace('T',' ').replace(/:/g,'-');
    const file=new File([blob],'Waypoint meeting '+timestamp+' UTC.mp4',{type:blob.type});
    if(alive.current)setRecordingFile(file);
    const download={label:'Download recording',onClick:()=>downloadMeetingArtifact(file,file.name)};
    if(file.size>accountUploadLimitBytes){
      toast('This recording exceeds Drive’s '+accountUploadLimitMB+' MB file limit. Download a copy to keep it.','warning',30000,download);
      return;
    }
    try{
      const item={...createItem(user,'file'),title:file.name,folder:'Meeting recordings',bytes:file.size};
      await saveAccount(user,item,'add',await readAccountFile(file));
    }catch{
      toast('Could not save this recording to Drive. Download a copy to keep it.','error',30000,download);
      return;
    }
    toast('Recording saved to Drive','success');
    void refresh().catch(()=>{});
  }
  async function startRecording(){
    setRecordingPrompt(false);
    setRecordingStarting(true);
    const recordedAt=new Date();
    try{
      const capture=await recordMeeting(()=>stage.current,audioTracks(),async()=>{
        if(!alive.current||!link.current)throw Error('Meeting ended');
        await link.current.send({type:'recording',value:'on'});
      },blob=>void saveRecording(blob,recordedAt),()=>{
        stopRecording();
        toast('Meeting recording stopped unexpectedly','error');
      },()=>streams.current.screen?.readyState==='live');
      if(!alive.current){capture.stop();return;}
      recording.current=capture;
      setRecordingActive(true);
    }catch(error){
      void link.current?.send({type:'recording',value:'off'}).catch(()=>{});
      toast(error instanceof DOMException&&error.name==='NotSupportedError'
        ?'MP4 recording is unavailable in this browser. Try a browser that supports MP4 recording.'
        :'Could not start meeting recording','error');
    }finally{if(alive.current)setRecordingStarting(false);}
  }
  function summary(){
    return [started.current.toLocaleString(), 'Attendees · '+[...attendees.current].join(', '),notes.trim(),
      tasks.length?'Action items\n'+tasks.map(t=>'- '+t).join('\n'):''].filter(Boolean).join('\n\n');
  }
  function leave(){
    finishCall();
  }
  function finishCall(ended=false){
    if(closingRef.current)return;
    closingRef.current=true;
    if(recording.current)stopRecording();
    if(joined){
      const key='wp-history-'+user.id;
      try {
        const history=JSON.parse(localStorage.getItem(key)||'[]');
        localStorage.setItem(key,JSON.stringify([{url,date:started.current.toISOString(),summary:summary(),ended},...history].slice(0,30)));
        window.dispatchEvent(new Event('wp-meeting-history'));
      }catch{toast('Could not store meeting history.','error');}
    }
    const current=new URL(window.location.href);
    current.searchParams.delete('meeting');
    current.searchParams.delete('m');
    window.history.replaceState({},'',current);
    close();
  }
  async function toggle(source:Source,device?:string,surface?:ShareSurface,effect=background){
    if(busy)return;
    setBusy(true);setStatus('');
    let captured:MediaStreamTrack|undefined;
    try{
      const current=streams.current[source];
      if(current){
        if(source==='camera')releaseCamera.current?.();
        current.stop();delete streams.current[source];
        setMedia({...streams.current});
        await link.current?.set(source);
        if(device===undefined)return;
      }
      if(source==='camera')setCameraStarting(true);
      const selectedDevice=device??(source==='screen'?'':selection[source]);
      const constraint=selectedDevice?{deviceId:{exact:selectedDevice}}:true;
      const stream=source==='screen'?await captureScreen(surface):
        await navigator.mediaDevices.getUserMedia(source==='mic'?{audio:constraint}:{video:constraint});
      const raw=captured=stream.getTracks()[0];
      if(!alive.current){raw.stop();return;}
      let track=raw;
      if(source==='camera'&&effect!=='none'){
        releaseCamera.current=()=>raw.stop();
        const processed=await processCameraBackground(raw,effect);
        if(!alive.current){processed.dispose();raw.stop();return;}
        cameraProcessor.current=processed;
        releaseCamera.current=()=>{
          cameraProcessor.current=undefined;
          processed.dispose();
          raw.stop();
        };
        if(raw.readyState!=='live')throw new Error('Camera disconnected.');
        track=processed.track;
      }else if(source==='camera'){
        releaseCamera.current=()=>raw.stop();
      }
      streams.current[source]=track;
      const onEnded=()=>{
        if(streams.current[source]!==track)return;
        if(source==='camera')releaseCamera.current?.();
        delete streams.current[source];setMedia({...streams.current});
        void link.current?.set(source).catch(()=>setStatus('Sharing stopped.'));
      };
      raw.onended=onEnded;
      track.onended=onEnded;
      setMedia({...streams.current});
      await link.current?.set(source,track);
      void navigator.mediaDevices.enumerateDevices().then(setDevices).catch(()=>{});
    }catch{
      captured?.stop();
      if(source==='camera')releaseCamera.current?.();
      streams.current[source]?.stop();delete streams.current[source];setMedia({...streams.current});
      if(source==='camera'&&effect!=='none'){
        setStatus('Could not start the camera with this background. Choose another effect or try again.');
      }else{
        setStatus('Could not enable '+source+'. Check device access and try again.');
      }
    }finally{
      if(source==='camera')setCameraStarting(false);
      setBusy(false);
    }
  }
  async function chooseBackground(effect:CameraBackground){
    backgroundDialog.current?.close();
    if(background===effect)return true;
    setStatus('');
    const processor=cameraProcessor.current;
    if(processor){
      setBusy(true);
      try{
        await processor.apply(effect);
      }catch{
        setStatus('Could not apply this camera background.');
        return false;
      }finally{setBusy(false);}
    }else if(streams.current.camera){
      void toggle('camera',selection.camera,undefined,effect);
    }
    setBackground(effect);
    return true;
  }
  async function uploadBackground(file:File){
    const image=URL.createObjectURL(file);
    try{
      const preview=new Image();
      preview.src=image;
      await preview.decode();
      if(!alive.current||!backgroundDialog.current?.open){URL.revokeObjectURL(image);return;}
      if(!await chooseBackground({image})||!alive.current){URL.revokeObjectURL(image);return;}
      if(customBackground.current)URL.revokeObjectURL(customBackground.current);
      customBackground.current=image;
    }catch{
      URL.revokeObjectURL(image);
      toast('Choose a valid background image.','error');
    }
  }
  function playHandCue(){
    const audio=handAudio.current;
    const now=performance.now();
    if(!audio||audio.state!=='running'||now-lastChime.current<250)return;
    lastChime.current=now;
    const start=audio.currentTime;
    for(const [index,frequency] of [660,880].entries()){
      const tone=audio.createOscillator();
      const volume=audio.createGain();
      const at=start+index*.075;
      tone.frequency.value=frequency;
      volume.gain.setValueAtTime(0,at);
      volume.gain.linearRampToValueAtTime(.065,at+.012);
      volume.gain.exponentialRampToValueAtTime(.001,at+.13);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at+.14);
      tone.onended=()=>{tone.disconnect();volume.disconnect();};
    }
  }
  function receive(id:string,name:string,s:Signal){
    if(s.type==='hand'){
      const up=s.value==='up';
      if(up){
        if(!raisedHands.current.has(id))playHandCue();
        raisedHands.current.add(id);
      }else raisedHands.current.delete(id);
      setHands(h=>({...h,[id]:up}));
    }
    else if(s.type==='recording'){
      if(s.value==='on'){
        if(!lastRecorders.current.has(id))setRecordingNotice(name+' is recording this meeting.');
        lastRecorders.current.set(id,{name,seen:Date.now()});
      }else if(s.value==='off'){
        lastRecorders.current.delete(id);
      }
      setRecorders(Array.from(lastRecorders.current.values(),state=>state.name));
    }
    else if(s.type==='reaction'){
      const reaction=meetingReactions.find(option=>option.emoji===s.value);
      if(reaction){
        const burst={...reaction,id:crypto.randomUUID(),sender:name.slice(0,60)};
        setReactions(current=>[...current.slice(-5),burst]);
      }
    }
    else {
      setMessages(prev=>[...prev,{name,text:s.value}]);
      if(id!=='self')setUnread(n=>n+1);
    }
  }
  async function join(){
    if(busy)return;
    setBusy(true);setStatus('');
    setJoining(true);
    if(!direct&&typeof AudioContext!=='undefined'){
      try {
        handAudio.current??=new AudioContext();
        void handAudio.current.resume().catch(()=>{});
      }catch{/* Hand indicators remain available if audio is blocked. */}
    }
    const events:Events={
      people(peers){peers.forEach(p=>attendees.current.add(p.name));setPeople(peers);},
      signal:receive,
      ended(){
        if(!alive.current||endingRef.current)return;
        if(direct){toast('Call disconnected','info');close();return;}
        void isMeetingActive(meetingId(url)).then(active=>{
          if(!alive.current||endingRef.current)return;
          if(!active)notifyClosed.current();
          else {toast('Meeting disconnected','info');close();}
        }).catch(()=>{if(alive.current)close();});
      }
    };
    try{
      const id=meetingId(url);
      let admission=await requestAdmission(id,user);
      while(admission.status==='pending'&&alive.current){
        waitingRef.current=true;
        setWaiting(true);
        await new Promise(resolve=>window.setTimeout(resolve,1500));
        if(!alive.current)return;
        admission=await requestAdmission(id,user);
      }
      if(!alive.current){
        if(admission.status==='pending')void withdrawAdmission(id,user).catch(()=>{});
        return;
      }
      waitingRef.current=false;
      setWaiting(false);
      if(admission.status!=='admitted'){
        setStatus(admission.status==='declined'?'The invitation is restricted or the host declined your request.':'This meeting link is unavailable or expired. Ask the host for a new invitation.');
        return;
      }
      setIsHost(Boolean(admission.host));
      if(cloud&&(!admission.url||!admission.token))throw Error('Missing meeting access');
      const connection=cloud?await (await import('../lib/hostedRoom')).hostedRoom({url:admission.url!,token:admission.token!},events):localRoom(id,local.name,events);
      if(!alive.current){connection.close();return;}
      link.current=connection;
      if(direct){
        try {
          const media=await navigator.mediaDevices.getUserMedia({audio:true,video:!voiceOnly});
          if(!alive.current){media.getTracks().forEach(track=>track.stop());connection.close();return;}
          for(const track of media.getTracks())streams.current[track.kind==='video'?'camera':'mic']=track;
          setMedia({...streams.current});
        }catch{setStatus(voiceOnly?'Microphone unavailable. Use the call controls to retry.':'Camera or microphone unavailable. Use the call controls to retry.');}
      }
      for(const src of ['camera','mic'] as const)if(streams.current[src])await connection.set(src,streams.current[src]);
      started.current=new Date();setJoined(true);
    }catch(e){
      link.current?.close();link.current=undefined;
      setStatus(cloud?'Could not connect. Check sign-in and the LiveKit meeting service.':'This browser could not open the local room.');
    }finally{
      if(waitingRef.current){
        waitingRef.current=false;
        void withdrawAdmission(meetingId(url),user).catch(()=>{});
      }
      setWaiting(false);setBusy(false);setJoining(false);
    }
  }
  async function send(type:Signal['type'],value:string){
    if(!value.trim()||!link.current)return;
    try{
      await link.current.send({type,value});
      receive('self','You',{type,value});
      if(type==='text')setMessage('');
    }catch{toast('Message could not be sent','error');}
  }
  const controls=<>
    {([['mic',Microphone,MicrophoneSlash],['camera',VideoCamera,VideoCameraSlash]] as const).filter(([s])=>!voiceOnly||s==='mic').map(([s,On,Off])=>{
      const label=s==='mic'?'Microphone':'Camera';
      return <button key={s} type="button" disabled={busy} aria-pressed={!!media[s]} aria-label={label}
        title={label+(media[s]?' on':' off')} className="wp-btn wp-btn-ghost vc-control" onClick={()=>toggle(s)}>
        {media[s]?<On size={20}/>:<Off size={20}/>}
        <span>{s==='mic'?'Mic':'Camera'}</span>
      </button>;
    })}
  </>;
  const backgroundControl=!direct&&<button type="button" className="wp-btn wp-btn-ghost vc-control"
    aria-label="Camera background" aria-haspopup="dialog" title="Camera background" disabled={busy}
    onClick={()=>backgroundDialog.current?.showModal()}>
    <ImageSquare size={20}/><span>Background</span>
  </button>;
  return <motion.section layout={!reduce} layoutDependency={compact} transition={callLayout}
    initial={{opacity:reduce?1:0}} animate={{opacity:1,transition:{duration:0.16}}}
    className={'call-window native-call'+(compact?' compact':'')} aria-label={direct?(voiceOnly?'Voice call':'Video call'):'Video meeting'}>
    <header>
      <strong>{joined?<span className="vc-connected" role="status" aria-label="Connected"/>:<CallIcon size={20}/>}{direct?direct.name:compact?'In call':joined?isHost?'Waypoint meeting · Host':'Waypoint meeting':'Before you join'}</strong>
      <span className="vc-recording-status" role="status">
        {(recordingActive||recorders.length>0)&&<span className="vc-recording-badge" title={recordingActive?'You are recording':recorders.join(', ')+' · Recording'}>
          <span className="vc-recording-dot" aria-hidden="true"/>
          {recordingActive?'You’re recording':'Recording'}
        </span>}
      </span>
    </header>
    {!direct&&<dialog ref={backgroundDialog} className="wp-dialog vc-recording-dialog" aria-labelledby="vc-background-title">
      <form method="dialog" className="wp-dialog-heading">
        <h2 id="vc-background-title">Camera background</h2>
        <button className="wp-btn wp-btn-ghost wp-dialog-close" aria-label="Close"><X size={18}/></button>
      </form>
      <div className="vc-background-options" role="group" aria-label="Background effects">
        {([['none','Original'],['blur','Blur'],['studio','Studio']] as const).map(([effect,label])=>
          <button type="button" key={effect} className="wp-btn wp-btn-ghost" aria-pressed={background===effect}
            disabled={busy} onClick={()=>chooseBackground(effect)}>{label}</button>
        )}
        <button type="button" className="wp-btn wp-btn-ghost" aria-pressed={typeof background==='object'}
          disabled={busy} onClick={()=>backgroundInput.current?.click()}><ImageSquare size={17}/>Custom image</button>
      </div>
      <input ref={backgroundInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event=>{
        const file=event.target.files?.[0];
        event.target.value='';
        if(file)void uploadBackground(file);
      }}/>
    </dialog>}
    {exitOptions&&<dialog ref={leaveDialog} className="wp-dialog vc-recording-dialog" aria-labelledby="vc-exit-title" onCancel={event=>{
      event.preventDefault();if(!ending)setExitOptions(false);
    }}>
      <h2 id="vc-exit-title">Leave meeting?</h2>
      <p>Leave to let others continue. Ending the meeting disconnects everyone and closes the invitation link.</p>
      <div className="space-tools">
        <button type="button" autoFocus className="wp-btn wp-btn-ghost" disabled={ending} onClick={()=>setExitOptions(false)}>Cancel</button>
        <button type="button" className="wp-btn wp-btn-ghost" disabled={ending} onClick={leave}>Leave meeting</button>
        <button type="button" className="wp-btn vc-leave wp-progress-action" aria-busy={ending} disabled={ending} onClick={()=>void endForEveryone()}>{ending?'Ending…':'End for everyone'}</button>
      </div>
    </dialog>}
    {admissions.length>0&&<section className="vc-waiting-room" aria-label="Waiting room">
      <strong>Waiting to join</strong>
      {admissions.map(guest=><div key={guest.guest_id} className="vc-waiting-guest">
        <span>{guest.guest_name}<small>{guest.guest_email}</small></span>
        <button className="wp-btn wp-btn-ghost" disabled={!!deciding} onClick={()=>void decide(guest.guest_id,false)}>Decline</button>
        <button className="wp-btn wp-btn-primary" disabled={!!deciding} onClick={()=>void decide(guest.guest_id,true)}>Admit</button>
      </div>)}
    </section>}
    {(recordingPrompt||recordingNotice)&&<dialog ref={recordingDialog} className="wp-dialog vc-recording-dialog"
      role="alertdialog" aria-labelledby="vc-recording-title" onCancel={event=>{
        event.preventDefault();setRecordingPrompt(false);setRecordingNotice('');
      }}>
        <h2 id="vc-recording-title">{recordingPrompt?'Record this meeting?':'Meeting recording'}</h2>
        <p>{recordingPrompt?'Everyone in the meeting will be notified. The recording captures the meeting stage and participant audio and saves to your Drive when you stop.':recordingNotice}</p>
        <div className="space-tools">
          {recordingPrompt?<><button autoFocus className="wp-btn wp-btn-ghost" onClick={()=>setRecordingPrompt(false)}>Cancel</button>
            <button className="wp-btn wp-btn-primary" onClick={()=>void startRecording()}><Record size={17}/>Start recording</button></>:
            <button autoFocus className="wp-btn wp-btn-primary" onClick={()=>setRecordingNotice('')}>Got it</button>}
        </div>
    </dialog>}
    {status && <p role="alert">{status}</p>}
    {direct&&(!joined||!people.length)?<div className="dm-dial-screen">
      <div className="dm-ring-avatar"><CallIcon size={36}/></div>
      <h2>{direct.name}</h2>
      <p role="status">{!joined&&status?'Call unavailable':joined&&direct.outgoing&&!answered.current?'Calling…':answered.current?'Waiting for participants…':'Connecting…'}</p>
      <div className="space-tools">{joined&&controls}
        <button className="wp-btn dm-decline" aria-label="End call" title="End call" onClick={leave}><PhoneDisconnect size={21}/></button>
      </div>
    </div>:!joined ? <div className="vc-lobby" aria-busy={joining}>
      <div className="vc-lobby-preview">
        <Tile peer={local} local/>
        <span className="vc-preview-status">
          {local.media.camera?<VideoCamera size={15}/>:<VideoCameraSlash size={15}/>}
          {local.media.camera?'Camera preview':cameraStarting?'Starting camera…':'Camera off'}
        </span>
        <div className="space-tools vc-preview-controls">{controls}{backgroundControl}</div>
      </div>
      <section>
        <h2 aria-live="polite">{waiting?'Waiting for the host':joining?'Joining meeting…':'Ready to join?'}</h2>
        <p className="vc-lobby-admission"><LockSimple size={16} aria-hidden/>{waiting?'Your request was sent. You’ll join when the host admits you.':'Guests need host approval before joining.'}</p>
        <div className="vc-lobby-devices">
        {(['camera','mic'] as const).map(s=><label key={s}><span>{s==='mic'?<Microphone size={16} aria-hidden/>:<VideoCamera size={16} aria-hidden/>}{s==='mic'?'Microphone':'Camera'}</span>
          <Choice value={selection[s]} onChange={choice=>{const id=choice;select({...selection,[s]:id});if(media[s])toggle(s,id);}} disabled={busy}>
            <option value="">System default</option>
            {devices.filter(d=>d.kind===(s==='mic'?'audioinput':'videoinput')&&d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||s+' '+(i+1)}</option>)}
          </Choice>
        </label>)}
        </div>
        <div className="space-tools vc-lobby-actions">
          <button className="wp-btn wp-btn-primary wp-progress-action" aria-busy={joining} disabled={busy} onClick={join}>{joining?<><span className="vc-pulse" aria-hidden/>{waiting?'Request sent':'Connecting…'}</>:<>Join meeting <ArrowRight size={18} aria-hidden/></>}</button>
          <CopyMeetingInvitation name={user.name||''} link={url}/>
          <button className="wp-btn wp-btn-ghost" onClick={leave}>Cancel</button>
        </div>
      </section>
    </div> : <>
      <div className="vc-body">
        <div className="vc-reaction-stage">
          {reactions.map(reaction=><ReactionBurst key={reaction.id} reaction={reaction}
            remove={id=>setReactions(current=>current.filter(item=>item.id!==id))}/>)}
        </div>
        <div ref={stage} className={'vc-grid'+(screen?' sharing':'')}>
          {screen?.media.screen&&<SharedStage key={screen.media.screen.id} track={screen.media.screen} name={screen.name}
            pauseWhenHidden={screen.id==='self'&&!recordingActive}/>}
          {screen?.media.screen?<div className="vc-share-people" aria-label="Meeting participants">
            {all.map(p=><Tile key={p.id} peer={p} local={p.id==='self'} raised={hands[p.id]}/>)}
          </div>:all.map(p=><Tile key={p.id} peer={p} local={p.id==='self'} raised={hands[p.id]}/>)}
        </div>
        {panel && !compact && <aside key={panel} className="vc-panel" aria-label={panel}
          onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setPanel(null);}}}>
          <header><strong>{panel}</strong><button type="button" className="wp-btn wp-btn-ghost vc-panel-icon" aria-label={'Close '+panel} title={'Close '+panel} onClick={()=>setPanel(null)}><X size={20}/></button></header>
          <div className="vc-panel-content">
          {panel==='People'&&<>
            <div className="vc-people-heading"><span>In this meeting</span><strong>{all.length}</strong></div>
            <ul className="vc-people-list">
              {all.map(peer=>{
                const self=peer.id==='self';
                const Mic=peer.media.mic?Microphone:MicrophoneSlash;
                const CameraStatus=peer.media.camera?VideoCamera:VideoCameraSlash;
                const initials=peer.name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join('').toUpperCase();
                return <li key={peer.id} className={peer.speaking?'vc-person speaking':'vc-person'}>
                  <span className="vc-person-avatar" aria-hidden>{initials||'?'}</span>
                  <div className="vc-person-details">
                    <strong title={peer.name}>{peer.name}{self?' (you)':''}</strong>
                    {self&&isHost?<small>Host</small>:peer.speaking?<small>Speaking</small>:null}
                  </div>
                  <div className="vc-person-status">
                    {hands[peer.id]&&<span className="vc-person-hand" title="Hand raised"><Hand size={17} aria-label="Hand raised"/></span>}
                    <span title={peer.media.mic?'Microphone on':'Microphone muted'}><Mic size={17} aria-label={peer.media.mic?'Microphone on':'Microphone muted'}/></span>
                    <span title={peer.media.camera?'Camera on':'Camera off'}><CameraStatus size={17} aria-label={peer.media.camera?'Camera on':'Camera off'}/></span>
                  </div>
                </li>;
              })}
            </ul>
          </>}
          {panel==='Chat' && <>
            <div className="vc-log" role="log">{messages.map((m,i)=><p key={i}><strong>{m.name}</strong> {m.text}</p>)}</div>
            <form onSubmit={e=>{e.preventDefault();send('text',message);}}><input aria-label="Call message" placeholder="Message everyone" maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)}/>
              <button className="wp-btn wp-btn-primary vc-panel-icon" aria-label="Send message" title="Send message"><PaperPlaneTilt size={18}/></button></form>
          </>}
          {panel==='Notes' && <>
            <h3>Meeting minutes</h3>
            <input aria-label="Minutes title" placeholder="Minutes title" value={minutesTitle} onChange={e=>setMinutesTitle(e.target.value)}/>
            <small>Include decisions, next steps, and action items.</small>
            <textarea rows={7} placeholder="Decisions and next steps" value={notes} onChange={e=>setNotes(e.target.value)}/>
            <div className="space-tools vc-minutes-actions">
            <button type="button" className="wp-btn wp-btn-ghost vc-panel-icon" aria-label="Save minutes to Notes" title="Save minutes to Notes" onClick={async()=>{
              try{await saveAccount(user,{...createItem(user,'note'),title:minutesTitle.trim()||'Meeting minutes · '+started.current.toLocaleDateString(),body:summary()},'add');toast('Saved to account notes','success');}
              catch{toast('Unable to save minutes','error');}
            }}><FloppyDisk size={20}/></button>
            <button type="button" className="wp-btn wp-btn-ghost vc-panel-icon" aria-label="Download minutes" title="Download minutes" onClick={()=>downloadMeetingArtifact(
              new Blob(['# '+(minutesTitle.trim()||'Meeting minutes')+'\n\n'+summary()],{type:'text/markdown;charset=utf-8'}),
              'Waypoint minutes '+started.current.toISOString().slice(0,10)+'.md'
            )}><DownloadSimple size={20}/></button>
            </div>
            <Choice aria-label="Project for task" value={boardId} onChange={choice=>setBoard(choice)}><option value="">Action item only</option><option value="personal">Personal task</option>
              {boards.filter(b=>canEditBoard(b,user.email)).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
            </Choice>
            <input placeholder="Action item" value={task} onChange={e=>setTask(e.target.value)}/>
            <button disabled={adding||!task.trim()} className="wp-btn wp-btn-primary" onClick={async()=>{
              if(boardId==='personal'){
                setAdding(true);
                try{await saveAccount(user,{...createItem(user,'task'),title:task.trim()},'add');}
                catch{toast('Could not save personal task','error');return;}
                finally{setAdding(false);}
              }else if(boardId)useWorkStore.getState().addInboxCard(task.trim(),boardId);
              setTasks(t=>[...t,task.trim()]);setTask('');
            }}>{boardId==='personal'?'Add personal task':boardId?'Add backlog task':'Add action item'}</button>
            {tasks.map((t,i)=><p key={i}>• {t}</p>)}
          </>}
          {panel==='Files' && <>
            <p>Share a file from your library with specific email addresses.</p>
            <input placeholder="Viewer emails" value={recipients} onChange={e=>setRecipients(e.target.value)}/>
            {!files.length && <small>Upload files in Drive, then reopen this panel.</small>}
            {files.map(f=><button key={f.id} className="wp-text-link" disabled={!recipients.trim()} onClick={async()=>{
              try{
                const audience=[...new Set([...f.audience,...addresses(recipients)])];
                await saveAccount(user,{...f,audience},'edit');
                toast('Shared '+f.title,'success');setRecipients('');setPanel(null);
              }catch{toast('Check recipients and file permissions.','error');}
            }}>Share {f.title}</button>)}
          </>}
          </div>
        </aside>}
      </div>
      <footer className="vc-toolbar">
        <div className="vc-dock" role="toolbar" aria-label="Meeting controls">
        <div className="vc-control-group" role="group" aria-label="Devices">
          {controls}
          {!compact&&backgroundControl}
          {!compact&&!direct&&<ShareScreenControl sharing={!!media.screen} disabled={busy}
            onShare={surface=>void toggle('screen',undefined,surface)} onStop={()=>void toggle('screen')}/>}
        </div>
        {!compact&&!direct&&<div className="vc-control-group" role="group" aria-label="Engagement">
          <button className="wp-btn wp-btn-ghost vc-control" aria-pressed={!!hands.self} aria-label={hands.self?'Lower hand':'Raise hand'}
            title={hands.self?'Lower hand':'Raise hand'} onClick={()=>void send('hand',hands.self?'down':'up')}><Hand size={20}/><span>Hand</span></button>
          <ReactionPicker send={emoji=>void send('reaction',emoji)}/>
          <button className="wp-btn wp-btn-ghost vc-control" disabled={recordingStarting} aria-pressed={recordingActive}
            aria-label={recordingActive?'Stop recording':'Record'} title={recordingActive?'Stop recording':'Record meeting'}
            onClick={()=>recordingActive?stopRecording():setRecordingPrompt(true)}>
            {recordingActive?<Stop size={20}/>:<Record size={20}/>}<span>{recordingStarting?'Starting…':recordingActive?'Stop':'Record'}</span>
          </button>
        </div>}
        {!compact&&!direct&&<div className="vc-control-group" role="group" aria-label="Meeting panels">
          {panels.map(([title,Icon])=><button key={title} aria-pressed={panel===title}
            aria-label={title+(title==='Chat'&&unread?' · '+unread+' unread':'')} title={title}
            className="wp-btn wp-btn-ghost vc-control" onClick={()=>setPanel(panel===title?null:title)}>
            <Icon size={20}/><span>{title}</span>
            {(title==='People'||(title==='Chat'&&unread>0))&&<small className="vc-control-count">{title==='People'?all.length:unread}</small>}
          </button>)}
        </div>}
        <div className="vc-control-group" role="group" aria-label="Call options">
          {!compact&&!direct&&<CopyMeetingInvitation inDock name={user.name||''} link={url}/>}
          {recordingFile&&<button className="wp-btn wp-btn-ghost vc-control" aria-label="Download recording" title="Download recording" onClick={()=>downloadMeetingArtifact(recordingFile,recordingFile.name)}><DownloadSimple size={20}/><span>Download</span></button>}
          <button className="wp-btn wp-btn-ghost vc-control" aria-label={compact?'Return':'Minimize'} title={compact?'Return to meeting':'Minimize meeting'} onClick={()=>minimize(!compact)}>
            {compact?<ArrowsOut size={20}/>:<Minus size={20}/>}<span>{compact?'Return':'Minimize'}</span>
          </button>
        </div>
        <button className="wp-btn vc-leave vc-control" onClick={chooseExit} aria-label={isHost&&!direct?'Leave or end meeting':'Leave'}
          title={isHost&&!direct?'Leave or end meeting':'Leave'}><PhoneDisconnect size={21}/><span>Leave</span></button>
        </div>
      </footer>
    </>}
  </motion.section>;
}
