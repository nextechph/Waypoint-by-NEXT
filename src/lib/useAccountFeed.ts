import {directCallType,roomLink} from './meetings';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuthStore} from '../store/useAuthStore';
import {useNotifStore} from '../store/useNotifStore';
import {listAccount,type AccountItem} from './accounts';

export function useAccountFeed(){
  const user=useAuthStore(s=>s.user);
  const [feed,setFeed]=useState<{owner:string;rows:AccountItem[];error?:string}>();
  const serial=useRef(0);
  const refresh=useCallback(async()=>{
    const seq=++serial.current;
    if(!user)return;
    try {
      const rows=await listAccount(user);
      if(seq!==serial.current)return;
      rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));
      setFeed({owner:user.id,rows});
      const key='wp-alerts-'+user.id;
      const seen=new Set<string>(JSON.parse(localStorage.getItem(key)||'[]'));
      const incoming=rows.filter(r=>r.author_id!==user.id && !seen.has(r.id));
      if(!incoming.length)return;
      const notices=incoming.slice(0,50).map(r=>{
        const call=r.kind==='chat'&&!!roomLink(r.body);
        return {
        id:'account-'+r.id,accountItem:r.id,recipientEmail:user.email.toLowerCase(),cardId:null,boardId:null,
        title:call?(directCallType(r.folder)==='voice'?'Voice':'Video')+' call invitation from '+r.sender:r.kind==='meeting'?'Meeting invitation from '+r.sender:r.kind==='chat'?'Message from '+r.sender:r.sender+' shared a '+r.kind,
        sub:call?'Open chat to join':r.kind==='chat'?'Open conversation':r.title,icon:r.kind==='chat'?'message':'share',time:r.updated_at
        };
      });
      useNotifStore.setState(s=>({notifications:[...notices,...s.notifications.filter(n=>!notices.some(a=>a.id===n.id))]}));
      incoming.forEach(r=>seen.add(r.id));
      localStorage.setItem(key,JSON.stringify([...seen]));
    }catch(e){
      if(seq===serial.current)setFeed({owner:user.id,rows:[],error:(e as Error).message});
    }
  },[user]);
  useEffect(()=>{
    refresh();
    const timer=setInterval(refresh,6000);
    window.addEventListener('focus',refresh);
    return ()=>{serial.current++;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[refresh]);
  return {loading:Boolean(user&&feed?.owner!==user.id),items:feed?.owner===user?.id?feed?.rows??[]:[],error:feed?.owner===user?.id?feed?.error:undefined,refresh};
}
