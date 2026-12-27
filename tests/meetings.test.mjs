import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
const {outputFiles}=buildSync({entryPoints:['src/lib/meetings.ts'],write:false,platform:'node',bundle:true,format:'cjs'});
const mod={exports:{}};
new Function('module',outputFiles[0].text)(mod);
const {roomLink,meetingId}=mod.exports;
const origin='https://work.example.test/';
const id='wp-3a562257-db74-455e-9eef-36c70e722ff9';
test('room codes and invitations resolve to the same native meeting',()=>{
  assert.equal(roomLink(id,origin),origin+'?meeting='+id);
  assert.equal(meetingId(roomLink(id,origin),origin),id);
});
test('only canonical invitations on this deployment open a call',()=>{
  for(const value of ['https://other.test/?meeting='+id,origin+'?meeting='+id+'&x=y','javascript:alert(1)','team','',id+'x']){
    assert.equal(roomLink(value,origin),'');
  }
});
test('short links and codes retain the existing room identity',()=>{
  const code=Buffer.from(id.slice(3).replaceAll('-',''),'hex').toString('base64url');
  const link=origin+'?m='+code;
  assert.equal(code.length,22);
  assert.equal(roomLink(code,origin),link);
  assert.equal(roomLink(link,origin),link);
  assert.equal(meetingId(link,origin),id);
  assert.equal(roomLink('https://other.test/?m='+code,origin),'');
  assert.equal(roomLink(link+'&x=y',origin),'');
});
test('readable codes work as links and when pasted without hyphens',()=>{
  const code='rga-wpkl-vbt';
  assert.equal(roomLink(' RGAWPKLVBT ',origin),origin+'?m='+code);
  assert.equal(meetingId(origin+'?m='+code,origin),code);
  assert.equal(roomLink(origin+'?m='+code+'&x=y',origin),'');
});
test('shared invitation text includes the inviter, link and code',()=>{
  const {meetingInvitation,pastedMeetingLink}=mod.exports;
  const code='rga-wpkl-vbt';
  const link=origin+'?m='+code;
  const text=meetingInvitation('Alex',link,origin);
  assert.equal(text,`You've been invited to a meeting by Alex on Waypoint.\n\nMeeting link: ${link}\nMeeting code: ${code}`);
  assert.equal(pastedMeetingLink(text,origin),link);
  assert.equal(pastedMeetingLink(text.replace(origin,'https://other.test/'),origin),'');
});
