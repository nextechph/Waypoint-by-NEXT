export const meetingOrigin = typeof window==='undefined' ? '' : window.location.origin + window.location.pathname;
export const readableMeetingCode=/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

export function formatMeetingCode(input:string){
  const letters=input.trim().toLowerCase().replace(/-/g,'');
  return /^[a-z]{10}$/.test(letters)?letters.slice(0,3)+'-'+letters.slice(3,7)+'-'+letters.slice(7):'';
}

const valid=/^wp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// Encode the same UUID more compactly so both URLs address the same room.
function compactCode(id:string){
  const bytes=id.slice(3).replace(/-/g,'').match(/../g)!;
  return btoa(String.fromCharCode(...bytes.map(byte=>parseInt(byte,16))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

function expandCode(code:string){
  if(!/^[A-Za-z0-9_-]{22}$/.test(code))return '';
  const bytes=atob(code.replace(/-/g,'+').replace(/_/g,'/')+'==');
  const hex=Array.from(bytes,byte=>byte.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  const id='wp-'+[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  return valid.test(id)&&compactCode(id)===code?id:'';
}

export function meetingId(input:string,base=meetingOrigin){
  const value=input.trim();
  if(valid.test(value))return value;
  const legacyPrefix=base+'?meeting=';
  if(value.startsWith(legacyPrefix)){
    const id=value.slice(legacyPrefix.length);
    return valid.test(id)?id:'';
  }
  const prefix=base+'?m=';
  const code=value.startsWith(prefix)?value.slice(prefix.length):value;
  return formatMeetingCode(code)||expandCode(code);
}

export function roomLink(input:string,base=meetingOrigin){
  const value=input.trim();
  const id=meetingId(value,base);
  if(!id)return '';
  if(readableMeetingCode.test(id))return base+'?m='+id;
  if(value.startsWith(base+'?meeting=')||valid.test(value))return base+'?meeting='+id;
  return base+'?m='+compactCode(id);
}

export function newMeeting(){
  let letters='';
  while(letters.length<10){
    for(const byte of crypto.getRandomValues(new Uint8Array(12))){
      if(byte<234)letters+=String.fromCharCode(97+byte%26);
      if(letters.length===10)break;
    }
  }
  return meetingOrigin+'?m='+formatMeetingCode(letters);
}

function readIncomingMeeting(){
  if(typeof window==='undefined')return '';
  const params=new URLSearchParams(window.location.search);
  const compact=params.get('m');
  return compact!==null
    ? roomLink(meetingOrigin+'?m='+compact)
    : roomLink(meetingOrigin+'?meeting='+(params.get('meeting')||''));
}

export const incomingMeeting=readIncomingMeeting();

export const DIRECT_CALL_RING_MS=45_000;

export function directCallType(folder?:string){
  if(folder==='direct-call'||folder==='direct-call-ended')return 'video';
  if(folder==='direct-voice-call'||folder==='direct-voice-call-ended')return 'voice';
}

export function isRingingCall(folder?:string){
  return folder==='direct-call'||folder==='direct-voice-call';
}

export function meetingInvitation(inviter:string,link:string,base=meetingOrigin){
  return `You've been invited to a meeting by ${inviter.trim()||'a teammate'} on Waypoint.\n\nMeeting link: ${link}\nMeeting code: ${meetingId(link,base)}`;
}

export function pastedMeetingLink(input:string,base=meetingOrigin){
  const link=input.match(/^Meeting link:\s*(\S+)\s*$/im)?.[1];
  return roomLink(link||input,base);
}
