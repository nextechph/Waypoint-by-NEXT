import {useConfirmStore} from '../store/useConfirmStore';
import {useState} from 'react';
import {useAuthStore} from '../store/useAuthStore';
import {useToastStore} from '../store/useToastStore';
import {saveAccount,type AccountItem} from '../lib/accounts';
import {CheckBox} from './ui/transitions';
import DatePicker from './ui/DatePicker';

export interface TaskFeed {items:AccountItem[];refresh:()=>Promise<void>}
export function PersonalTasks({items,refresh,focus}:{focus?:string}&TaskFeed){
  const [editing,setEditing]=useState<AccountItem>();
  const user=useAuthStore(s=>s.user)!;
  const toast=useToastStore(s=>s.showToast);
  if(!items.length)return null;
  const change=async (task:AccountItem,remove=false)=>{
    try{
      await saveAccount(user,task,remove?'delete':'edit');
      setEditing(undefined);await refresh();
    }catch(e){toast((e as Error).message,'error');}
  };
  return <section className="wp-task-group personal-tasks">
    <div className="wp-task-group-head"><strong>Personal tasks</strong><span>{items.length}</span></div>
    {[...items].sort((a,b)=>(a.starts_at||'z').localeCompare(b.starts_at||'z')).map(t=>
      editing?.id===t.id?<div key={t.id} className="space-tools">
        <input autoFocus className="text-input" aria-label="Personal task title" value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})}/>
        <DatePicker value={editing.starts_at} onChange={v=>setEditing({...editing,starts_at:v})}/>
        <button className="wp-btn wp-btn-primary" disabled={!editing.title.trim()} onClick={()=>change(editing)}>Save</button>
        <button className="wp-text-link" onClick={()=>setEditing(undefined)}>Cancel</button>
        <button className="wp-text-link" onClick={()=>useConfirmStore.getState().showConfirm({title:'Delete personal task?',message:t.title,onConfirm:()=>void change(t,true)})}>Delete</button>
      </div>:<div key={t.id} className={'personal-task'+(t.id===focus?' selected':'')}>
        <CheckBox className="wp-check" checked={!!t.done} label="Toggle personal task" onToggle={()=>change({...t,done:!t.done})}/>
        <button className="wp-text-link" onClick={()=>setEditing(t)}>{t.title}</button>
        <small>{t.starts_at?new Date(t.starts_at).toLocaleDateString():'No deadline'}</small>
      </div>)}
  </section>;
}
