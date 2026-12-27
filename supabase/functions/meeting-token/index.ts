import { createClient } from 'npm:@supabase/supabase-js@2';
import { AccessToken, RoomServiceClient } from 'npm:livekit-server-sdk@2';

Deno.serve(async request => {
  const headers = {
    'Access-Control-Allow-Origin': Deno.env.get('WAYPOINT_ORIGIN') || '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
  };
  const reply = (status:number, data:object) => Response.json(data,{status,headers});
  if(request.method==='OPTIONS')return new Response(null,{headers});
  if(request.method!=='POST')return reply(405,{error:'POST required'});
  const jwt=request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!jwt)return reply(401,{error:'Sign in first'});
  const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!);
  const {data:{user},error}=await client.auth.getUser(jwt);
  if(error || !user)return reply(401,{error:'Sign in first'});
  const input=await request.json().catch(()=>null);
  if(typeof input?.room!=='string'||!(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/).test(input.room)){
    return reply(400,{error:'Invalid meeting invite'});
  }
  const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const action=input.action??'join';
  if(action==='create'){
    const access=input.access==='invited'?'invited':'waiting_room';
    const guests=Array.isArray(input.guests)?input.guests.filter((email:unknown)=>typeof email==='string'&&email.length<=254).slice(0,30).map((email:string)=>email.trim().toLowerCase()):[];
    const start=typeof input.startsAt==='string'?Date.parse(input.startsAt):Date.now();
    if(!Number.isFinite(start)||start>Date.now()+366*86400000)return reply(400,{error:'Invalid meeting date'});
    const {error}=await admin.from('meeting_rooms').insert({
      id:input.room, owner_id:user.id,access,guests,
      expires_at:new Date(Math.max(start,Date.now())+86400000).toISOString(),
    });
    if(error)return error.code==='23505'?reply(200,{status:'collision'}):reply(503,{error:'Meeting could not be created'});
    return reply(200,{status:'created'});
  }
  const {data:room,error:lookupError}=await admin.from('meeting_rooms').select('owner_id,access,guests,expires_at,closed').eq('id',input.room).maybeSingle();
  if(lookupError)return reply(503,{error:'Meeting admission unavailable'});
  if(!room||room.closed||Date.parse(room.expires_at)<=Date.now())return reply(200,{status:'unavailable'});
  const host=room.owner_id===user.id;
  if(action==='status')return reply(200,{status:'active'});
  if(action==='end'){
    if(!host)return reply(403,{error:'Host access required'});
    const {error}=await admin.from('meeting_rooms').update({closed:true}).eq('id',input.room).eq('owner_id',user.id);
    if(error)return reply(503,{error:'Could not end the meeting'});

    const server=Deno.env.get('LIVEKIT_URL');
    const key=Deno.env.get('LIVEKIT_API_KEY');
    const secret=Deno.env.get('LIVEKIT_API_SECRET');
    if(server&&key&&secret){
      try{
        const rooms=new RoomServiceClient(server.replace(/^wss:/,'https:'),key,secret);
        await rooms.deleteRoom(input.room);
      }catch{
        // Clients also check the closed state, including during a media service outage.
      }
    }
    return reply(200,{status:'closed'});
  }

  const queue=admin.from('meeting_admissions');
  if(action==='list'||action==='decide'||action==='close'||action==='reschedule'){
    if(!host)return reply(403,{error:'Host access required'});
    if(action==='reschedule'){
      const start=typeof input.startsAt==='string'?Date.parse(input.startsAt):NaN;
      if(!Number.isFinite(start)||start>Date.now()+366*86400000)return reply(400,{error:'Invalid meeting date'});
      const {error}=await admin.from('meeting_rooms').update({expires_at:new Date(Math.max(start,Date.now())+86400000).toISOString()}).eq('id',input.room).eq('owner_id',user.id);
      return error?reply(503,{error:'Could not update the meeting'}):reply(200,{status:'updated'});
    }
    if(action==='close'){
      const {error}=await admin.from('meeting_rooms').update({closed:true}).eq('id',input.room).eq('owner_id',user.id);
      return error?reply(503,{error:'Could not close the meeting'}):reply(200,{status:'closed'});
    }
    if(action==='list'){
      const {data,error}=await queue.select('guest_id,guest_name,guest_email').eq('room_id',input.room).eq('status','pending').order('requested_at').limit(50);
      return error?reply(503,{error:'Waiting room unavailable'}):reply(200,{requests:data});
    }
    if(typeof input.guest!=='string'||!['admitted','declined'].includes(input.decision))return reply(400,{error:'Invalid admission decision'});
    const {error}=await queue.update({status:input.decision}).eq('room_id',input.room).eq('guest_id',input.guest).eq('status','pending');
    return error?reply(503,{error:'Could not update admission'}):reply(200,{status:'updated'});
  }
  if(action==='withdraw'){
    const {error}=await queue.delete().eq('room_id',input.room).eq('guest_id',user.id).eq('status','pending');
    return error?reply(503,{error:'Could not withdraw request'}):reply(200,{status:'withdrawn'});
  }
  if(action!=='join')return reply(400,{error:'Unsupported action'});
  if(!host){
    if(room.access==='invited'){
      if(!user.email_confirmed_at||!room.guests.includes(user.email?.toLowerCase()))return reply(200,{status:'declined'});
    }else{
      if(!user.email_confirmed_at)return reply(200,{status:'declined'});
      const {data:request,error}=await queue.select('status').eq('room_id',input.room).eq('guest_id',user.id).maybeSingle();
      if(error)return reply(503,{error:'Waiting room unavailable'});
      if(!request){
        const {error:insertError}=await queue.upsert({
          room_id:input.room,guest_id:user.id,guest_email:user.email,
          guest_name:String(user.user_metadata?.full_name||user.user_metadata?.name||user.email).slice(0,80),
        },{onConflict:'room_id,guest_id',ignoreDuplicates:true});
        if(insertError)return reply(503,{error:'Could not request admission'});
      }
      if(request?.status!=='admitted')return reply(200,{status:request?.status??'pending'});
    }
  }
  const url=Deno.env.get('LIVEKIT_URL'),key=Deno.env.get('LIVEKIT_API_KEY'),secret=Deno.env.get('LIVEKIT_API_SECRET');
  if(!url?.startsWith('wss://') || !key || !secret)return reply(503,{error:'Meeting service unavailable'});
  const token=new AccessToken(key,secret,{identity:user.id,name:String(user.user_metadata?.full_name || user.email?.split('@')[0] || 'Member').slice(0,80),ttl:'60s'});
  token.addGrant({roomJoin:true,room:input.room,canPublish:true,canSubscribe:true,canPublishData:true});
  return reply(200,{status:'admitted',host,url,token:await token.toJwt()});
});
