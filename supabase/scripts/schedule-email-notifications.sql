-- Run once on hosted Supabase after deploying the email-notifications function.
-- Create Vault secrets waypoint_email_project_url and waypoint_email_cron_secret first.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'waypoint-email-notifications',
  '* * * * *',
  $job$
    select net.http_post(
      url := rtrim(project.decrypted_secret, '/') || '/functions/v1/email-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-waypoint-cron-secret', secret.decrypted_secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    )
    from vault.decrypted_secrets project
    cross join vault.decrypted_secrets secret
    where project.name = 'waypoint_email_project_url'
      and secret.name = 'waypoint_email_cron_secret';
  $job$
);
