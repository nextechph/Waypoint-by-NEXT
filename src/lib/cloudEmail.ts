import {isSupabaseConfigured,supabase} from './supabase';
import type {EmailSettings} from '../types';

const columns = {
  enabled:'enabled',
  notifyOnAssign:'notify_on_assign',
  notifyOnDue:'notify_on_due',
  notifyOnStatusChange:'notify_on_status_change',
  notifyOnMention:'notify_on_mention',
  notifyOnPlanner:'notify_on_planner',
} as const;

type Preference = keyof typeof columns;
export type CloudEmailPreferences = Pick<EmailSettings, Exclude<Preference,'notifyOnPlanner'>> & {notifyOnPlanner:boolean};
type PreferenceRow = Record<(typeof columns)[Preference], boolean>;
const preferences = Object.keys(columns) as Preference[];

export const cloudEmailEnabled = () => isSupabaseConfigured() && import.meta.env.VITE_SERVER_EMAIL === 'true';

export async function loadCloudEmailPreferences(userId:string):Promise<CloudEmailPreferences>{
  const {data,error}=await supabase.from('email_notification_preferences').select(Object.values(columns).join(','))
    .eq('user_id',userId).maybeSingle<PreferenceRow>();
  if(error)throw error;
  return {
    enabled:data?.enabled??false,
    notifyOnAssign:data?.notify_on_assign??true,
    notifyOnDue:data?.notify_on_due??true,
    notifyOnStatusChange:data?.notify_on_status_change??true,
    notifyOnMention:data?.notify_on_mention??true,
    notifyOnPlanner:data?.notify_on_planner??false,
  };
}

export async function saveCloudEmailPreferences(userId:string,patch:Partial<CloudEmailPreferences>){
  const updates=Object.fromEntries(preferences.flatMap(key=>typeof patch[key]==='boolean'?[[columns[key],patch[key]]]:[]));
  const {error}=await supabase.from('email_notification_preferences').upsert({user_id:userId,...updates},{onConflict:'user_id'});
  if(error)throw error;
}
