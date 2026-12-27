import {accountUploadLimitMB} from '../lib/accounts';
import {EmptyArt} from './wp/EmptyArt';
import {useState} from 'react';
import {FolderSimple,UploadSimple,CaretRight,Trash} from '@phosphor-icons/react';
import {useToastStore} from '../store/useToastStore';

interface Props {
  account:string; folder:string; paths:string[]; navigate:(path:string)=>void;
  creating:boolean; closeCreate:()=>void;
  personal:boolean; query:string; browse:()=>void; busy:boolean;
}

export function FileFolders({account,folder,paths,navigate,personal,query,browse,busy,creating,closeCreate}:Props){
  const key='wp-empty-folders-'+account;
  const [saved,setSaved]=useState<string[]>(()=>{
    try{const data=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(data)?data.filter(p=>typeof p==='string'):[];}catch{return [];}
  });
  const [name,setName]=useState('');
  const toast=useToastStore(s=>s.showToast);
  const folders=[...new Set([...paths,...(personal?saved:[])].filter(Boolean))].sort();
  function store(next:string[]){
    setSaved(next);
    try{localStorage.setItem(key,JSON.stringify(next));}catch{toast('Empty folders will only last this session.','info');}
  }
  const matches=folders.filter(f=>f.toLowerCase().includes(query.toLowerCase()));
  const empty=personal&&!query&&paths.length===0;
  return <>
    {(personal||folders.length>0||folder)&&<div className="library-path">
      {folder?<><button className="wp-text-link" onClick={()=>navigate('')}>All folders</button><CaretRight/><strong>{folder}</strong></>:<strong>Folders</strong>}
    </div>}
    {personal&&creating&&<form className="library-create" onSubmit={e=>{
      e.preventDefault();
      const path=name.trim();
      if(!path)return;
      if(!folders.includes(path))store([...saved,path]);
      navigate(path);setName('');closeCreate();
    }}>
      <input autoFocus maxLength={120} aria-label="Folder name" placeholder="Folder name" value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setName('');closeCreate();}}}/>
      <button className="wp-btn wp-btn-ghost" type="button" onClick={()=>{setName('');closeCreate();}}>Cancel</button>
      <button className="wp-btn wp-btn-primary" disabled={!name.trim()}>Create</button>
    </form>}
    {!folder&&matches.length>0&&<div className="library-folders">{matches.map(path=>{
      const count=paths.filter(f=>f===path).length;
      return <div key={path}><button className="library-folder" onClick={()=>navigate(path)}>
        <FolderSimple size={37} weight="duotone"/><span><strong>{path}</strong><small>{count} {count===1?'file':'files'}</small></span>
      </button>{!count&&personal&&<button className="wp-icon-btn" aria-label={'Remove empty folder '+path} onClick={()=>store(saved.filter(f=>f!==path))}><Trash size={16}/></button>}</div>;
    })}</div>}
    {personal&&!query&&<button className={'library-drop'+(empty?' first':'')} disabled={busy} onClick={browse}>
      {empty?<><EmptyArt kind="files"/>
        <strong>{folder?'Add files to '+folder:'Bring your files together'}</strong>
        <span>Drop files here or <b>browse your device</b></span>
        <small>Private until shared · Up to {accountUploadLimitMB} MB per file</small></>:<><UploadSimple size={18}/>Drop files here or browse · {accountUploadLimitMB} MB per file</>}
    </button>}
  </>;
}
