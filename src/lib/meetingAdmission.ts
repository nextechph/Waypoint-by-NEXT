import {meetingId,newMeeting,readableMeetingCode} from './meetings';
import {localDemoEnabled,supabase} from './supabase';

type Participant = {id:string;email:string;name?:string};
type Access = 'waiting_room'|'invited';
type Decision = 'admitted'|'declined';
export type JoinStatus = {status:'pending'|'declined'|'unavailable'|'admitted';host?:boolean;url?:string;token?:string};
export type AdmissionRequest = {guest_id:string;guest_name:string;guest_email:string};
type StoredRequest = AdmissionRequest & {status:'pending'|Decision};
interface LocalRoom {
  owner:string;
  access:Access;
  guests:string[];
  expires:number;
  closed?:boolean;
  requests:Record<string,StoredRequest>;
}

async function invoke<T>(room:string,action:string,details:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await supabase.functions.invoke('meeting-token',{body:{room,action,...details}});
  if(error||!data)throw Error('Meeting admission service is unavailable.');
  return data as T;
}

const key=(id:string)=>'wp-meeting-room-'+id;
function load(id:string):LocalRoom|undefined{
  const stored=localStorage.getItem(key(id));
  return stored?JSON.parse(stored):undefined;
}
function save(id:string,room:LocalRoom){localStorage.setItem(key(id),JSON.stringify(room));}
function active(room?:LocalRoom):room is LocalRoom {
  return !!room&&!room.closed&&room.expires>Date.now();
}

export async function createMeeting(user:Participant,options:{access?:Access;guests?:string[];startsAt?:string}={}){
  const {access='waiting_room',guests=[],startsAt}=options;
  for(let i=0;i<4;i++){
    const link=newMeeting();
    const id=meetingId(link);
    if(localDemoEnabled){
      if(load(id))continue;
      save(id,{owner:user.id,access,guests,expires:Math.max(Date.now(),startsAt?Date.parse(startsAt):0)+86400000,requests:{}});
      return link;
    }
    const result=await invoke<{status:string}>(id,'create',{access,guests,startsAt});
    if(result.status==='created')return link;
    if(result.status!=='collision')break;
  }
  throw Error('Could not create a meeting invitation.');
}

export async function requestAdmission(id:string,user:Participant):Promise<JoinStatus>{
  if(!localDemoEnabled)return invoke(id,'join');
  const room=load(id);
  if(!active(room))return {status:'unavailable'};
  if(room.owner===user.id)return {status:'admitted',host:true};
  if(room.access==='invited')return {status:room.guests.includes(user.email.toLowerCase())?'admitted':'declined'};
  if(!room.requests[user.id]){
    room.requests[user.id]={guest_id:user.id,guest_email:user.email,guest_name:user.name||user.email,status:'pending'};
    save(id,room);
  }
  return {status:room.requests[user.id].status};
}

export async function waitingGuests(id:string,user:Participant):Promise<AdmissionRequest[]>{
  if(!localDemoEnabled)return (await invoke<{requests?:AdmissionRequest[]}>(id,'list')).requests??[];
  const room=load(id);
  return active(room)&&room.owner===user.id?Object.values(room.requests).filter(request=>request.status==='pending'):[];
}

export async function decideAdmission(id:string,user:Participant,guest:string,decision:Decision){
  if(!localDemoEnabled){await invoke(id,'decide',{guest,decision});return;}
  const room=load(id);
  if(!active(room)||room.owner!==user.id)throw Error('Only the host can admit guests.');
  if(room.requests[guest]?.status!=='pending')return;
  room.requests[guest].status=decision;
  save(id,room);
}

export async function withdrawAdmission(id:string,user:Participant){
  if(!localDemoEnabled){await invoke(id,'withdraw');return;}
  const room=load(id);
  if(!active(room)||room.requests[user.id]?.status!=='pending')return;
  delete room.requests[user.id];
  save(id,room);
}

export async function closeInvitation(id:string,user:Participant){
  if(!readableMeetingCode.test(id))return;
  if(!localDemoEnabled){await invoke(id,'close');return;}
  const room=load(id);
  if(active(room)&&room.owner===user.id)save(id,{...room,closed:true});
}

export async function rescheduleMeeting(id:string,user:Participant,startsAt:string){
  if(!localDemoEnabled){
    const result=await invoke<{status:string}>(id,'reschedule',{startsAt});
    if(result.status!=='updated')throw Error('This meeting invitation is no longer active.');
    return;
  }
  const room=load(id);
  if(!active(room)||room.owner!==user.id)throw Error('This meeting invitation is no longer active.');
  save(id,{...room,expires:Math.max(Date.now(),Date.parse(startsAt))+86400000});
}

export async function isMeetingActive(id:string){
  if(!localDemoEnabled)return (await invoke<{status:string}>(id,'status')).status==='active';
  return active(load(id));
}

export async function endMeeting(id:string,user:Participant){
  if(!localDemoEnabled){
    const result=await invoke<{status:string}>(id,'end');
    if(result.status!=='closed'&&result.status!=='unavailable')throw Error('Could not end the meeting.');
    return;
  }
  const room=load(id);
  if(!room||room.owner!==user.id)throw Error('Only the host can end this meeting.');
  save(id,{...room,closed:true});
}
