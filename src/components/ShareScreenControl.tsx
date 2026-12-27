import {useId,useRef} from 'react';
import {AppWindow,Browser,Monitor,MonitorArrowUp} from '@phosphor-icons/react';

export type ShareSurface='browser'|'window'|'monitor';

const surfaces=[
  {value:'browser',label:'Browser tab',Icon:Browser},
  {value:'window',label:'Window',Icon:AppWindow},
  {value:'monitor',label:'Entire screen',Icon:Monitor},
] as const;

export function ShareScreenControl({sharing,disabled,onShare,onStop}:{
  sharing:boolean;disabled:boolean;onShare:(surface:ShareSurface)=>void;onStop:()=>void;
}){
  const id=useId();
  const panel=useRef<HTMLDivElement>(null);
  const label=sharing?'Stop sharing':'Share screen';
  return <>
    <button type="button" className="wp-btn wp-btn-ghost vc-control" disabled={disabled} aria-pressed={sharing}
      aria-label={label} title={label} popoverTarget={sharing?undefined:id} onClick={event=>{
        if(sharing){event.preventDefault();onStop();return;}
        const rect=event.currentTarget.getBoundingClientRect();
        const menu=panel.current;
        if(!menu)return;
        const width=Math.min(210,window.innerWidth-24);
        menu.style.width=width+'px';
        menu.style.left=Math.max(12,Math.min(rect.left+rect.width/2-width/2,window.innerWidth-width-12))+'px';
        menu.style.bottom=window.innerHeight-rect.top+8+'px';
      }}><MonitorArrowUp size={20}/><span>{sharing?'Stop':'Share'}</span></button>
    <div ref={panel} id={id} popover="auto" className="wp-menu vc-share-picker" aria-label="Share options">
      {surfaces.map(({value,label:surface,Icon})=><button type="button" className="wp-menu-item" key={value}
        onClick={()=>{panel.current?.hidePopover();onShare(value);}}><Icon size={18}/>{surface}</button>)}
    </div>
  </>;
}
