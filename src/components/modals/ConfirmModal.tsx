import {useEffect,useRef} from 'react';
import {Trash2,LogOut,AlertTriangle,Info,X} from '../ui/icons';
import {useConfirmStore} from '../../store/useConfirmStore';

export default function ConfirmModal(){
  const {config,isOpen,closeConfirm}=useConfirmStore();
  const ref=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    if(!isOpen)return;
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>dialog?.close();
  },[isOpen]);

  if(!isOpen||!config)return null;

  const danger=!config.variant||config.variant==='danger';
  const warning=config.variant==='warning';
  const Icon=config.icon==='logout'?LogOut:warning||config.icon==='alert'?AlertTriangle:
    config.icon==='info'||!danger?Info:Trash2;
  const cancel=()=>{
    closeConfirm();
    config.onCancel?.();
  };
  return <dialog ref={ref} className="wp-dialog wp-confirm-dialog" role={danger?'alertdialog':undefined}
    aria-labelledby="wp-confirm-title" aria-describedby={config.message?'wp-confirm-message':undefined}
    onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation();}}
    onCancel={event=>{event.preventDefault();event.stopPropagation();cancel();}}
    onClick={event=>{
      if(event.target!==event.currentTarget)return;
      const {left,right,top,bottom}=event.currentTarget.getBoundingClientRect();
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)cancel();
    }}>
    <form className="wp-dialog-form" onSubmit={event=>{
      event.preventDefault();
      const value=String(new FormData(event.currentTarget).get('value')??'').trim();
      if(config.field?.required&&!value)return;
      closeConfirm();
      config.onConfirm(value);
    }}>
      <header className="wp-dialog-heading">
        <span className="wp-dialog-icon" data-tone={danger?'danger':warning?'warning':undefined}><Icon size={20}/></span>
        <h2 id="wp-confirm-title">{config.title||(danger?'Are you sure?':'Confirm action')}</h2>
        <button type="button" className="wp-btn wp-btn-ghost wp-dialog-close" aria-label="Close" onClick={cancel}><X size={18}/></button>
      </header>
      {config.message&&<p id="wp-confirm-message">{config.message}</p>}
      {config.field&&<label className="wp-dialog-field">{config.field.label}
        <input autoFocus name="value" defaultValue={config.field.value} required={config.field.required}/>
      </label>}
      <footer className="wp-dialog-actions">
        <button type="button" autoFocus={!config.field} className="wp-btn wp-btn-ghost" onClick={cancel}>{config.cancelText||'Cancel'}</button>
        <button type="submit" className={'wp-btn '+(danger?'wp-btn-danger':'wp-btn-primary')}>
          {config.confirmText||(danger?'Delete':'Confirm')}
        </button>
      </footer>
    </form>
  </dialog>;
}
