import supabase from '../supabase.js';


/*
Main Supabase query functions for the invoice side.
Called by invoiceService functions to perform DB ops.
Returns non-formatted data, to be formatted in invoiceService functions.
*/
export async function findAllByCompanyId(companyId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(`
      *,
      client (
        client_id,
        display_name,
        contactpersons (first_name, last_name, email),
        billinginformation (tin, billing_address, email)
      )
    `)
        .eq('company_id', companyId);

    if (error) throw error;
    return data || [];
}

export async function findById(invoiceId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(`
      *,
      client (
        client_id,
        display_name,
        contactpersons (first_name, last_name, email),
        billinginformation (tin, billing_address, email)
      )
    `)
        .eq('invoice_id', invoiceId)
        .single();

    if (error) throw error;
    return data;
}

export async function findByClientId(clientId) {
    const { data, error } = await supabase
        .from('invoices')
        .select(`
      *,
      client (
        client_id,
        display_name,
        contactpersons (first_name, last_name, email),
        billinginformation (tin, billing_address, email)
      )
    `)
        .eq('client_id', clientId);

    if (error) throw error;
    return data || [];
}

export async function create(invoiceData) {
    //to be implemented
}

export async function update(invoiceId, updates) {
    //to be implemented
}
