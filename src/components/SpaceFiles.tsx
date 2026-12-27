import { useEffect, useState } from 'react';
import { downloadItem, readPayload, type Item } from '../lib/projectItems';
import { useToastStore } from '../store/useToastStore';
import { timeAgo } from '../lib/workspace';

export function SpaceFiles({item, versions, replace, openPreview=false}: {
  item: Item; versions: Item[]; replace?: (file:File)=>void; openPreview?:boolean;
}) {
  const [preview,setPreview] = useState<Item | undefined>(()=>openPreview&&/\.(png|jpe?g|gif|webp|pdf|txt|csv|md|json|log)$/i.test(item.title)?item:undefined);
  const [src,setSrc] = useState('');
  const [text,setText] = useState('');
  const toast = useToastStore(s=>s.showToast);
  useEffect(()=>{
    if (!preview) return;
    let active = true, url = '';
    setText('Loading…');
    setSrc('');
    readPayload(preview).then(payload=>{
      if (!active) return;
      const data = Uint8Array.from(atob(payload),ch=>ch.charCodeAt(0));
      const ext = preview.title.split('.').pop()?.toLowerCase() || '';
      if (['txt','csv','md','json','log'].includes(ext)) {
        setText(new TextDecoder().decode(data.slice(0,100000)) + (data.length>100000?'…':''));
      } else {
        const mime = ext==='pdf'?'application/pdf':'image/'+(ext==='jpg'?'jpeg':ext);
        url = URL.createObjectURL(new Blob([data],{type:mime}));
        setSrc(url);
      }
    }).catch(()=>{if(active)setText('Preview unavailable.');});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[preview]);
  return <>
    <div className="space-tools">
      {/\.(png|jpe?g|gif|webp|pdf|txt|csv|md|json|log)$/i.test(item.title) &&
        <button className="wp-text-link" onClick={()=>setPreview(preview?undefined:item)}>{preview?'Close preview':'Preview'}</button>}
      {replace && <label className="wp-text-link">Upload version<input className="space-version" type="file"
        onChange={e=>{const f=e.target.files?.[0];if(f)replace(f);e.target.value='';}} /></label>}
      {versions.length>1 && <details><summary>{versions.length} versions</summary>
        {versions.map((v,i)=><button key={v.id} className="wp-text-link" onClick={()=>downloadItem(v).catch(()=>toast('Download failed','error'))}>
          Download v{versions.length-i} · {v.title} · {timeAgo(v.updated_at)}
        </button>)}
      </details>}
    </div>
    {preview && (src ? /\.pdf$/i.test(preview.title)
      ? <iframe title={preview.title} src={src} className="space-preview"/>
      : <img src={src} alt={preview.title} className="space-preview"/> : <pre className="space-preview">{text}</pre>)}
  </>;
}
