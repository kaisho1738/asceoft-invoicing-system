import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const isInvalidEmail = (value) => !value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());

const { data, error } = await supabase
  .from('reminders')
  .select('reminder_id, invoice_id, status, recipient_email, message_id')
  .in('invoice_id', [85, 105]);

if (error) {
  console.error('fetch error', error.message);
  process.exit(1);
}

const rowsToFail = (data || []).filter(
  (row) => row.status !== 'failed' && (isInvalidEmail(row.recipient_email) || !row.message_id)
);

console.log(JSON.stringify({ total: data.length, rowsToFail }, null, 2));

for (const row of rowsToFail) {
  const { error: updateError } = await supabase
    .from('reminders')
    .update({ status: 'failed' })
    .eq('reminder_id', row.reminder_id);

  if (updateError) {
    console.error('update failed', row.reminder_id, updateError.message);
    process.exitCode = 1;
  } else {
    console.log(`updated reminder ${row.reminder_id} for invoice ${row.invoice_id}`);
  }
}
