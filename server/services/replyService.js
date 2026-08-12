import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';
import * as reminderRepo from '../repositories/reminderRepository.js';
import * as replyRepo from '../repositories/replyRepository.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

async function getUserCompanyId(userId, orgId) {
    return await getActiveCompanyId(orgId, userId);
}

export function serializeReply(reply) {
    return {
        reply_id: reply.reply_id,
        reminder_id: reply.reminder_id,
        invoice_id: reply.invoice_id || reply.reminders?.invoice_id || null,
        reply_type: reply.reminders?.reminder_type || null,
        from_email: reply.from_email,
        from_name: reply.from_name,
        subject: reply.subject,
        snippet: reply.snippet,
        is_read: reply.is_read,
        created_at: reply.created_at,
        attachments: (reply.reply_attachments || []).map((a) => ({
            attachment_id: a.attachment_id,
            file_name: a.file_name,
            mime_type: a.mime_type,
            file_url: a.file_url,
            size: a.size,
        })),
    };
}

export async function getInvoiceReplies(userId, invoiceId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const reminders = await reminderRepo.findByInvoiceId(invoiceId);
    const replies = await replyRepo.findByReminderIds(reminders.map((r) => r.reminder_id));

    if (replies.length > 0 && (!invoice.payment_status || invoice.payment_status === 'awaiting')) {
        try {
            await invoiceRepo.updatePaymentStatus(invoiceId, 'pending');
        } catch (err) {
            console.error(`[replyService] Failed to auto-sync payment_status for invoice ${invoiceId}:`, err.message || err);
        }
    }

    return replies.map((reply) =>
        serializeReply({ ...reply, invoice_id: invoice.invoice_id }),
    );
}

export async function acknowledgeReply(userId, replyId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const reply = await replyRepo.findById(replyId);

    if (!reply) {
        throw Object.assign(new Error('Reply not found'), { statusCode: 404 });
    }

    const invoice = await invoiceRepo.findById(reply.reminders?.invoice_id);
    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Reply not found'), { statusCode: 404 });
    }

    const updated = await replyRepo.markRead(replyId, companyId);
    return serializeReply({ ...updated, invoice_id: invoice.invoice_id });
}
