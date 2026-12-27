import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
const mod={exports:{}};
const {outputFiles}=buildSync({entryPoints:['src/lib/participants.ts'],bundle:true,format:'cjs',write:false});
new Function('module',outputFiles[0].text)(mod);
const {participants,addresses,canRead}=mod.exports;
const owner={id:'a',email:'a@example.test'};
const member={id:'b',email:'b@example.test'};
const other={id:'c',email:'c@example.test'};
const item={author_id:owner.id,sender:owner.email,audience:[member.email]};
test('normalize, deduplicate and sort recipients',()=>{
  assert.deepEqual(addresses('B@example.test; a@example.test, b@example.test'),[owner.email,member.email]);
});
test('local visibility requires ownership or a current share',()=>{
  assert.ok(canRead(item,owner));
  assert.ok(canRead(item,member));
  assert.ok(!canRead(item,other));
  assert.ok(!canRead({...item,trashed:true},member));
  assert.ok(!canRead({...item,audience:[]},member));
});
test('every reply in a group resolves to the same conversation',()=>{
  const sent={...item,audience:[member.email,other.email]};
  const reply={sender:other.email,audience:[member.email,owner.email]};
  assert.equal(participants(sent,member.email),participants(reply,member.email));
  assert.notEqual(participants(sent,member.email),participants(item,member.email));
});
