import supabase from '../supabase.js';
import * as invoiceRepo from '../repositories/invoiceRepository.js';

/*
Service functions for invoice ops.
Handles verfications/requirements before calling repository functions.
Shapes data returned from repositories to match format expected by frontend.
*/

function serializeInvoice(invoice) {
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
        status: invoice.status,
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

function normalizeStatus(status, dueDate) {
    if (!status) return 'partial';
    const statusMap = {
        'pending': 'partial',
        'partial': 'partial',
        'paid': 'paid',
        'overdue': 'overdue',
        'cancelled': 'cancelled',
    };
    const normalized = String(status).trim().toLowerCase();
    if (dueDate && isDateBefore(dueDate, todayISO())) {
        return 'overdue';
    }
    return statusMap[normalized] || 'partial';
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
        status: normalizeStatus(body.status, body.due_date),
        created_by: internalUserId,
        updated_by: internalUserId,
        items: normalizedItems,
    };
}

export async function getInvoices(userId) {
    const companyId = await getUserCompanyId(userId);
    const invoices = await invoiceRepo.findAllByCompanyId(companyId);
    return invoices.map(serializeInvoice).sort((a, b) => b.invoice_id - a.invoice_id);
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
    return invoices.map(serializeInvoice).sort((a, b) => b.invoice_id - a.invoice_id);
}

export async function createInvoice(userId, body) {
    const companyId = await getUserCompanyId(userId);
    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });
    const invoice = await invoiceRepo.create(invoicePayload);
    return serializeInvoice({ ...invoice, items: invoicePayload.items });
}

export async function updateInvoice(userId, invoiceId, body) {
    const companyId = await getUserCompanyId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    const internalUserId = await getUserInternalId(userId);
    const invoicePayload = normalizeInvoicePayload(body, { companyId, userId, internalUserId });
    const invoice = await invoiceRepo.update(invoiceId, invoicePayload);
    return serializeInvoice({ ...invoice, items: invoicePayload.items });
}

export async function deleteInvoice(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const existingInvoice = await invoiceRepo.findById(invoiceId);

    if (!existingInvoice || existingInvoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    await invoiceRepo.remove(invoiceId);
    return { invoice_id: invoiceId };
}

export async function getInvoiceById(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }

    return serializeInvoice(invoice);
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
