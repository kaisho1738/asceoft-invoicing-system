import supabase from '../supabase.js';


/*
Main Supabase query functions for the client side.
Called by clientService functions to perform DB ops.
Returns non-formatted data, to be formatted in clientService functions.
*/


export async function findAllByCompanyId(companyId) {
  const { data, error } = await supabase
    .from('client')
    .select(`
      client_id,
      client_type,
      display_name,
      contactpersons!inner (
        first_name,
        last_name,
        email,
        phone_number
      ),
      billinginformation (
        tin,
        billing_address,
        email
      )
    `)
    .eq('company_id', companyId);

  if (error) throw error;
  return data || [];
}

export async function findById(clientId) {
  const { data, error } = await supabase
    .from('client')
    .select(`
      client_id,
      client_type,
      display_name,
      contactpersons (
        first_name,
        last_name,
        email,
        phone_number
      ),
      billinginformation (
        tin,
        billing_address,
        email
      )
    `)
    .eq('client_id', clientId)
    .single();

  if (error) throw error;
  return data;
}

export async function create(clientData) {
  //to be implemented
}

export async function update(clientId, updates) {
  //to be implemented
}

export async function remove(clientId) {
  //to be implemented
}
