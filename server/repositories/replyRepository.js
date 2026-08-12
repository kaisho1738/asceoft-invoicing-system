import supabase from '../supabase.js';

const REPLY_SELECT = `
  reply_id,
  reminder_id,
  company_id,
  email_message_id,
  from_email,
  from_name,
  subject,
  snippet,
  is_read,
  created_at,
  reply_attachments (
    attachment_id,
    file_name,
    mime_type,
    file_url,
    size
  )
`;

export async function findByReminderIds(reminderIds) {
    if (!reminderIds || reminderIds.length === 0) return [];

    const { data, error } = await supabase
        .from('replies')
        .select(`${REPLY_SELECT}, reminders (invoice_id, reminder_type)`)
        .in('reminder_id', reminderIds)
        .order('created_at', { ascending: false })
        .order('reply_id', { ascending: false });

    if (error) throw error;
    return data || [];
}

export async function findById(replyId) {
    const { data, error } = await supabase
        .from('replies')
        .select(`${REPLY_SELECT}, reminders (invoice_id, reminder_type)`)
        .eq('reply_id', replyId)
        .single();

    if (error) throw error;
    return data;
}

export async function create(replyData) {
    const { data, error } = await supabase
        .from('replies')
        .insert(replyData)
        .select(REPLY_SELECT)
        .single();

    if (error) {
        // Duplicate reply (unique email_message_id) — safe to ignore on re-poll
        if (error.code === '23505') return null;
        throw error;
    }
    return data;
}

export async function markRead(replyId, companyId) {
    const { data, error } = await supabase
        .from('replies')
        .update({ is_read: true })
        .eq('reply_id', replyId)
        .eq('company_id', companyId)
        .select(REPLY_SELECT)
        .single();

    if (error) throw error;
    return data;
}

export async function findByCompanyId(companyId) {
    const { data, error } = await supabase
        .from('replies')
        .select(REPLY_SELECT)
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .order('reply_id', { ascending: false });

    if (error) throw error;
    return data || [];
}

export async function countUnread(companyId) {
    const { count, error } = await supabase
        .from('replies')
        .select('reply_id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('is_read', false);

    if (error) throw error;
    return count || 0;
}
