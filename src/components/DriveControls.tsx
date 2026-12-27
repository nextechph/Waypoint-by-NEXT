import {X} from '@phosphor-icons/react';
import {useEffect,useId,useRef,type ReactNode} from 'react';

export function DriveMenu({label,icon,children,primary=false,disabled=false}:{
  label:string; icon:ReactNode; children:(close:()=>void)=>ReactNode; primary?:boolean; disabled?:boolean;
}){
  const id=useId();
  const panel=useRef<HTMLDivElement>(null);
  function close(){panel.current?.hidePopover();}
  return <>
    <button type="button" aria-label={label} title={label} disabled={disabled} popoverTarget={id}
      className={primary?'wp-btn wp-btn-primary':'wp-btn wp-btn-ghost drive-icon'}
      onClick={event=>{
        const rect=event.currentTarget.getBoundingClientRect();
        const menu=panel.current;
        if(!menu)return;
        const width=Math.min(214,window.innerWidth-20);
        const below=window.innerHeight-rect.bottom;
        const above=rect.top;
        const opensUp=below<300&&above>below;
        menu.style.width=width+'px';
        menu.style.left=Math.max(10,Math.min(primary?rect.left:rect.right-width,window.innerWidth-width-10))+'px';
        menu.style.top=opensUp?'auto':rect.bottom+6+'px';
        menu.style.bottom=opensUp?window.innerHeight-rect.top+6+'px':'auto';
        menu.style.maxHeight=Math.max(0,(opensUp?above:below)-16)+'px';
      }}>{icon}{primary&&label}</button>
    <div ref={panel} id={id} popover="auto" className="wp-menu drive-popover" aria-label={label}>
      {children(close)}
    </div>
  </>;
}

export function DriveDialog({title,children,close,busy=false}:{title:string;children:ReactNode;close:()=>void;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  useEffect(()=>{
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>dialog?.close();
  },[]);
  return <dialog ref={ref} className="wp-dialog drive-dialog" aria-labelledby={titleId} onCancel={event=>{
    event.preventDefault();
    if(!busy)close();
  }}>
    <header className="wp-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="wp-btn wp-btn-ghost wp-dialog-close" aria-label="Close" disabled={busy} onClick={close}><X size={18}/></button></header>
    {children}
  </dialog>;
}
