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

    return {
        invoice_id: invoice.invoice_id,
        client_id: invoice.client_id,
        invoice_date: invoice.invoice_date,
        due_date: invoice.due_date,
        total_amount: invoice.total_amount,
        status: invoice.status,
        items: invoice.invoiceitems || [],
        client_name: client.client_type === 'corporate' ? client.display_name || '' : `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
        client_email: billing.email || contact.email || '',
    };
}

export async function getInvoices(userId) {
    const companyId = await getUserCompanyId(userId);
    const invoices = await invoiceRepo.findAllByCompanyId(companyId);
    return invoices.map(serializeInvoice).sort((a, b) => b.invoice_id - a.invoice_id);
}

export async function getClientInvoices(userId, clientId) {
    const companyId = await getUserCompanyId(userId);

    // Verify client belongs to this company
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
    //to be implemented
}

export async function updateInvoice(userId, invoiceId, body) {
    //to be implemented
}

async function getInvoiceById(userId, invoiceId) {
    const companyId = await getUserCompanyId(userId);
    const invoice = await invoiceRepo.findById(invoiceId);

    if (!invoice || invoice.company_id !== companyId) {
        return null;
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
