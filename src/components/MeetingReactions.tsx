import {useEffect,useId,useRef} from 'react';
import {Smiley} from '@phosphor-icons/react';

export const meetingReactions=[
  {emoji:'👍',label:'Thumbs up'},
  {emoji:'👏',label:'Applause'},
  {emoji:'❤️',label:'Heart'},
  {emoji:'🎉',label:'Celebrate'},
  {emoji:'😂',label:'Laugh'},
  {emoji:'😮',label:'Surprised'},
  {emoji:'🤔',label:'Thinking'},
  {emoji:'👎',label:'Thumbs down'},
];

export interface MeetingReaction {
  id:string;
  emoji:string;
  label:string;
  sender:string;
}

export function ReactionPicker({send}:{send:(emoji:string)=>void}){
  const id=useId();
  const panel=useRef<HTMLDivElement>(null);
  return <>
    <button className="wp-btn wp-btn-ghost vc-control" type="button" aria-label="Send reaction"
      title="Send reaction" popoverTarget={id} onClick={event=>{
        const rect=event.currentTarget.getBoundingClientRect();
        if(!panel.current)return;
        const width=Math.min(344,window.innerWidth-24);
        panel.current.style.width=width+'px';
        panel.current.style.left=Math.max(12,Math.min(rect.left+rect.width/2-width/2,window.innerWidth-width-12))+'px';
        panel.current.style.bottom=Math.max(12,window.innerHeight-rect.top+8)+'px';
      }}><Smiley size={20}/><span>React</span></button>
    <div ref={panel} id={id} popover="auto" className="vc-reaction-picker" aria-label="Meeting reactions">
      {meetingReactions.map(({emoji,label})=><button key={emoji} type="button" aria-label={label} title={label}
        onClick={()=>send(emoji)}>{emoji}</button>)}
    </div>
  </>;
}

export function ReactionBurst({reaction,remove}:{reaction:MeetingReaction;remove:(id:string)=>void}){
  const removeRef=useRef(remove);
  removeRef.current=remove;
  useEffect(()=>{
    const timer=window.setTimeout(()=>removeRef.current(reaction.id),2600);
    return ()=>clearTimeout(timer);
  },[reaction.id]);
  return <div className="vc-reaction-burst" role="status" aria-label={reaction.sender+' reacted with '+reaction.label}>
    <span aria-hidden>{reaction.emoji}</span><small aria-hidden>{reaction.sender}</small>
  </div>;
}
