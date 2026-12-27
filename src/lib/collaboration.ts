import type { Item } from './projectItems';

export function conversation(item: Item, user: string) {
  if (item.recipient) return '@' + (item.author_id === user ? item.recipient : item.sender);
  return item.folder || 'general';
}

export function mergeText(original: string, mine: string, theirs: string) {
  if (mine === original) return theirs;
  if (theirs === original || mine === theirs) return mine;
  const a = original.split('\n'), b = mine.split('\n'), c = theirs.split('\n');
  if (a.length !== b.length || a.length !== c.length) return null;
  if (a.some((line,i)=>line !== b[i] && line !== c[i] && b[i] !== c[i])) return null;
  return a.map((line,i)=>line === b[i] ? c[i] : b[i]).join('\n');
}
