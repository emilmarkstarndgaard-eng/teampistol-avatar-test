create extension if not exists pg_cron;

select cron.schedule('performio-privacy-retention', '0 6 * * *', $job$
  select tp_next.scan_group_retention_cases();
  select tp_next.anonymize_expired_event_participation();
$job$);
