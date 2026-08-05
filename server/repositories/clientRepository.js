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
      document_status,
      created_at,
      deleted_at,
      clientdocument (
        document_id
      ),
      contactpersons (
        contact_person_id,
        first_name,
        last_name,
        email,
        phone_number,
        is_primary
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
      document_status,
      created_at,
      deleted_at,
      company_id,
      clientdocument (
        document_id
      ),
      contactpersons (
        contact_person_id,
        first_name,
        last_name,
        email,
        phone_number,
        is_primary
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
  const { data, error } = await supabase
    .from('client')
    .insert(clientData)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function createFull({ company_id, client_type, display_name, contact_persons, billing_info }) {
  // Step 1: Create the client record
  const { data: client, error: clientError } = await supabase
    .from('client')
    .insert({
      company_id,
      client_type,
      display_name: display_name || null,
    })
    .select()
    .single();

  if (clientError) throw clientError;
  const clientId = client.client_id;

  // Step 2: Insert contact persons
  if (contact_persons?.length) {
    const contactsToInsert = contact_persons.map(cp => ({
      client_id: clientId,
      first_name: cp.first_name,
      last_name: cp.last_name,
      phone_number: cp.phone_number || null,
      email: cp.email || null,
      is_primary: cp.is_primary || false,
    }));

    const { error: contactError } = await supabase
      .from('contactpersons')
      .insert(contactsToInsert)
      .select();

    if (contactError) throw contactError;
  }

  // Step 3: Insert billing information
  if (billing_info) {
    const { error: billingError } = await supabase
      .from('billinginformation')
      .insert({
        client_id: clientId,
        tin: billing_info.tin || null,
        billing_address: billing_info.billing_address || null,
        email: billing_info.email || null,
      });

    if (billingError) throw billingError;
  }

  // Return the full client object
  return findById(clientId);
}

export async function update(clientId, {
  client_type, display_name, contact_persons, billing_info }) {

  //handling updates on basic information
  const { error: clientError } = await supabase
    .from('client')
    .update({
      client_type, display_name: display_name || null,
    })
    .eq('client_id', clientId);

  if (clientError) throw clientError;

  //handling updates on contact person(s)
  if (contact_persons !== undefined) {
    const { error: deletedContactsError } = await supabase
      .from('contactpersons').delete().eq('client_id', clientId);

    if (deletedContactsError) throw deletedContactsError;

    if (contact_persons.length > 0) {
      const contactsToInsert = contact_persons.map(cp => ({
        client_id: clientId,
        first_name: cp.first_name,
        last_name: cp.last_name,
        phone_number: cp.phone_number || null,
        email: cp.email || null,
        is_primary: cp.is_primary || false
      }));
      const { error: insertContactError } = await supabase
        .from('contactpersons').insert(contactsToInsert);

      if (insertContactError) throw insertContactError;
    }
  }

  //hadling updates on billing information
  if (billing_info !== undefined) {
    const { error: deleteBillingError } = await supabase
      .from('billinginformation').delete().eq('client_id', clientId);

    if (deleteBillingError) throw deleteBillingError;
    const { error: billingError } = await supabase
      .from('billinginformation')
      .insert({
        client_id: clientId,
        tin: billing_info.tin || null,
        billing_address: billing_info.billing_address || null,
        email: billing_info.email || null,
      });
    if (billingError) throw billingError;
  }

  return findById(clientId);
}

export async function updateDocumentStatus(clientId, documentStatus) {
  const { error } = await supabase
    .from('client')
    .update({ document_status: documentStatus })
    .eq('client_id', clientId);

  if (error) throw error;
  return findById(clientId);
}

export async function remove(clientId) {
  const { data, error } = await supabase
    .from('client')
    .update({ deleted_at: new Date().toISOString() })
    .eq('client_id', clientId)
    .select()
    .single();

  if (error) throw error;
  return { client_id: clientId, deleted_at: data?.deleted_at };
}

export async function restore(clientId) {
  const { data, error } = await supabase
    .from('client')
    .update({ deleted_at: null })
    .eq('client_id', clientId)
    .select()
    .single();

  if (error) throw error;
  return { client_id: clientId, deleted_at: null };
}
