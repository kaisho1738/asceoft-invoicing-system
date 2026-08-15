import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as reminderRepo from '../repositories/reminderRepository.js';
import * as clientRepo from '../repositories/clientRepository.js';
import { sendEmail, getFromAddress } from '../config/email.js';
import { invoiceReminder, archiveReminder } from './emailTemplates.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

const REMINDER_TYPE_MAP = {
    send_now: 'send_now',
    manual: 'send_now',
};

export function serializeReminder(reminder) {
    return {
        reminder_id: reminder.reminder_id,
        invoice_id: reminder.invoice_id,
        sent_at: reminder.sent_at,
        reminder_type: reminder.reminder_type,
        status: reminder.status,
        recipient_email: reminder.recipient_email,
        error_message: reminder.error_message || null,
        message_id: reminder.message_id || null,
        created_at: reminder.created_at,
    };
}

function normalizeReminderType(reminderType) {
    const normalized = String(reminderType || '').trim().toLowerCase();
    return REMINDER_TYPE_MAP[normalized] || 'send_now';
}

function buildMessageId(prefix, id, fromAddress = getFromAddress() || 'noreply@asceoft.com') {
    const domain = fromAddress.includes('@') ? fromAddress.split('@')[1] : 'asceoft.com';
    return `<asceoft-${prefix}-${id}@${domain}>`;
}

export function buildReminderMessageId(reminderId, fromAddress) {
    return buildMessageId('reminder', reminderId, fromAddress);
}

export function buildInvoiceMessageId(invoiceId, fromAddress) {
    return buildMessageId('invoice', invoiceId, fromAddress);
}

export function getInvoiceRecipientEmail(invoice) {
    const contact = invoice.client?.contactpersons?.[0] || {};
    const billing = invoice.client?.billinginformation?.[0] || {};
    return billing.email || contact.email || '';
}

export function getInvoiceClientName(invoice) {
    const client = invoice.client || {};
    if (client.client_type === 'corporate') {
        return client.display_name || '';
    }
    const contact = client.contactpersons?.[0] || {};
    return `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Valued Client';
}

export function getClientRecipientEmail(client) {
    const contact = client.contactpersons?.[0] || {};
    const billing = client.billinginformation?.[0] || {};
    return billing.email || contact.email || '';
}

export function getClientDisplayName(client) {
    if (!client) return 'Valued Client';
    if (client.client_type === 'corporate') {
        return client.display_name || '';
    }
    const contact = client.contactpersons?.[0] || {};
    return `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Valued Client';
}

async function getUserCompanyId(userId, orgId) {
    return await getActiveCompanyId(orgId, userId);
}

async function getCompanyName(companyId) {
    const { data, error } = await supabase
        .from('company')
        .select('legal_name')
        .eq('company_id', companyId)
        .single();
    console.log('companyId:', companyId);
    console.log('getCompanyName data:', data, 'error:', error);
    if (error || !data) return 'Asceoft Invoicing';
    return data.legal_name || 'Asceoft Invoicing';
}

async function getInvoiceForCompany(userId, invoiceId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    return { invoice, companyId };
}

export function formatInvoiceLabel(invoiceId) {
    return `INV-${String(invoiceId).padStart(4, '0')}`;
}

export function formatDisplayDate(dateISO) {
    if (!dateISO) return '';
    const datePart = String(dateISO).slice(0, 10);
    const date = new Date(`${datePart}T00:00:00`);
    if (Number.isNaN(date.getTime())) return dateISO;
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
}

