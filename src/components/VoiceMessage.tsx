import {Stop,PaperPlaneTilt,Trash,Play,Pause,X} from '@phosphor-icons/react';
import {useEffect,useRef,useState} from 'react';
import {accountPayload,type AccountItem} from '../lib/accounts';
import {useToastStore} from '../store/useToastStore';

const silentWaveform=Array.from({length:28},()=>0);

export function VoiceMessage({send,busy,close}:{send:(file:File)=>Promise<boolean>;busy:boolean;close:()=>void}){
  const [state,setState]=useState<'requesting'|'recording'|'preview'|'failed'>('requesting');
  const [clip,setClip]=useState<File>();
  const [url,setUrl]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const [waveform,setWaveform]=useState(silentWaveform);
  const stop=useRef(()=>{});
  const cleanup=useRef(()=>{});
  const toast=useToastStore(s=>s.showToast);
  useEffect(()=>{
    const start=window.setTimeout(()=>void record(),0);
    return ()=>{clearTimeout(start);cleanup.current();};
  },[]);
  useEffect(()=>{
    if(state!=='recording')return;
    const start=performance.now();
    const timer=window.setInterval(()=>setElapsed((performance.now()-start)/1000),200);
    return ()=>clearInterval(timer);
  },[state]);
  useEffect(()=>{
    if(!clip)return;
    const src=URL.createObjectURL(clip);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[clip]);
  async function record(){
    let cancelled=false;
    let stream:MediaStream|undefined;
    let meter:AudioContext|undefined;
    let meterTimer:number|undefined;
    function release(){
      clearInterval(meterTimer);
      if(meter){
        void meter.close().catch(()=>{});
        meter=undefined;
      }
      stream?.getTracks().forEach(t=>t.stop());
    }
    cleanup.current=()=>{cancelled=true;release();};
    setState('requesting');
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(cancelled)return release();
      const recorder=new MediaRecorder(stream,{audioBitsPerSecond:64000});
      const parts:Blob[]=[];
      recorder.ondataavailable=e=>parts.push(e.data);
      recorder.onstop=()=>{
        release();
        if(cancelled)return;
        const ext=recorder.mimeType.includes('mp4')?'mp4':recorder.mimeType.includes('ogg')?'ogg':'webm';
        setClip(new File(parts,'Voice message.'+ext,{type:recorder.mimeType}));
        setState('preview');
      };
      recorder.start();
      stop.current=()=>{if(recorder.state==="recording")recorder.stop();};
      setState('recording');
      try {
        if(typeof AudioContext!=='undefined'){
          meter=new AudioContext();
          const analyser=meter.createAnalyser();
          analyser.fftSize=512;
          meter.createMediaStreamSource(stream).connect(analyser);
          const samples=new Float32Array(analyser.fftSize);
          void meter.resume().catch(()=>{});
          meterTimer=window.setInterval(()=>{
            analyser.getFloatTimeDomainData(samples);
            const rms=Math.sqrt(samples.reduce((sum,sample)=>sum+sample*sample,0)/samples.length);
            const level=Math.min(1,Math.sqrt(rms)*1.9);
            setWaveform(previous=>[...previous.slice(1),level]);
          },65);
        }
      }catch{/* Recording continues if a microphone meter is unavailable. */}
    }catch{
      release();
      if(!cancelled){setState('failed');toast('Could not record. Check microphone permissions.','error');}
    }
  }
  return <footer className="dm-composer dm-recorder" aria-label="Voice recorder" onKeyDown={e=>{
    if(e.key==='Escape'&&!busy){e.preventDefault();close();}
  }}>
    <button className="wp-btn wp-btn-ghost dm-icon-control" aria-label={clip?'Discard recording':'Cancel recording'} disabled={busy} onClick={close}>{clip?<Trash size={18}/>:<X size={18}/>}</button>
    <div className="dm-recorder-content">
      {clip?<AudioPlayback src={url} duration={elapsed}/>:
        <div className="dm-recording-status">
          {state==='recording'&&<span className="dm-recording-dot" aria-hidden/>}
          <span role="status">{state==='recording'?'Recording':state==='failed'?'Microphone unavailable':'Waiting for microphone…'}</span>
          {state==='recording'&&<div className="dm-waveform" aria-hidden>
            {waveform.map((level,index)=><i key={index} style={{height:4+level*22}}/>)}
          </div>}
          {state==='recording'&&<time>{formatTime(elapsed)}</time>}
        </div>}
    </div>
    {state==='recording'&&<button className="wp-btn wp-btn-ghost dm-icon-control" aria-label="Stop recording" title="Stop recording" onClick={()=>stop.current()}><Stop weight="fill" size={18}/></button>}
    {clip&&<button className="wp-btn wp-btn-primary dm-icon-control" aria-label="Send voice message" title="Send voice message" disabled={busy} onClick={async()=>{if(await send(clip))close();}}><PaperPlaneTilt size={18}/></button>}
  </footer>;
}

function formatTime(seconds:number){
  return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
}

function AudioPlayback({src,duration=0,autoPlay=false}:{src:string;duration?:number;autoPlay?:boolean}){
  const audio=useRef<HTMLAudioElement>(null);
  const [playing,setPlaying]=useState(false);
  const [time,setTime]=useState(0);
  const [length,setLength]=useState(duration);
  const toast=useToastStore(s=>s.showToast);
  return <div className="dm-audio">
    <audio ref={audio} src={src} autoPlay={autoPlay} preload="metadata" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
      onEnded={()=>setPlaying(false)} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)}
      onDurationChange={e=>{if(Number.isFinite(e.currentTarget.duration))setLength(e.currentTarget.duration);}}/>
    <button type="button" className="wp-btn wp-btn-ghost dm-icon-control" aria-label={playing?'Pause voice message':'Play voice message'} onClick={()=>{
      if(playing)audio.current?.pause();
      else void audio.current?.play().catch(()=>toast('Could not play recording','error'));
    }}>{playing?<Pause weight="fill" size={15}/>:<Play weight="fill" size={15}/>}</button>
    <progress aria-label="Playback progress" max={Math.max(length,time,1)} value={time}/>
    <time>{formatTime(playing||time?time:length)}</time>
  </div>;
}

export function isVoiceFile(file?:AccountItem){
  return !!file&&/^Voice message\.(webm|ogg|mp4)$/.test(file.title);
}

export function VoicePlayer({file}:{file:AccountItem}){
  const [src,setSrc]=useState('');
  const toast=useToastStore(s=>s.showToast);
  return src?<AudioPlayback src={src} autoPlay/>:
    <button className="wp-btn wp-btn-ghost" onClick={()=>accountPayload(file).then(data=>setSrc('data:audio/'+file.title.split('.')[1]+';base64,'+data)).catch(()=>toast('Recording unavailable','error'))}><Play weight="fill" size={16}/>Play voice message</button>;
}
