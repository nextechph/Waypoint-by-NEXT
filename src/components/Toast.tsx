import { useEffect, useState } from 'react';
import { XCircle, AlertTriangle, Info, X, CheckCircle2 } from './ui/icons';
import { motion, AnimatePresence } from 'framer-motion';
import { useToastStore, type Toast as Notice } from '../store/useToastStore';
import { toastMotion } from '../lib/motion';

const icons = {success:CheckCircle2, error:XCircle, warning:AlertTriangle, info:Info};

function Notification({notice}: {notice:Notice}) {
  const {id,type,msg,action,duration}=notice;
  const remove=useToastStore(s=>s.removeToast);
  const [hover,setHover]=useState(false);
  const [focused,setFocused]=useState(false);
  useEffect(()=>{
    if(hover || focused)return;
    const timer=setTimeout(()=>remove(id),duration);
    return ()=>clearTimeout(timer);
  },[hover,focused,id,duration,remove]);
  const Icon=icons[type];
  return <motion.div {...toastMotion} className={'wp-notice '+type}
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
    onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
    <Icon size={18}/>
    <span role={type==='error'?'alert':'status'}>{msg}</span>
    {action && <button className={'wp-btn '+(action.variant==='primary'?'wp-btn-primary':'wp-btn-ghost')}
      onClick={()=>{remove(id);action.onClick();}}>{action.label}</button>}
    <button className="wp-icon-ghost sm" aria-label="Dismiss notification" onClick={()=>remove(id)}><X size={15}/></button>
  </motion.div>;
}

export default function Toast(){
  const notices=useToastStore(s=>s.toasts);
  return <div className="wp-notices" aria-label="Notifications">
    <AnimatePresence>{notices.slice(0,3).map(notice=><Notification key={notice.id} notice={notice}/>)}</AnimatePresence>
  </div>;
}
