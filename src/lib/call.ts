export type Source='mic'|'camera'|'screen';
export type Media=Partial<Record<Source,MediaStreamTrack>>;
export type Peer={id:string;name:string;media:Media;speaking?:boolean};
export type Signal={type:'text'|'hand'|'reaction'|'recording';value:string};
export type Events={
  people:(peers:Peer[])=>void;
  signal:(id:string,name:string,message:Signal)=>void;
  ended:()=>void;
};
export interface Connection {
  set:(source:Source,track?:MediaStreamTrack)=>Promise<void>;
  send:(message:Signal)=>Promise<void>;
  close:()=>void;
}
export function validateSignal(message:Signal){
  return message && ['text','reaction','hand','recording'].includes(message.type) && typeof message.value==='string' && message.value.length<=2000;
}

// Same-origin demo rooms use local signalling only. No TURN or hosted credentials.
export function localRoom(room:string,name:string,events:Events):Connection {
  const channel=new BroadcastChannel('waypoint-room-'+room);
  const id=crypto.randomUUID();
  const peers=new Map<string,{pc:RTCPeerConnection;peer:Peer;last:number}>();
  const tracks:Media={};
  const sources:Source[]=['mic','camera','screen'];
  let closed=false;
  const publish=()=>events.people([...peers.values()].map(v=>({...v.peer,media:{...v.peer.media}})));
  const emit=(fields:object)=>{if(!closed)channel.postMessage({id,name,...fields});};
  const announce=()=>emit({hello:true,enabled:Object.keys(tracks)});
  const drop=(remote:string)=>{peers.get(remote)?.pc.close();peers.delete(remote);publish();};
  function add(remote:string,display:string){
    const pc=new RTCPeerConnection({iceServers:[]});
    const peer:Peer={id:remote,name:display,media:{}};
    const entry={peer,pc,last:Date.now()};
    peers.set(remote,entry);
    pc.onicecandidate=e=>{if(e.candidate)emit({to:remote,ice:e.candidate.toJSON()});};
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')drop(remote);};
    pc.ontrack=()=>publish();
    return entry;
  }
  channel.onmessage=async({data:m})=>{
    if(closed || m.id===id || (m.to && m.to!==id))return;
    if(m.leave){drop(m.id);return;}
    try {
      const fresh=!peers.has(m.id);
      const entry=peers.get(m.id) || add(m.id,String(m.name).slice(0,80));
      const {pc,peer}=entry;
      entry.last=Date.now();
      if(fresh){
        publish();
        announce();
        if(id<m.id){
          for(const src of sources){
            const t=pc.addTransceiver(src==='mic'?'audio':'video',{direction:'sendrecv'});
            if(tracks[src])await t.sender.replaceTrack(tracks[src]!);
          }
          const offer=await pc.createOffer();
          await pc.setLocalDescription(offer);
          emit({to:m.id,sdp:offer});
        }
      }
      if(m.sdp){
        await pc.setRemoteDescription(m.sdp);
        if(m.sdp.type==='offer'){
          for(const [index,t] of pc.getTransceivers().entries()){
            t.direction='sendrecv';
            await t.sender.replaceTrack(tracks[sources[index]]||null);
          }
          const answer=await pc.createAnswer();
          await pc.setLocalDescription(answer);
          emit({to:m.id,sdp:answer});
        }
        announce();
      }
      if(m.ice)await pc.addIceCandidate(m.ice);
      if(m.enabled){
        pc.getTransceivers().forEach((t,index)=>{
          const source=sources[index];
          if(m.enabled.includes(source))peer.media[source]=t.receiver.track;
          else delete peer.media[source];
        });
        publish();
      }
      if(validateSignal(m.message))events.signal(m.id,peer.name,m.message);
    }catch {if(!closed)drop(m.id);}
  };
  announce();
  const timer=setInterval(()=>{
    announce();
    for(const [remote,p] of peers)if(Date.now()-p.last>30000)drop(remote);
  },4000);
  return {
    async set(source,track){
      if(track)tracks[source]=track;else delete tracks[source];
      await Promise.all([...peers.values()].map(({pc})=>pc.getTransceivers()[sources.indexOf(source)]?.sender.replaceTrack(track||null)));
      announce();
    },
    async send(message){emit({message});},
    close(){
      emit({leave:true});closed=true;clearInterval(timer);channel.close();
      peers.forEach(({pc})=>pc.close());peers.clear();
    }
  };
}
