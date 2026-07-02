import supabase from '../supabase.js';

/*
Main Supabase query functions for the invoice side.
Called by invoiceService functions to perform DB ops.
Returns non-formatted data, to be formatted in invoiceService functions.
*/
const INVOICE_SELECT = `
  *,
  client (
    client_id,
    display_name,
    contactpersons (first_name, last_name, email),
    billinginformation (tin, billing_address, email)
  ),
  invoiceitems (
    invoice_item_id,
    invoice_id,
    product_id,
    quantity,
    unit_price,
    subtotal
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

export async function create(invoiceData) {
    const { items = [], invoice_id, ...invoiceFields } = invoiceData;
    const { data, error } = await supabase
        .from('invoices')
        .insert(invoiceFields)
        .select(INVOICE_SELECT)
        .single();

    if (error) throw error;

    if (items.length) {
        console.warn('Skipping invoice item insert on create because invoiceitems requires product_id in the current schema.');
    }

    return data;
}

export async function update(invoiceId, updates) {
    const { items = [], invoice_id, ...invoiceFields } = updates;
    const { data, error } = await supabase
        .from('invoices')
        .update(invoiceFields)
        .eq('invoice_id', invoiceId)
        .select(INVOICE_SELECT)
        .single();

    if (error) throw error;

    const { error: deleteError } = await supabase
        .from('invoiceitems')
        .delete()
        .eq('invoice_id', invoiceId);

    if (deleteError) throw deleteError;

    if (items.length) {
        console.warn('Skipping invoice item insert on update because invoiceitems requires product_id in the current schema.');
    }

    return data;
}

export async function remove(invoiceId) {
    const { error } = await supabase
        .from('invoices')
        .delete()
        .eq('invoice_id', invoiceId);

    if (error) throw error;
}
