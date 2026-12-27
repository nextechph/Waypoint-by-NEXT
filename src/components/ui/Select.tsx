import React, { useState, useRef, useLayoutEffect, useId } from 'react';
import { ChevronDown, Check } from './icons';
import {createPortal} from 'react-dom';
import './select.css';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  subLabel?: string;
  icon?: React.ReactNode;
  color?: string;
  disabled?: boolean;
  group?: string;
}

interface Props<T extends string = string> {
  id?: string;
  'aria-label'?: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  prefix?: React.ReactNode;
  size?: 'sm' | 'md';
  disabled?: boolean;
  style?: React.CSSProperties;
  className?: string;
  placement?: 'top' | 'bottom' | 'auto';
  align?: 'left' | 'right';
}

// Accept option markup for controls with dynamic labels and grouped choices.
export function Choice({children,...props}:Omit<Props<string>,'options'> & {children:React.ReactNode}){
  const options:SelectOption[]=[];
  function collect(nodes:React.ReactNode,group?:string){
    React.Children.forEach(nodes,node=>{
      if(!React.isValidElement<React.ComponentProps<'option'>>(node))return;
      const {children,label,value,disabled}=node.props;
      if(node.type==='optgroup')return collect(children,label);
      const text=label??React.Children.toArray(children).join('');
      options.push({label:text,value:String(value??text),group,disabled});
    });
  }
  collect(children);
  return <Select {...props} options={options} className={'wp-choice '+(props.className||'')}/>;
}

export function Select<T extends string>({
  value,options,onChange,placeholder='Select option…',prefix,size='md',disabled,
  style,className='',placement='auto',align='left',id,'aria-label':label,
}:Props<T>){
  const listId=useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const search=useRef({text:'',time:0});
  const [active,setActive]=useState<number|null>(null);
  const open=active!==null&&!disabled;
  const selected=options.findIndex(o=>o.value===value);
  const current=options[selected];
  const enabled=options.map((_,i)=>i).filter(i=>!options[i].disabled);
  const first=enabled[0]??-1;
  const last=enabled[enabled.length-1]??-1;
  const initial=enabled.includes(selected)?selected:first;
  const topLayer=typeof HTMLElement!=='undefined' && 'showPopover' in HTMLElement.prototype;
  function close(){setActive(null);search.current.text='';}
  function choose(i:number){
    const option=options[i];
    if(!option||option.disabled)return;
    close();
    trigger.current?.focus({preventScroll:true});
    onChange(option.value);
  }

  useLayoutEffect(()=>{
    const button=trigger.current,box=menu.current;
    if(disabled){close();return;}
    if(!open||!button||!box)return;
    if(topLayer)box.showPopover();
    const preferredWidth=box.offsetWidth;
    function place(){
      if(!box||!button)return;
      const r=button.getBoundingClientRect();
      const edge=8,gap=6;
      const width=Math.min(innerWidth-edge*2,Math.max(r.width,185,Math.min(340,preferredWidth)));
      const left=align==='right'?r.right-width:r.left;
      box.style.width=width+'px';
      box.style.left=Math.max(edge,Math.min(left,innerWidth-edge-width))+'px';
      const above=r.top-gap-edge,below=innerHeight-r.bottom-gap-edge;
      const height=Math.min(300,box.scrollHeight+2);
      const up=placement==='top'?above>=height||above>below:below<height&&above>below;
      box.style.maxHeight=Math.max(0,Math.min(300,up?above:below))+'px';
      box.style.top=up?'auto':r.bottom+gap+'px';
      box.style.bottom=up?innerHeight-r.top+gap+'px':'auto';
      box.dataset.side=up?'top':'bottom';
    }
    function outside(e:Event){
      if(!box?.contains(e.target as Node)&&!button?.contains(e.target as Node))close();
    }
    place();
    const observer=new ResizeObserver(place);
    observer.observe(button);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  },[open,placement,align,options.length,topLayer,disabled]);
  useLayoutEffect(()=>{
    if(open&&active!==null)menu.current?.querySelector<HTMLElement>('[data-index="'+active+'"]')?.scrollIntoView({block:'nearest'});
  },[active,open]);

  function keyDown(e:React.KeyboardEvent<HTMLButtonElement>){
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='Tab'){close();return;}
    if(e.key==='Escape'&&!open)return;
    const index=enabled.indexOf(active??-1);
    switch(e.key){
      case 'Escape':close();break;
      case 'Home':setActive(first);break;
      case 'End':setActive(last);break;
      case 'ArrowDown':setActive(!open?initial:enabled[index+1]??last);break;
      case 'ArrowUp':setActive(!open?(initial===selected?initial:last):enabled[index-1]??first);break;
      case 'Enter':case ' ':if(open)choose(active);else setActive(initial);break;
      default:{
        if(e.key.length!==1)return;
        const now=Date.now();
        const text=(now-search.current.time<600?search.current.text:'')+e.key.toLowerCase();
        search.current={text,time:now};
        const match=enabled.find(i=>options[i].label.toLowerCase().startsWith(text));
        if(match!==undefined)setActive(match);
      }
    }
    e.preventDefault();e.stopPropagation();
  }

  const popup=open&&<div ref={menu} id={listId} popover={topLayer?'manual':undefined}
    className="wp-choice-menu" role="listbox" aria-label={label||current?.label||placeholder}
    onMouseDown={e=>e.preventDefault()} onClick={e=>{e.stopPropagation();e.preventDefault();}}>
    {!enabled.length&&<div className="wp-menu-empty">No options available</div>}
    {options.map((opt,i)=><React.Fragment key={opt.value+'-'+i}>
      {opt.group&&opt.group!==options[i-1]?.group&&<div className="wp-choice-group">{opt.group}</div>}
      <div id={listId+'-'+i} role="option" aria-selected={i===selected} aria-disabled={opt.disabled}
        data-index={i} data-active={i===active} className="wp-choice-row"
        onClick={()=>choose(i)}>
        {opt.icon&&<span style={{color:opt.color}}>{opt.icon}</span>}
        <span>{opt.label}{opt.subLabel&&<small>{opt.subLabel}</small>}</span>
        {i===selected&&<Check size={15}/>}
      </div>
    </React.Fragment>)}
  </div>;
  return <div className={'wp-select '+className} data-size={size} style={style}>
    <button ref={trigger} type="button" id={id} role="combobox" aria-label={label}
      aria-controls={open?listId:undefined} aria-expanded={open} aria-haspopup="listbox"
      aria-activedescendant={open&&active>=0?listId+'-'+active:undefined}
      className="wp-select-trigger" disabled={disabled} onKeyDown={keyDown}
      onClick={e=>{e.stopPropagation();if(open)close();else setActive(initial);}}>
      {prefix&&<span className="wp-choice-prefix">{prefix}</span>}
      {current?.icon&&<span style={{color:current.color}}>{current.icon}</span>}
      <span className="wp-choice-value" style={{color:current?.color}}>{current?.label??placeholder}</span>
      <ChevronDown size={15}/>
    </button>
    {popup&&(topLayer?popup:createPortal(popup,document.body))}
  </div>;
}
