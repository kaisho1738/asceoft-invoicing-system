import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as reminderRepo from '../repositories/reminderRepository.js';
import * as clientRepo from '../repositories/clientRepository.js';
import * as reminderService from './reminderService.js';
import * as paymentService from './paymentService.js';
import { sendEmail } from '../config/email.js'
import { actualInvoice, paymentApproved, paymentRejected } from './emailTemplates.js'
import { getActiveCompanyId } from '../utils/companyHelper.js';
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
    const creator = invoice.users || {};
    const preparedBy = `${creator.first_name || ''} ${creator.last_name || ''}`.trim();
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
        vat_amount: invoice.vat_amount != null ? Number(invoice.vat_amount) : 0,
        vat_percentage: invoice.vat_percentage != null ? Number(invoice.vat_percentage) : 0,
        invoice_status: getDisplayInvoiceStatus(invoice, hasReminders),
        payment_status: invoice.payment_status || 'awaiting',
        void_reason: invoice.void_reason || '',
        voided_at: invoice.voided_at || null,
        created_at: invoice.created_at || null,
        created_by: invoice.created_by,
        prepared_by: preparedBy,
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
    const storedStatus = invoice.invoice_status;

    if (storedStatus === 'written off') {
        return 'written off';
    }

    if (storedStatus === 'voided') {
        return 'voided';
    }

    if (storedStatus === 'paid') {
        return 'paid';
    }

    if (storedStatus === 'not sent') {
        return 'not sent';
    }

    if (!hasReminders) {
        return 'unpaid';
    }

    if (invoice.due_date && isDateBefore(invoice.due_date, todayISO())) {
        return 'overdue';
    }

    return storedStatus || 'not sent';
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

const VALID_INVOICE_STATUSES = new Set(['not sent', 'unpaid', 'paid', 'overdue', 'voided', 'written off']);

function normalizeInvoiceStatus(status) {
    if (!status || !String(status).trim()) {
        return 'not sent';
    }
    const normalized = String(status).trim().toLowerCase();
    if (!VALID_INVOICE_STATUSES.has(normalized)) {
        throw Object.assign(new Error('Invalid invoice status'), { statusCode: 400 });
    }
    return normalized;
}

function isDateBefore(leftDate, rightDate) {
    if (!leftDate || !rightDate) return false;
    return leftDate < rightDate;
}

function todayISO() {
    return new Date().toISOString().slice(0, 10);
}

function normalizePaymentStatus(status) {
    if (!status) return 'awaiting';
    const validStatuses = ['awaiting', 'pending', 'approved', 'rejected'];
    const normalized = String(status).trim().toLowerCase();
    return validStatuses.includes(normalized) ? normalized : 'awaiting';
}

export function normalizeInvoicePayload(body, { companyId, userId, internalUserId }) {
    const normalizedItems = normalizeInvoiceItems(body.items);
    const totalAmount = Number(body.total_amount ?? normalizedItems.reduce((sum, item) => sum + item.subtotal, 0));

    const vatPercentage = Number(body.vat_percentage ?? 0);
    const vatAmount = Number(body.vat_amount ?? (vatPercentage > 0 ? (totalAmount * vatPercentage) / 100 : 0));

    return {
        client_id: body.customer_id,
        company_id: companyId,
        invoice_date: body.invoice_date || null,
        due_date: body.due_date || null,
        total_amount: totalAmount,
        vat_amount: vatAmount,
        vat_percentage: vatPercentage,
        invoice_status: normalizeInvoiceStatus(body.invoice_status),
        payment_status: normalizePaymentStatus(body.payment_status),
        void_reason: body.void_reason || null,
        voided_at: body.voided_at || null,
        created_by: internalUserId,
        updated_by: internalUserId,
        items: normalizedItems,
    };
}

