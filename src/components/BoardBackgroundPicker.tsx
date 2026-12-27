import {useEffect,useRef,useState} from 'react';
import {Check,X} from '@phosphor-icons/react';
import type {Board,BoardBackground} from '../types';
import {useWorkStore} from '../store/useWorkStore';
import {useToastStore} from '../store/useToastStore';

const backgrounds: {id:BoardBackground;label:string}[] = [
  {id:'default',label:'Default'},
  {id:'slate',label:'Slate'},
  {id:'ocean',label:'Ocean'},
  {id:'forest',label:'Forest'},
  {id:'dusk',label:'Dusk'},
  {id:'summit',label:'Summit'},
];

export function BoardBackgroundPicker({board,close}:{board:Board;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<BoardBackground>(board.background||'default');
  const update=useWorkStore(s=>s.updateBoardBackground);
  const toast=useToastStore(s=>s.showToast);
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    return ()=>element?.close();
  },[]);
  return <dialog ref={dialog} className="wp-dialog board-background-picker" aria-labelledby="board-background-title" onCancel={event=>{
    event.preventDefault();
    if(!busy)close();
  }}>
    <header className="wp-dialog-heading">
      <h2 id="board-background-title">Board background</h2>
      <button type="button" className="wp-btn wp-btn-ghost wp-dialog-close" aria-label="Close" disabled={busy} onClick={close}><X size={18}/></button>
    </header>
    <div className="board-background-options" role="group" aria-label="Background options">
      {backgrounds.map(({id,label})=><button key={id} type="button" aria-pressed={selected===id} disabled={busy} onClick={()=>setSelected(id)}>
        <span className="board-background-swatch" data-background={id}>{selected===id&&<Check size={18} weight="bold"/>}</span>
        <span>{label}</span>
      </button>)}
    </div>
    <footer className="wp-dialog-actions">
      <button type="button" className="wp-btn wp-btn-ghost" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" className="wp-btn wp-btn-primary wp-progress-action" aria-busy={busy} disabled={busy||selected===(board.background||'default')} onClick={async()=>{
        setBusy(true);
        try{
          if(!await update(board.id,selected))throw Error('Could not save the board background');
          toast('Board background updated','success');
          close();
        }catch(error){
          toast((error as Error).message,'error');
        }finally{setBusy(false);}
      }}>Apply background</button>
    </footer>
  </dialog>;
}
