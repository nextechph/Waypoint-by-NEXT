import type {Account,AccountItem} from './accounts';
export const normalize=(s:string)=>s.trim().toLowerCase();
export const addresses=(value:string)=>Array.from(new Set(value.split(/[,;\s]+/).map(normalize).filter(Boolean))).sort();
export function participants(item:AccountItem,me:string){
  return [...new Set([item.sender,...item.audience])].filter(a=>a!==normalize(me)).sort().join(', ');
}
export function canRead(item:AccountItem,user:Account){
  return item.author_id===user.id || (!item.trashed && item.audience.includes(normalize(user.email)));
}