export async function getInvoices(userId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    await invoiceRepo.markPastDueUnpaidAsOverdueByCompanyId(companyId, todayISO());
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

export async function getClientInvoices(userId, clientId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);

    const { data: clientData } = await supabase
        .from('client')
        .select('company_id')
        .eq('client_id', clientId)
        .single();

    if (!clientData || clientData.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    await invoiceRepo.markPastDueUnpaidAsOverdueByClientId(clientId, todayISO());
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

export async function createInvoice(userId, body, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });

    if (invoicePayload.client_id) {
        const client = await clientRepo.findById(invoicePayload.client_id);
        if (client && client.deleted_at) {
            throw Object.assign(new Error('Error: The Client is archived'), { statusCode: 400 });
        }
    }

    const invoice = await invoiceRepo.create(invoicePayload);

    const immediateReminderRequested = Boolean(body.send_reminder_immediately || body.sendReminderImmediately);
    if (immediateReminderRequested) {
        const reminderPayload = reminderService.normalizeReminderPayload({ reminder_type: 'send_now' }, invoice);
        const reminder = await reminderRepo.create(reminderPayload);
        reminderService.sendReminderEmail(invoice, companyId, reminder).catch((err) =>
            console.error('Reminder email failed:', err.message),
        );
    }

    return serializeInvoice({ ...invoice, items: invoicePayload.items }, { hasReminders: immediateReminderRequested });
}

export async function updateInvoice(userId, invoiceId, body, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
    const displayStatus = getDisplayInvoiceStatus(existingInvoice, hasReminders);
    if (displayStatus !== 'not sent') {
        throw Object.assign(new Error('Only not sent invoices can be edited'), { statusCode: 409 });
    }

    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });
    const invoice = await invoiceRepo.update(invoiceId, invoicePayload);
    return serializeInvoice({ ...invoice, items: invoicePayload.items }, { hasReminders: false });
}

export async function deleteInvoice(userId, invoiceId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
    const displayStatus = getDisplayInvoiceStatus(existingInvoice, hasReminders);
    if (displayStatus !== 'unpaid' && displayStatus !== 'not sent') {
        throw Object.assign(new Error('Only unpaid or not sent invoices can be deleted'), { statusCode: 409 });
    }

    await invoiceRepo.remove(invoiceId);
    return { invoice_id: invoiceId };
}

export async function voidInvoice(userId, invoiceId, body = {}, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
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
    const zeroedItems = invoiceItems.map(item => ({
        ...item,
        unit_price: 0,
        subtotal: 0,
    }));

    const voidedInvoice = await invoiceRepo.update(invoiceId, {
        client_id: existingInvoice.client_id,
        company_id: existingInvoice.company_id,
        invoice_date: existingInvoice.invoice_date,
        due_date: existingInvoice.due_date,
        total_amount: 0,
        invoice_status: 'voided',
        void_reason: voidReason,
        voided_at: new Date().toISOString(),
        created_by: existingInvoice.created_by,
        updated_by: internalUserId,
        items: zeroedItems,
    });

    return {
        voided_invoice: serializeInvoice({ ...voidedInvoice, items: zeroedItems }, { hasReminders }),
    };
}

function formatInvoiceLabelForSend(invoiceId) {
    return `INV-${String(invoiceId).padStart(4, '0')}`;
}

export async function getInvoiceUploadUrl(userId, invoiceId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const storagePath = `${companyId}/${invoiceId}/${Date.now()}_invoice_${invoiceId}.pdf`;
    const { data, error } = await supabase.storage
        .from('generated-invoices')
        .createSignedUploadUrl(storagePath);

    if (error || !data) {
        console.error('Failed to create signed upload URL:', error);
        throw Object.assign(new Error(error?.message || 'Failed to create upload URL'), { statusCode: 500 });
    }

    return {
        signedUrl: data.signedUrl,
        token: data.token,
        path: data.path || storagePath,
        storagePath,
    };
}

