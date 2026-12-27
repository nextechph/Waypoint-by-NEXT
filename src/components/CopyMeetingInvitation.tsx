import {useState} from 'react';
import {Copy} from '@phosphor-icons/react';
import {meetingInvitation} from '../lib/meetings';
import {useToastStore} from '../store/useToastStore';

export function CopyMeetingInvitation({name,link,inDock=false}:{name:string;link:string;inDock?:boolean}){
  const [manual,setManual]=useState(false);
  const toast=useToastStore(s=>s.showToast);
  const invitation=meetingInvitation(name,link);
  return <>
    <button type="button" className={'wp-btn wp-btn-ghost'+(inDock?' vc-control':'')} aria-label="Copy invitation" title="Copy invitation" onClick={async()=>{
      try {
        await navigator.clipboard.writeText(invitation);
        setManual(false);
        toast('Meeting invitation copied','success');
      }catch{
        setManual(true);
      }
    }}><Copy size={inDock?20:16}/><span>{inDock?'Invite':'Copy invitation'}</span></button>
    {manual&&<textarea className="meeting-invite-copy" aria-label="Meeting invitation text" rows={5} readOnly value={invitation} autoFocus onFocus={event=>event.target.select()}/>}
  </>;
}
