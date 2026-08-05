import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as reminderRepo from '../repositories/reminderRepository.js';
import * as reminderService from './reminderService.js';
import { sendEmail } from '../config/email.js'
import { actualInvoice } from './emailTemplates.js'
/*
Service functions for invoice ops.
Handles verfications/requirements before calling repository functions.
Shapes data returned from repositories to match format expected by frontend.
*/

function serializeInvoice(invoice, { hasReminders = false } = {}) {
    const client = invoice.client || {};
    const contact = client.contactpersons?.[0] || {};
    const billing = client.billinginformation?.[0] || {};
    const company = invoice.company || {};
    const sourceItems = invoice.items || invoice.invoiceitems || [];
    const items = sourceItems.map((item, index) => ({
        ...item,
        description: item.description || `Item ${index + 1}`,
    }));

    return {
        invoice_id: invoice.invoice_id,
        client_id: invoice.client_id,
        customer_id: invoice.client_id,
        invoice_date: invoice.invoice_date,
        due_date: invoice.due_date,
        total_amount: invoice.total_amount,
        status: getDisplayInvoiceStatus(invoice, hasReminders),
        void_reason: invoice.void_reason || '',
        voided_at: invoice.voided_at || null,
        created_at: invoice.created_at || null,
        items,
        client_name: client.client_type === 'corporate' ? client.display_name || '' : `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
        client_email: billing.email || contact.email || '',
        company: {
            legal_name: company.legal_name || '',
            tin: company.tin || '',
            company_logo: company.company_logo || '',
        },
        client: {
            client_type: client.client_type,
            display_name: client.display_name,
            contactpersons: client.contactpersons,
            billinginformation: client.billinginformation,
        },
    };
}

function getDisplayInvoiceStatus(invoice, hasReminders) {
    const storedStatus = normalizeStoredStatus(invoice.status);

    if (storedStatus === 'written off') {
        return 'written off';
    }

    if (storedStatus === 'voided') {
        return 'voided';
    }

    if (storedStatus === 'paid') {
        return 'paid';
    }

    if (!hasReminders) {
        return 'unpaid';
    }

    if (invoice.due_date && isDateBefore(invoice.due_date, todayISO())) {
        return 'overdue';
    }

    return storedStatus || 'unpaid';
}

function normalizeInvoiceItems(items = []) {
    return items
        .map((item) => ({
            item_type: item.item_type || 'product',
            description: item.description || '',
            quantity: Number(item.quantity || 0),
            unit_price: Number(item.unit_price || 0),
            frequency: item.frequency || '',
            rate: Number(item.rate || 0),
            total_number: item.total_number === null || item.total_number === undefined ? null : Number(item.total_number || 0),
            additional_charges: Array.isArray(item.additional_charges)
                ? item.additional_charges.map((charge) => ({
                    name: charge.name || '',
                    quantity: Number(charge.quantity || 0),
                    price: Number(charge.price || 0),
                    subtotal: Number(charge.subtotal ?? (Number(charge.quantity || 0) * Number(charge.price || 0))),
                }))
                : [],
            subtotal: Number(item.subtotal || 0),
        }))
        .filter((item) => {
            if (!item.description) return false;
            if (item.item_type === 'service') {
                return item.rate > 0 && (item.frequency ? true : false);
            }
            return item.quantity > 0 && item.unit_price > 0;
        });
}

function normalizeStatus(status) {
    if (!status) return 'unpaid';
    const statusMap = {
        'pending': 'unpaid',
        'partial': 'unpaid',
        'paid': 'paid',
        'not sent': 'unpaid',
        'unpaid': 'unpaid',
        'voided': 'voided',
        'cancelled': 'voided',
        'overdue': 'overdue',
        'written off': 'written off',
        'written_off': 'written off',
    };
    const normalized = String(status).trim().toLowerCase();
    return statusMap[normalized] || 'unpaid';
}

function normalizeStoredStatus(status) {
    if (!status) return 'unpaid';
    const normalized = String(status).trim().toLowerCase();
    if (normalized === 'cancelled') return 'voided';
    if (normalized === 'written off' || normalized === 'written_off') return 'written off';
    return normalized;
}

function isDateBefore(leftDate, rightDate) {
    if (!leftDate || !rightDate) return false;
    return leftDate < rightDate;
}

function todayISO() {
    return new Date().toISOString().slice(0, 10);
}

export function normalizeInvoicePayload(body, { companyId, userId, internalUserId }) {
    const normalizedItems = normalizeInvoiceItems(body.items);
    const totalAmount = Number(body.total_amount ?? normalizedItems.reduce((sum, item) => sum + item.subtotal, 0));

    return {
        client_id: body.customer_id,
        company_id: companyId,
        invoice_date: body.invoice_date || null,
        due_date: body.due_date || null,
        total_amount: totalAmount,
        status: normalizeStatus(body.status),
        void_reason: body.void_reason || null,
        voided_at: body.voided_at || null,
        created_by: internalUserId,
        updated_by: internalUserId,
        items: normalizedItems,
    };
}

export async function getInvoices(userId) {
    const companyId = await getUserCompanyId(userId);
    const invoices = await invoiceRepo.findAllByCompanyId(companyId);
    const reminders = await Promise.all(
        invoices.map(async (invoice) => ({
            invoice_id: invoice.invoice_id,
            hasReminders: (await reminderRepo.findByInvoiceId(invoice.invoice_id)).length > 0,
        })),
    );
    const reminderLookup = new Map(reminders.map((entry) => [entry.invoice_id, entry.hasReminders]));
    return invoices.map((invoice) => serializeInvoice(invoice, { hasReminders: reminderLookup.get(invoice.invoice_id) || false })).sort((a, b) => b.invoice_id - a.invoice_id);
}

export async function getClientInvoices(userId, clientId) {
    const companyId = await getUserCompanyId(userId);

    const { data: clientData } = await supabase
        .from('client')
        .select('company_id')
        .eq('client_id', clientId)
        .single();

    if (!clientData || clientData.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    const invoices = await invoiceRepo.findByClientId(clientId);
    const reminders = await Promise.all(
        invoices.map(async (invoice) => ({
            invoice_id: invoice.invoice_id,
            hasReminders: (await reminderRepo.findByInvoiceId(invoice.invoice_id)).length > 0,
        })),
    );
    const reminderLookup = new Map(reminders.map((entry) => [entry.invoice_id, entry.hasReminders]));
    return invoices.map((invoice) => serializeInvoice(invoice, { hasReminders: reminderLookup.get(invoice.invoice_id) || false })).sort((a, b) => b.invoice_id - a.invoice_id);
}

export async function createInvoice(userId, body) {
    const companyId = await getUserCompanyId(userId);
    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });
    const invoice = await invoiceRepo.create(invoicePayload);

    const immediateReminderRequested = Boolean(body.send_reminder_immediately || body.sendReminderImmediately);
    if (immediateReminderRequested) {
        const reminderPayload = reminderService.normalizeReminderPayload({ reminder_type: 'send_now' }, invoice);
        await reminderRepo.create(reminderPayload);
        reminderService.sendReminderEmail(invoice, companyId).catch((err) =>
            console.error('Reminder email failed:', err.message),
        );
    }

    return serializeInvoice({ ...invoice, items: invoicePayload.items }, { hasReminders: immediateReminderRequested });
}

export async function updateInvoice(userId, invoiceId, body) {
    const companyId = await getUserCompanyId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
    if (getDisplayInvoiceStatus(existingInvoice, hasReminders) !== 'unpaid') {
        throw Object.assign(new Error('Only unpaid invoices can be edited'), { statusCode: 409 });
    }

    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });
    const invoice = await invoiceRepo.update(invoiceId, invoicePayload);
    return serializeInvoice({ ...invoice, items: invoicePayload.items }, { hasReminders: false });
}

export async function deleteInvoice(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
    if (getDisplayInvoiceStatus(existingInvoice, hasReminders) !== 'unpaid') {
        throw Object.assign(new Error('Only unpaid invoices can be deleted'), { statusCode: 409 });
    }

    await invoiceRepo.remove(invoiceId);
    return { invoice_id: invoiceId };
}

export async function voidInvoice(userId, invoiceId, body = {}) {
    const companyId = await getUserCompanyId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
    const displayStatus = getDisplayInvoiceStatus(existingInvoice, hasReminders);

    if (displayStatus === 'voided') {
        throw Object.assign(new Error('Invoice is already voided'), { statusCode: 409 });
    }

    if (displayStatus === 'paid') {
        throw Object.assign(new Error('Paid invoices cannot be voided'), { statusCode: 409 });
    }

    const internalUserId = await getUserInternalId(userId);
    const voidReason = String(body.void_reason || body.voidReason || '').trim();
    const invoiceItems = existingInvoice.items || existingInvoice.invoiceitems || [];

    const voidedInvoice = await invoiceRepo.update(invoiceId, {
        client_id: existingInvoice.client_id,
        company_id: existingInvoice.company_id,
        invoice_date: existingInvoice.invoice_date,
        due_date: existingInvoice.due_date,
        total_amount: existingInvoice.total_amount,
        status: 'voided',
        void_reason: voidReason,
        voided_at: new Date().toISOString(),
        created_by: existingInvoice.created_by,
        updated_by: internalUserId,
        items: invoiceItems,
    });

    const replacementInvoice = await invoiceRepo.create({
        client_id: existingInvoice.client_id,
        company_id: existingInvoice.company_id,
        invoice_date: existingInvoice.invoice_date,
        due_date: existingInvoice.due_date,
        total_amount: existingInvoice.total_amount,
        status: 'unpaid',
        created_by: internalUserId,
        updated_by: internalUserId,
        items: invoiceItems,
    });

    return {
        voided_invoice: serializeInvoice({ ...voidedInvoice, items: invoiceItems }, { hasReminders }),
        replacement_invoice: serializeInvoice({ ...replacementInvoice, items: invoiceItems }, { hasReminders: false }),
    };
}

function formatInvoiceLabelForSend(invoiceId) {
    return `INV-${String(invoiceId).padStart(4, '0')}`;
}

export async function sendInvoice(userId, invoiceId, body = {}) {
    const companyId = await getUserCompanyId(userId);
    const internalUserId = await getUserInternalId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const { clientEmail, clientName, attachment } = body;

    if (!clientEmail) {
        throw Object.assign(new Error('Client email is required to send invoice'), { statusCode: 400 });
    }

    if (!attachment || !attachment.content) {
        throw Object.assign(new Error('PDF attachment is required'), { statusCode: 400 });
    }

    const { data: companyData } = await supabase
        .from('company')
        .select('legal_name')
        .eq('company_id', companyId)
        .single();
    const companyName = companyData?.legal_name;

    const invoiceLabel = formatInvoiceLabelForSend(invoiceId);
    const dueDate = existingInvoice.due_date;
    const invoiceMessageId = reminderService.buildInvoiceMessageId(invoiceId);

    await sendEmail({
        to: clientEmail,
        subject: `Invoice ${invoiceLabel} from ${companyName}`,
        html: actualInvoice({ clientName, invoiceLabel, dueDate, companyName }),
        messageId: invoiceMessageId,
        attachments: [
            {
                filename: attachment.filename,
                content: attachment.content,
                encoding: 'base64',
                contentType: attachment.contentType,
            },
        ],
    });

    const invoiceItems = existingInvoice.items || existingInvoice.invoiceitems || [];
    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;

    // Track the invoice send as a reminder-type row so client replies to the
    // invoice email are captured by the reply poller (Message-ID lookup) and
    // surface in the invoice's notifications.
    const sentReminder = await reminderRepo.create({
        invoice_id: invoiceId,
        reminder_type: 'invoice',
        status: 'sent',
        recipient_email: clientEmail,
        sent_at: new Date().toISOString(),
    });
    await reminderRepo.updateMessageId(sentReminder.reminder_id, invoiceMessageId);

    const updatedInvoice = await invoiceRepo.update(invoiceId, {
        client_id: existingInvoice.client_id,
        company_id: existingInvoice.company_id,
        invoice_date: existingInvoice.invoice_date,
        due_date: existingInvoice.due_date,
        total_amount: existingInvoice.total_amount,
        status: existingInvoice.status,
        void_reason: existingInvoice.void_reason,
        voided_at: existingInvoice.voided_at,
        created_by: existingInvoice.created_by,
        updated_by: internalUserId,
        items: invoiceItems,
    });

    return serializeInvoice({ ...updatedInvoice, items: invoiceItems }, { hasReminders });
}

export async function getInvoiceById(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    return serializeInvoice(invoice);
}

export async function writeOffClientInvoices(userId, clientId, voidReason = 'Client archived') {
    const companyId = await getUserCompanyId(userId);
    const { data: clientData } = await supabase
        .from('client')
        .select('company_id')
        .eq('client_id', clientId)
        .single();

    if (!clientData || clientData.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    return invoiceRepo.writeOffInvoicesByClientId(clientId, voidReason);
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

async function getUserInternalId(userId) {
    const { data: userData, error: userError } = await supabase
        .from('users')
        .select('user_id')
        .eq('clerk_user_id', userId)
        .single();

    if (userError || !userData) {
        throw Object.assign(new Error('User not found in database'), { statusCode: 404 });
    }

    return userData.user_id;
}

