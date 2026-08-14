import supabase from '../supabase.js';

/*
Main Supabase query functions for the invoice side.
Called by invoiceService functions to perform DB ops.
Returns non-formatted data, to be formatted in invoiceService functions.
*/
const INVOICE_SELECT = `
  *,
  company (
    legal_name,
    tin,
    company_logo
  ),
  client (
    client_id,
    client_type,
    display_name,
    contactpersons (first_name, last_name, email),
    billinginformation (tin, billing_address, email)
  ),
  invoiceitems (
    invoice_item_id,
    invoice_id,
    description,
    item_type,
    quantity,
    unit_price,
    subtotal
  ),
  users!created_by (
    first_name,
    last_name
  )
`;

export async function findAllByCompanyId(companyId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(INVOICE_SELECT)
        .eq('company_id', companyId);

    if (error) throw error;
    return data || [];
}

export async function markPastDueUnpaidAsOverdueByCompanyId(companyId, today) {
    const { error } = await supabase
        .from('invoices')
        .update({ invoice_status: 'overdue' })
        .eq('company_id', companyId)
        .eq('invoice_status', 'unpaid')
        .lt('due_date', today);

    if (error) throw error;
}

export async function findById(invoiceId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(INVOICE_SELECT)
        .eq('invoice_id', invoiceId)
        .single();

    if (error) throw error;
    return data;
}

export async function findByClientId(clientId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(INVOICE_SELECT)
        .eq('client_id', clientId);

    if (error) throw error;
    return data || [];
}

export async function markPastDueUnpaidAsOverdueByClientId(clientId, today) {
    const { error } = await supabase
        .from('invoices')
        .update({ invoice_status: 'overdue' })
        .eq('client_id', clientId)
        .eq('invoice_status', 'unpaid')
        .lt('due_date', today);

    if (error) throw error;
}

export async function create(invoiceData) {
    const { items = [], invoice_id, ...invoiceFields } = invoiceData;
    const { data, error } = await supabase
        .from('invoices')
        .insert(invoiceFields)
        .select()
        .single();

    if (error) throw error;

    if (items.length) {
        const itemRows = items.map(item => ({
            invoice_id: data.invoice_id,
            description: item.description,
            item_type: item.item_type || 'product',
            quantity: item.quantity,
            unit_price: item.unit_price,
            subtotal: item.subtotal,
        }));
        const { error: itemError } = await supabase
            .from('invoiceitems')
            .insert(itemRows);
        if (itemError) throw itemError;
    }

    // Re-fetch with related data after inserting items
    return findById(data.invoice_id);
}

export async function update(invoiceId, updates) {
    const { items = [], invoice_id, ...invoiceFields } = updates;
    const { data, error } = await supabase
        .from('invoices')
        .update(invoiceFields)
        .eq('invoice_id', invoiceId)
        .select()
        .single();

    if (error) throw error;

    const { error: deleteError } = await supabase
        .from('invoiceitems')
        .delete()
        .eq('invoice_id', invoiceId);

    if (deleteError) throw deleteError;

    if (items.length) {
        const itemRows = items.map(item => ({
            invoice_id: invoiceId,
            description: item.description,
            item_type: item.item_type || 'product',
            quantity: item.quantity,
            unit_price: item.unit_price,
            subtotal: item.subtotal,
        }));
        const { error: itemError } = await supabase
            .from('invoiceitems')
            .insert(itemRows);
        if (itemError) throw itemError;
    }

    // Re-fetch with related data after updating items
    return findById(invoiceId);
}

export async function remove(invoiceId) {
    const { error } = await supabase
        .from('invoices')
        .delete()
        .eq('invoice_id', invoiceId);

    if (error) throw error;
}

export async function writeOffInvoicesByClientId(clientId, voidReason = 'Client archived') {
    const { data, error } = await supabase
        .from('invoices')
        .update({
            invoice_status: 'written off',
            void_reason: voidReason,
            voided_at: new Date().toISOString()
        })
        .eq('client_id', clientId)
        .neq('invoice_status', 'paid')
        .select();

    if (error) throw error;
    return data || [];
}

export async function updatePaymentStatus(invoiceId, paymentStatus, extraFields = {}) {
    const { error } = await supabase
        .from('invoices')
        .update({ payment_status: paymentStatus, ...extraFields })
        .eq('invoice_id', invoiceId)
        .select()
        .single();

    if (error) throw error;

    // Re-fetch with related data (client billing/contact) so callers can
    // build emails and serialize the full invoice shape.
    return findById(invoiceId);
}