export function formatCurrency(amount) {
    const numericAmount = Number(amount) || 0;
    return `₱${numericAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDeliveryError(error) {
    const rawMessage = error?.message || String(error || 'Email delivery failed');
    return rawMessage.replace(/\s+/g, ' ').trim().slice(0, 140) || 'Email delivery failed';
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

export async function getInvoiceReminders(userId, invoiceId, orgId) {
    const { invoice } = await getInvoiceForCompany(userId, invoiceId, orgId);
    const reminders = await reminderRepo.findByInvoiceId(invoiceId);
    return reminders.map(serializeReminder);
}

export async function sendReminderEmail(invoice, companyId, reminder) {
    const companyName = await getCompanyName(companyId);
    const clientName = getInvoiceClientName(invoice);
    const invoiceLabel = formatInvoiceLabel(invoice.invoice_id);
    const amountLabel = formatCurrency(invoice.total_amount);
    const dueDate = formatDisplayDate(invoice.due_date);
    const recipientEmail = getInvoiceRecipientEmail(invoice);

    if (!recipientEmail) {
        console.warn(`No recipient email for invoice ${invoiceLabel}, skipping SMTP send`);
        return;
    }

    const messageId = buildReminderMessageId(reminder.reminder_id);

    try {
        await sendEmail({
            to: recipientEmail,
            subject: `Payment Reminder — ${invoiceLabel}`,
            html: invoiceReminder({ clientName, invoiceLabel, amountLabel, dueDate, companyName }),
            messageId,
        });

        return await reminderRepo.updateMessageId(reminder.reminder_id, messageId);
    } catch (err) {
        const errorMessage = formatDeliveryError(err);
        console.error(`Email send failed for ${invoiceLabel} to ${recipientEmail}:`, errorMessage);
        return await reminderRepo.updateStatus(reminder.reminder_id, {
            status: 'failed',
        });
    }
}

export async function createInvoiceReminder(userId, invoiceId, body, orgId) {
    const { invoice, companyId } = await getInvoiceForCompany(userId, invoiceId, orgId);
    if (invoice.invoice_status === 'not sent') {
        throw Object.assign(
            new Error('Send the invoice through the invoice builder before sending reminders'),
            { statusCode: 400 }
        );
    }

    const reminderPayload = normalizeReminderPayload(body, invoice);
    const reminder = await reminderRepo.create(reminderPayload);
    const serialized = serializeReminder(reminder);

    if (reminderPayload.status === 'sent') {
        const sent = await sendReminderEmail(invoice, companyId, reminder);
        if (sent) return serializeReminder(sent);
    }

    return serialized;
}

const DEFAULT_ARCHIVE_DEADLINE_DAYS = 7;

function addDaysToISO(days) {
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}


// Sends a pre-archive notice to a client's primary contact
export async function sendArchiveReminder(userId, clientId, orgId, options = {}) {
    const companyId = await getUserCompanyId(userId, orgId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    const invoices = await invoiceRepo.findByClientId(clientId);
    const unpaidInvoices = invoices.filter((inv) =>
        !['paid', 'voided', 'written off'].includes(String(inv.invoice_status || '').toLowerCase())
    );

    if (unpaidInvoices.length === 0) {
        throw Object.assign(
            new Error('This client has no unpaid invoices to remind about'),
            { statusCode: 400 }
        );
    }

    const companyName = await getCompanyName(companyId);
    const clientName = getClientDisplayName(client);
    const recipientEmail = getClientRecipientEmail(client);

    if (!recipientEmail) {
        throw Object.assign(
            new Error('Client has no email address to send the archive reminder to'),
            { statusCode: 400 }
        );
    }

    const totalAmount = unpaidInvoices.reduce((sum, inv) => sum + (Number(inv.total_amount) || 0), 0);
    const totalAmountLabel = formatCurrency(totalAmount);

    const deadlineDays = Number(options.deadline_days ?? DEFAULT_ARCHIVE_DEADLINE_DAYS);
    const deadlineDate = formatDisplayDate(addDaysToISO(deadlineDays));

    const reminderInvoices = unpaidInvoices.map((inv) => ({
        invoiceLabel: formatInvoiceLabel(inv.invoice_id),
        dueDate: formatDisplayDate(inv.due_date),
        amountLabel: formatCurrency(inv.total_amount),
    }));

    const messageId = buildMessageId('archive-reminder', clientId);

    await sendEmail({
        to: recipientEmail,
        subject: `Important: Your data with ${companyName} will be archived`,
        html: archiveReminder({
            clientName,
            companyName,
            unpaidInvoices: reminderInvoices,
            totalAmountLabel,
            deadlineDate,
        }),
        messageId,
    });

    return {
        client_id: clientId,
        recipient_email: recipientEmail,
        unpaid_invoice_count: unpaidInvoices.length,
        total_amount: totalAmount,
        deadline_date: deadlineDate,
        message_id: messageId,
    };
}
