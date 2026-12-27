import {EmptyArt} from './wp/EmptyArt';
import {useEffect,useState} from 'react';
import {MagnifyingGlass,Users,ArrowRight,X} from '@phosphor-icons/react';
import {useAuthStore} from '../store/useAuthStore';
import {useWorkspace} from '../lib/workspace';
import {addresses,normalize,type AccountItem} from '../lib/accounts';
import {supabase} from '../lib/supabase';
import {shared} from '../lib/projectItems';

type Person={email:string;name:string};
function displayFallback(id:string){return id.split('@')[0].replace(/[._+-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase()).trim()||id.split('@')[0];}

export function useChatPeople(items:AccountItem[],me:string,query:string){
  const {boards}=useWorkspace();
  const accounts=useAuthStore(s=>s.accounts);
  const [profiles,setProfiles]=useState<Person[]>([]);
  const [matches,setMatches]=useState<Person[]>([]);
  const [error,setError]=useState(false);
  const known=new Map<string,string>();
  function add(email?:string,name?:string){
    if(!email||normalize(email)===normalize(me))return;
    const id=normalize(email);
    const fallback=displayFallback(id);
    known.set(id,name?.trim()&&!name.includes('@')?name:known.get(id)||fallback);
  }
  for(const i of items){
    add(i.sender,i.author);
    if(normalize(i.sender)===normalize(me) || i.kind==='chat')i.audience.forEach(a=>add(a));
  }
  boards.forEach(b=>b.members?.forEach(m=>add(m.email,m.name)));
  if(!shared)accounts.forEach(a=>add(a.email,a.name));
  const ids=JSON.stringify([...known.keys()]);
  useEffect(()=>{
    if(!shared)return;
    let active=true;
    const emails:string[]=JSON.parse(ids);
    async function load(){
      const rows:Person[]=[];
      for(let i=0;i<emails.length&&active;i+=40){
        const {data}=await supabase.from('profiles').select('email,name').in('email',emails.slice(i,i+40));
        if(data)rows.push(...data);
      }
      if(active)setProfiles(rows);
    }
    load();
    return ()=>{active=false;};
  },[ids]);
  useEffect(()=>{
    setError(false);
    const term=query.trim().replace(/[%_]/g,'');
    if(!shared||term.length<2)return;
    let active=true;
    const timer=setTimeout(async()=>{
      const {data,error}=await supabase.from('profiles').select('email,name').ilike(term.includes('@')?'email':'name','%'+term+'%').limit(12);
      if(active){
        setError(!!error);
        if(data)setMatches(old=>[...new Map([...old,...data].map(p=>[p.email,p])).values()]);
      }
    },250);
    return ()=>{active=false;clearTimeout(timer);};
  },[query]);
  [...profiles,...matches].forEach(p=>add(p.email,p.name));
  const label=(room:string)=>addresses(room).map(id=>known.get(id)||displayFallback(id)).join(', ');
  return {known,label,error};
}
export function Face({name}:{name:string}){
  const words=name.trim().split(/\s+/);
  return <span className="dm-face" aria-hidden>{name.includes(',')?<Users size={18}/>:((words[0][0]||'')+(words.length>1?words[words.length-1][0]:'')).toUpperCase()}</span>;
}
export function ChatPicker({people,query,setQuery,open,me}:{people:ReturnType<typeof useChatPeople>;query:string;setQuery:(q:string)=>void;open:(id:string)=>void;me:string}){
  const [group,setGroup]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const term=normalize(query);
  const options=[...people.known].filter(([id,name])=>!selected.includes(id)&&(id.includes(term)||normalize(name).includes(term))).sort((a,b)=>a[1].localeCompare(b[1]));
  const emails=addresses(term);
  const valid=emails.length&&emails.every(id=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id)&&id!==normalize(me));
  if(valid&&!people.known.has(term))options.unshift([emails.join(', '),people.label(term)]);
  function pick(id:string){
    if(!group)return open(addresses(id).join(', '));
    setSelected([...new Set([...selected,...addresses(id)])]);
    setQuery('');
  }
  return <div className="dm-picker">
    <EmptyArt kind="messages" compact/>
    <h2>{group?'New group':'New message'}</h2>
    <div className="dm-search"><MagnifyingGlass size={18}/><input type="search" aria-label="Find people" placeholder="Search by name or email" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
      if(e.key==='Enter'&&!e.nativeEvent.isComposing&&options.length===1)pick(options[0][0]);
    }}/></div>
    <div className="dm-tools"><button className="wp-text-link" onClick={()=>{setGroup(!group);setSelected([]);}}><Users size={16}/>{group?'Direct message':'New group'}</button>
      {group&&<button className="wp-btn wp-btn-primary" disabled={selected.length<2} onClick={()=>open([...selected].sort().join(', '))}>Start group</button>}</div>
    {selected.length>0&&<div className="space-tools">{selected.map(id=><button className="wp-btn wp-btn-ghost" key={id} onClick={()=>setSelected(selected.filter(s=>s!==id))}>{people.label(id)} <X/></button>)}</div>}
    <div className="dm-options">
      {options.map(([id,name])=><button key={id} className="dm-person" onClick={()=>pick(id)}><Face name={name}/><span><strong>{name}</strong><small>{id}</small></span><ArrowRight/></button>)}
      {!options.length&&<small>{people.error?'Directory unavailable. Enter an email to continue.':term?'No matches yet. Try a full email address.':shared?'Search for a teammate or enter their email.':'Enter an email to start a conversation.'}</small>}
    </div>
  </div>;
}
