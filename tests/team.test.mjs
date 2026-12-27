import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const { outputFiles } = buildSync({
  entryPoints:['src/lib/collaboration.ts'],
  write:false,platform:'node',bundle:true,packages:'external',
});
const mod={exports:{}};
new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
const {mergeText,conversation}=mod.exports;
test('merges separate line edits',()=>{
  assert.equal(mergeText('a\nb','A\nb','a\nB'),'A\nB');
  assert.equal(mergeText('a','a','new\nline'),'new\nline');
});
test('keeps conflicting versions separate',()=>{
  assert.equal(mergeText('old','mine','theirs'),null);
  assert.equal(mergeText('a\nb','new\na\nb','a\nB'),null);
});
test('direct conversation follows the other participant',()=>{
  const dm={author_id:'a',sender:'a@example.test',recipient:'b@example.test',folder:'general'};
  assert.equal(conversation(dm,'a'),'@b@example.test');
  assert.equal(conversation(dm,'b'),'@a@example.test');
  assert.equal(conversation({folder:''},'a'),'general');
  assert.equal(conversation({folder:'design'},'a'),'design');
});
