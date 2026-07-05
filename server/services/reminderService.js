import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as reminderRepo from '../repositories/reminderRepository.js';

const REMINDER_TYPE_MAP = {
    send_now: 'send_now',
    manual: 'send_now',
    automatic_7_days_before_due_date: 'automatic_7_days_before_due_date',
    automatic_1_day_before_due_date: 'automatic_1_day_before_due_date',
};

function serializeReminder(reminder) {
    return {
        reminder_id: reminder.reminder_id,
        invoice_id: reminder.invoice_id,
        sent_at: reminder.sent_at,
        reminder_type: reminder.reminder_type,
        status: reminder.status,
        recipient_email: reminder.recipient_email,
        created_at: reminder.created_at,
    };
}

function normalizeReminderType(reminderType) {
    const normalized = String(reminderType || '').trim().toLowerCase();
    return REMINDER_TYPE_MAP[normalized] || 'send_now';
}

function getInvoiceRecipientEmail(invoice) {
    const contact = invoice.client?.contactpersons?.[0] || {};
    const billing = invoice.client?.billinginformation?.[0] || {};
    return billing.email || contact.email || '';
}

async function getUserCompanyId(userId) {
    const { data: userData, error: userError } = await supabase
        .from('users')
        .select('company_id')
        .eq('clerk_user_id', userId)
        .single();

    if (userError || !userData) {
        throw Object.assign(new Error('User not found in database'), { statusCode: 404 });
    }

    return userData.company_id;
}

async function getInvoiceForCompany(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    return invoice;
}

export function normalizeReminderPayload(body = {}, invoice) {
    const reminderType = normalizeReminderType(body.reminder_type || body.reminderType);
    const isImmediate = reminderType === 'send_now';

    return {
        invoice_id: invoice.invoice_id,
        reminder_type: reminderType,
        status: isImmediate ? 'sent' : 'pending',
        recipient_email: body.recipient_email || getInvoiceRecipientEmail(invoice),
        sent_at: isImmediate ? new Date().toISOString() : body.sent_at || null,
    };
}

export async function getInvoiceReminders(userId, invoiceId) {
    await getInvoiceForCompany(userId, invoiceId);
    const reminders = await reminderRepo.findByInvoiceId(invoiceId);
    return reminders.map(serializeReminder);
}

export async function createInvoiceReminder(userId, invoiceId, body) {
    const invoice = await getInvoiceForCompany(userId, invoiceId);
    const reminderPayload = normalizeReminderPayload(body, invoice);
    const reminder = await reminderRepo.create(reminderPayload);
    return serializeReminder(reminder);
}