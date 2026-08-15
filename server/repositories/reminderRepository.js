import supabase from '../supabase.js';

const REMINDER_SELECT = `
  reminder_id,
  invoice_id,
  sent_at,
  reminder_type,
  status,
  recipient_email,
  message_id,
  created_at
`;

export async function findByInvoiceId(invoiceId) {
    const { data, error } = await supabase
        .from('reminders')
        .select(REMINDER_SELECT)
        .eq('invoice_id', invoiceId)
        .order('created_at', { ascending: false })
        .order('reminder_id', { ascending: false });

    if (error) throw error;
    return data || [];
}

export async function create(reminderData) {
    const { data, error } = await supabase
        .from('reminders')
        .insert(reminderData)
        .select(REMINDER_SELECT)
        .single();

    if (error) throw error;
    return data;
}

export async function updateMessageId(reminderId, messageId) {
    const { data, error } = await supabase
        .from('reminders')
        .update({ message_id: messageId })
        .eq('reminder_id', reminderId)
        .select(REMINDER_SELECT)
        .single();

    if (error) throw error;
    return data;
}

export async function updateStatus(reminderId, updates) {
    const nextValues = { ...updates };
    if (!('status' in nextValues) && !('message_id' in nextValues)) {
        return null;
    }

    const { data, error } = await supabase
        .from('reminders')
        .update(nextValues)
        .eq('reminder_id', reminderId)
        .select(REMINDER_SELECT)
        .single();

    if (error) throw error;
    return data;
}