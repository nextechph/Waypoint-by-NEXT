import {useId,useRef} from 'react';
import {ArrowBendUpLeft,DotsThree,PencilSimple,Trash} from '@phosphor-icons/react';

export function MessageActions({reply,edit,remove}:{reply:()=>void;edit?:()=>void;remove?:()=>void}){
  const id=useId();
  const menu=useRef<HTMLDivElement>(null);
  function run(action:()=>void){
    menu.current?.hidePopover();
    action();
  }
  return <div className="dm-actions">
    <button type="button" className="wp-btn wp-btn-ghost dm-quick-reply" aria-label="Reply" title="Reply" onClick={reply}><ArrowBendUpLeft size={16}/></button>
    <button type="button" className="wp-btn wp-btn-ghost" aria-label="Message actions" title="Message actions" popoverTarget={id}
      onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        const panel=menu.current;
        if(!panel)return;
        panel.style.left=Math.max(8,Math.min(rect.right-164,innerWidth-172))+'px';
        panel.style.top=rect.bottom+152<innerHeight?rect.bottom+5+'px':'auto';
        panel.style.bottom=rect.bottom+152<innerHeight?'auto':innerHeight-rect.top+5+'px';
      }}><DotsThree size={20} weight="bold"/></button>
    <div ref={menu} id={id} popover="auto" className="wp-menu dm-actions-menu" aria-label="Message actions">
      <button type="button" className="wp-menu-item" onClick={()=>run(reply)}><ArrowBendUpLeft size={16}/>Reply</button>
      {edit&&<button type="button" className="wp-menu-item" onClick={()=>run(edit)}><PencilSimple size={16}/>Edit</button>}
      {remove&&<button type="button" className="wp-menu-item danger" onClick={()=>run(remove)}><Trash size={16}/>Delete</button>}
    </div>
  </div>;
}
