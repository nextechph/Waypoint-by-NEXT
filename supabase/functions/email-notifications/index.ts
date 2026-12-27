import {timingSafeEqual} from 'node:crypto';
import nodemailer from 'npm:nodemailer@11.3.0';
import {createClient} from 'npm:@supabase/supabase-js@2.112.4';

interface Job {
  id: string;
  lease: string;
  email: string;
  subject: string;
  body: string;
  attempts: number;
}

const encoder = new TextEncoder();
const emailPattern = /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/;
const json = (body: object, status = 200) => Response.json(body, {status});

Deno.serve(async request => {
  if (request.method !== 'POST') return json({error: 'Method not allowed'}, 405);
  const secret = Deno.env.get('WAYPOINT_EMAIL_CRON_SECRET');
  const presented = request.headers.get('x-waypoint-cron-secret') ?? '';
  const actual = encoder.encode(presented);
  const expected = encoder.encode(secret ?? '');
  if (!secret || expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
    return json({error: 'Unauthorized'}, 401);
  }

  const sender = Deno.env.get('GMAIL_SMTP_USER')?.trim();
  const password = Deno.env.get('GMAIL_SMTP_APP_PASSWORD')?.replace(/\s/g, '');
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!sender || !emailPattern.test(sender) || !password || !url || !key) {
    return json({error: 'Email delivery is not configured'}, 503);
  }

  const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
  const {data, error} = await db.rpc('claim_waypoint_emails');
  if (error) {
    console.error('Could not claim Waypoint email jobs', error.code);
    return json({error: 'Queue unavailable'}, 503);
  }
  const jobs = data as Job[];
  if (!jobs.length) return json({sent: 0, failed: 0});

  const smtp = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {user: sender, pass: password},
    pool: true,
    maxConnections: 1,
    maxMessages: 5,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  let sent = 0;
  let failed = 0;
  try {
    for (const job of jobs) {
      let delivered = false;
      try {
        if (!emailPattern.test(job.email)) throw new Error('Invalid account email');
        const message = await smtp.sendMail({
          from: {name: 'Waypoint', address: sender},
          to: {name: '', address: job.email},
          subject: job.subject.replace(/[\r\n]+/g, ' '),
          text: job.body,
        });
        delivered = message.accepted.length === 1;
      } catch {
        // The queue lease is held until the retry time is persisted.
      }

      const patch = delivered
        ? {sent_at: new Date().toISOString(), lease: null}
        : {available_at: new Date(Date.now() + 2 ** job.attempts * 60_000).toISOString(), lease: null};
      const {error: updateError} = await db.from('email_notification_jobs')
        .update(patch).eq('id', job.id).eq('lease', job.lease);
      if (delivered && !updateError) sent++;
      else {
        failed++;
        console.error('Waypoint email job needs attention', job.id, updateError?.code ?? 'smtp');
      }
    }
  } finally {
    smtp.close();
  }

  return json({sent, failed}, failed ? 502 : 200);
});
