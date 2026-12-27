export interface MeetingRecording {
  stop:()=>void;
  updateAudio:(tracks:MediaStreamTrack[])=>void;
}

export function downloadMeetingArtifact(blob:Blob,filename:string){
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60_000);
}

export async function recordMeeting(
  stage:()=>HTMLElement|null,
  tracks:MediaStreamTrack[],
  beforeStart:()=>Promise<void>,
  onComplete:(blob:Blob)=>void,
  onError:()=>void,
  isSharingScreen:()=>boolean,
):Promise<MeetingRecording>{
  const mimeType=typeof MediaRecorder==='undefined'?undefined:
    ['video/mp4;codecs=avc1,mp4a.40.2','video/mp4'].find(type=>MediaRecorder.isTypeSupported(type));
  if(!mimeType)throw new DOMException('MP4 recording is unavailable in this browser.','NotSupportedError');

  const canvas=document.createElement('canvas');
  const frameWidth=1920;
  const frameHeight=1080;
  const frameRate=24;
  canvas.width=frameWidth;
  canvas.height=frameHeight;
  const context=canvas.getContext('2d',{alpha:false});
  if(!context||!canvas.captureStream)throw Error('Recording unavailable');
  const audio=new AudioContext();
  const destination=audio.createMediaStreamDestination();
  // Keep the audio track producing silence even when all microphones are muted.
  const silence=audio.createConstantSource();
  silence.offset.value=0;
  silence.connect(destination);
  silence.start();
  const startedAt=Date.now();
  const inputs=new Map<MediaStreamTrack,MediaStreamAudioSourceNode>();
  function updateAudio(next:MediaStreamTrack[]){
    for(const [track,source] of inputs){
      if(!next.includes(track)){source.disconnect();inputs.delete(track);}
    }
    for(const track of next){
      if(inputs.has(track)||track.readyState!=='live')continue;
      const source=audio.createMediaStreamSource(new MediaStream([track]));
      source.connect(destination);
      inputs.set(track,source);
    }
  }
  type Tile={
    video:HTMLVideoElement|null;
    label:string;
    presenting:boolean;
    frame?:number;
  };
  let tiles:Tile[]=[];
  let layoutDirty=true;
  let observedStage:HTMLElement|null=null;
  let lastSecond=-1;
  const observer=new MutationObserver(()=>{layoutDirty=true;});
  function paint(){
    const currentStage=stage();
    if(currentStage!==observedStage){
      observer.disconnect();
      if(currentStage)observer.observe(currentStage,{subtree:true,childList:true,characterData:true});
      observedStage=currentStage;
      layoutDirty=true;
    }

    const redrawLayout=layoutDirty;
    if(redrawLayout){
      tiles=Array.from(currentStage?.querySelectorAll<HTMLElement>('.vc-tile')||[],tile=>({
        video:tile.querySelector<HTMLVideoElement>('video:not([hidden])'),
        label:tile.querySelector('small')?.textContent?.trim()||'Participant',
        presenting:tile.classList.contains('vc-present'),
      }));
      layoutDirty=false;
      context!.fillStyle='#111318';
      context!.fillRect(0,0,frameWidth,frameHeight);
    }

    let changed=redrawLayout;
    const presentation=tiles.find(tile=>tile.presenting);
    const participants=presentation?tiles.filter(tile=>tile!==presentation):tiles;
    const stripHeight=180;
    const participantHeight=presentation?stripHeight:frameHeight;
    const participantTop=presentation?frameHeight-stripHeight:0;
    const cols=Math.max(1,presentation?participants.length:Math.ceil(Math.sqrt(participants.length)));
    const tileWidth=frameWidth/cols;
    const tileHeight=participantHeight/Math.max(1,Math.ceil(participants.length/cols));
    function drawTile(tile:Tile,x:number,y:number,width:number,height:number){
      const {video,label}=tile;
      const ready=video&&video.readyState>=2&&video.videoWidth>0;
      // Playback counters advance when a source supplies a frame, even for variable-rate tab capture.
      const frame=ready?(video.getVideoPlaybackQuality?.().totalVideoFrames??video.currentTime):-1;
      if(!redrawLayout&&tile.frame===frame)return;
      tile.frame=frame;
      changed=true;
      context!.fillStyle='#252a32';
      context!.fillRect(x+4,y+4,width-8,height-8);
      if(ready){
        const scale=Math.min((width-8)/video.videoWidth,(height-8)/video.videoHeight);
        const w=video.videoWidth*scale,h=video.videoHeight*scale;
        context!.drawImage(video,x+(width-w)/2,y+(height-h)/2,w,h);
      }
      context!.fillStyle='#111318cc';
      context!.fillRect(x+8,y+height-40,width-16,30);
      context!.fillStyle='#fff';
      context!.font='18px sans-serif';
      context!.fillText(label,x+16,y+height-19,width-30);
    }

    if(presentation)drawTile(presentation,0,0,frameWidth,participants.length?participantTop:frameHeight);
    participants.forEach((tile,i)=>drawTile(tile,i%cols*tileWidth,participantTop+Math.floor(i/cols)*tileHeight,tileWidth,tileHeight));

    const second=Math.floor((Date.now()-startedAt)/1000);
    if(changed||second!==lastSecond){
      lastSecond=second;
      context!.fillStyle='#111318';
      context!.fillRect(8,8,100,28);
      context!.fillStyle='#fff';
      context!.font='15px monospace';
      context!.fillText('REC '+second+'s',16,27);
      return true;
    }
    return false;
  }

  let capture:MediaStream|undefined;
  let timer:number|undefined;
  function release(){
    clearTimeout(timer);
    observer.disconnect();
    capture?.getTracks().forEach(track=>track.stop());
    destination.stream.getTracks().forEach(track=>track.stop());
    void audio.close().catch(()=>{});
  }
  try{
    await audio.resume();
    updateAudio(tracks);
    capture=canvas.captureStream(0);
    let videoTrack=capture.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    if(typeof videoTrack.requestFrame!=='function'){
      videoTrack.stop();
      capture=canvas.captureStream(frameRate);
      videoTrack=capture.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    }
    const stream=new MediaStream([...capture.getVideoTracks(),...destination.stream.getAudioTracks()]);
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:8_000_000,audioBitsPerSecond:96_000});
    const chunks:Blob[]=[];
    let failed=false;
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onerror=()=>{failed=true;release();onError();};
    recorder.onstop=()=>{
      release();
      if(!failed){
        if(chunks.length)onComplete(new Blob(chunks,{type:'video/mp4'}));
        else onError();
      }
    };
    await beforeStart();
    recorder.start(1000);
    const drawFrame=()=>{
      const started=performance.now();
      if(paint())videoTrack.requestFrame?.();
      // Yield more time to the shared page while the meeting tab is in the background.
      const targetRate=document.hidden&&isSharingScreen()?15:frameRate;
      timer=window.setTimeout(drawFrame,Math.max(0,1000/targetRate-(performance.now()-started)));
    };
    drawFrame();
    return {stop:()=>{
      clearTimeout(timer);
      if(recorder.state!=='inactive')recorder.stop();
    },updateAudio};
  }catch(error){
    release();
    throw error;
  }
}