export async function sendInvoice(userId, invoiceId, body = {}, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const internalUserId = await getUserInternalId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    if (existingInvoice.client_id) {
        const client = await clientRepo.findById(existingInvoice.client_id);
        if (client && client.deleted_at) {
            throw Object.assign(new Error('Error: The client is archived'), { statusCode: 400 });
        }
    }

    const { clientEmail, clientName, attachmentPath, filename, attachment } = body;

    if (!clientEmail) {
        throw Object.assign(new Error('Client email is required to send invoice'), { statusCode: 400 });
    }

    if (!attachmentPath && (!attachment || !attachment.content)) {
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
    const invoiceItems = existingInvoice.items || existingInvoice.invoiceitems || [];
    let sentReminder = null;

    try {
        let emailAttachment;

        if (attachmentPath) {
            const { data: fileBlob, error: downloadError } = await supabase.storage
                .from('generated-invoices')
                .download(attachmentPath);

            if (downloadError || !fileBlob) {
                throw Object.assign(
                    new Error(`Failed to retrieve invoice attachment from storage: ${downloadError?.message || 'File not found'}`),
                    { statusCode: 400 }
                );
            }

            const fileBuffer = Buffer.from(await fileBlob.arrayBuffer());
            emailAttachment = {
                filename: filename || `${invoiceLabel}.pdf`,
                content: fileBuffer,
                contentType: 'application/pdf',
            };
        } else {
            emailAttachment = {
                filename: attachment.filename || `${invoiceLabel}.pdf`,
                content: attachment.content,
                encoding: 'base64',
                contentType: attachment.contentType || 'application/pdf',
            };
        }

        await sendEmail({
            to: clientEmail,
            subject: `Invoice ${invoiceLabel} from ${companyName}`,
            html: actualInvoice({ clientName, invoiceLabel, dueDate, companyName }),
            messageId: invoiceMessageId,
            attachments: [emailAttachment],
        });

        // Track the invoice send as a reminder-type row so client replies to the
        // invoice email are captured by the reply poller (Message-ID lookup) and
        // surface in the invoice's notifications.
        sentReminder = await reminderRepo.create({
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
            invoice_status: existingInvoice.invoice_status === 'not sent' ? 'unpaid' : existingInvoice.invoice_status,
            void_reason: existingInvoice.void_reason,
            voided_at: existingInvoice.voided_at,
            created_by: existingInvoice.created_by,
            updated_by: internalUserId,
            items: invoiceItems,
        });

        const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;
        return {
            message: `Invoice sent successfully to ${clientEmail}`,
            invoice_id: invoiceId,
            status: updatedInvoice.invoice_status,
            invoice: serializeInvoice({ ...updatedInvoice, items: invoiceItems }, { hasReminders }),
        };
    } catch (err) {
        const errorMessage = err?.message || 'Failed to send invoice email';
        if (!sentReminder) {
            await reminderRepo.create({
                invoice_id: invoiceId,
                reminder_type: 'invoice',
                status: 'failed',
                recipient_email: clientEmail,
                sent_at: new Date().toISOString(),
            });
        }
        throw Object.assign(new Error(errorMessage), { statusCode: err?.statusCode || 400 });
    } finally {
        if (attachmentPath) {
            try {
                await supabase.storage.from('generated-invoices').remove([attachmentPath]);
            } catch (cleanupErr) {
                console.error('Failed to cleanup generated invoice PDF from storage:', cleanupErr);
            }
        }
    }
}

export async function getInvoiceById(userId, invoiceId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    return serializeInvoice(invoice);
}

export async function writeOffClientInvoices(userId, clientId, voidReason = 'Client archived', orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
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

export async function updatePaymentStatus(userId, invoiceId, paymentStatus, body = {}, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const validStatuses = ['awaiting', 'pending', 'approved', 'rejected'];
    const normalizedPaymentStatus = String(paymentStatus).trim().toLowerCase();
    if (!validStatuses.includes(normalizedPaymentStatus)) {
        throw Object.assign(new Error('Invalid payment status'), { statusCode: 400 });
    }

    const statusChanged = existingInvoice.payment_status !== normalizedPaymentStatus;

    // A rejected payment must always carry an explanation for the client.
    let rejectionMessage = '';
    if (statusChanged && normalizedPaymentStatus === 'rejected') {
        rejectionMessage = String(body.message || body.rejectionMessage || '').trim();
        if (!rejectionMessage) {
            throw Object.assign(new Error('Rejection message is required'), { statusCode: 400 });
        }
    }

    // When approving, fields must be validated and a payment row created. 
    let createdPayment = null;
    if (statusChanged && normalizedPaymentStatus === 'approved') {
        const paymentData =
            body.payment && typeof body.payment === 'object' ? body.payment : body;
        createdPayment = await paymentService.createPayment({
            invoiceId,
            companyId,
            clerkUserId: userId,
            paymentData,
        });
    }

    const extraFields = {};
    if (normalizedPaymentStatus === 'approved') {
        extraFields.invoice_status = 'paid';
    } else if (existingInvoice.payment_status === 'approved' && normalizedPaymentStatus !== 'approved') {
        extraFields.invoice_status = 'unpaid';
    }

    let updated;
    try {
        updated = await invoiceRepo.updatePaymentStatus(invoiceId, normalizedPaymentStatus, extraFields);
    } catch (err) {
        // Roll back the payment row so the invoice and payments stay consistent.
        if (createdPayment?.payment_id) {
            await paymentService.deletePayment(createdPayment.payment_id).catch(() => { });
        }
        throw err;
    }

    const hasReminders = (await reminderRepo.findByInvoiceId(invoiceId)).length > 0;

    // Notify the client by email only when the status actually changed,
    // so repeated clicks on the same status don't spam the client.
    if (statusChanged) {
        if (normalizedPaymentStatus === 'approved') {
            sendPaymentApprovedEmail(existingInvoice, companyId).catch((err) =>
                console.error('Payment approval email failed:', err.message),
            );
        } else if (normalizedPaymentStatus === 'rejected') {
            sendPaymentRejectedEmail(existingInvoice, rejectionMessage, companyId).catch((err) =>
                console.error('Payment rejection email failed:', err.message),
            );
        }
    }

    return serializeInvoice(updated, { hasReminders });
}

async function sendPaymentApprovedEmail(invoice, companyId) {
    const recipientEmail = reminderService.getInvoiceRecipientEmail(invoice);
    if (!recipientEmail) {
        console.warn(`No recipient email for invoice ${invoice.invoice_id}, skipping payment approval email`);
        return;
    }

    const companyName = await getCompanyName(companyId);
    await sendEmail({
        to: recipientEmail,
        subject: `Payment Approved — ${reminderService.formatInvoiceLabel(invoice.invoice_id)}`,
        html: paymentApproved({
            clientName: reminderService.getInvoiceClientName(invoice),
            invoiceLabel: reminderService.formatInvoiceLabel(invoice.invoice_id),
            amountLabel: reminderService.formatCurrency(invoice.total_amount),
            companyName,
        }),
    });
}

async function sendPaymentRejectedEmail(invoice, rejectionMessage, companyId) {
    const recipientEmail = reminderService.getInvoiceRecipientEmail(invoice);
    if (!recipientEmail) {
        console.warn(`No recipient email for invoice ${invoice.invoice_id}, skipping payment rejection email`);
        return;
    }

    const companyName = await getCompanyName(companyId);
    await sendEmail({
        to: recipientEmail,
        subject: `Payment Rejected — ${reminderService.formatInvoiceLabel(invoice.invoice_id)}`,
        html: paymentRejected({
            clientName: reminderService.getInvoiceClientName(invoice),
            invoiceLabel: reminderService.formatInvoiceLabel(invoice.invoice_id),
            amountLabel: reminderService.formatCurrency(invoice.total_amount),
            message: escapeHtml(rejectionMessage),
            companyName,
        }),
    });
}

async function getCompanyName(companyId) {
    const { data } = await supabase
        .from('company')
        .select('legal_name')
        .eq('company_id', companyId)
        .single();
    return data?.legal_name || 'Asceoft Invoicing';
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function getUserCompanyId(userId, orgId) {
    return await getActiveCompanyId(orgId, userId);
}

async function getUserInternalId(userId) {
    let { data: userData, error: userError } = await supabase
        .from('users')
        .select('user_id')
        .eq('clerk_user_id', userId)
        .maybeSingle();

    if (!userData) {
        const { data: newUser, error: insertError } = await supabase
            .from('users')
            .insert({ clerk_user_id: userId })
            .select('user_id')
            .maybeSingle();

        if (newUser?.user_id) {
            return newUser.user_id;
        }

        if (userError || insertError) {
            console.error('getUserInternalId lookup/insert error:', userError || insertError);
        }
        throw Object.assign(new Error('User not found in database'), { statusCode: 404 });
    }

    return userData.user_id;
}

