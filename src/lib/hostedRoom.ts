import { Room, RoomEvent, Track, type LocalTrackPublication } from 'livekit-client';
import {validateSignal,type Connection,type Events,type Media,type Source} from './call';

const sources={mic:Track.Source.Microphone,camera:Track.Source.Camera,screen:Track.Source.ScreenShare};
export async function hostedRoom(access:{url:string;token:string},events:Events):Promise<Connection>{
  const room=new Room();
  const publish=()=>events.people([...room.remoteParticipants.values()].map(p=>{
    const media:Media={};
    for(const source of Object.keys(sources) as Source[]){
      const pub=p.getTrackPublication(sources[source]);
      if(pub?.track&&!pub.isMuted)media[source]=pub.track.mediaStreamTrack;
    }
    return {id:p.identity,name:p.name||'Member',media,speaking:p.isSpeaking};
  }));
  room.on(RoomEvent.ParticipantConnected,publish).on(RoomEvent.ParticipantDisconnected,publish)
    .on(RoomEvent.TrackSubscribed,publish).on(RoomEvent.TrackUnsubscribed,publish)
    .on(RoomEvent.TrackMuted,publish).on(RoomEvent.TrackUnmuted,publish)
    .on(RoomEvent.ActiveSpeakersChanged,publish)
    .on(RoomEvent.DataReceived,(bytes,p)=>{
      if(!p || bytes.length>10000)return;
      try{
        const message=JSON.parse(new TextDecoder().decode(bytes));
        if(validateSignal(message))events.signal(p.identity,p.name||'Member',message);
      }catch{/* Ignore unsupported data packets. */}
    });
  try {await room.connect(access.url,access.token);}
  catch(err){await room.disconnect();throw err;}
  room.on(RoomEvent.Disconnected,events.ended);
  publish();
  const published:Partial<Record<Source,LocalTrackPublication>>={};
  return {
    async set(source,track){
      const old=published[source]?.track;
      if(old)await room.localParticipant.unpublishTrack(old,false);
      delete published[source];
      if(track)published[source]=await room.localParticipant.publishTrack(track,{
        source:sources[source],
        degradationPreference:source==='screen'&&track.contentHint==='motion'?'maintain-framerate':undefined,
      });
    },
    async send(message){
      await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(message)),{reliable:true});
    },
    close(){room.off(RoomEvent.Disconnected,events.ended);void room.disconnect();}
  };
}
