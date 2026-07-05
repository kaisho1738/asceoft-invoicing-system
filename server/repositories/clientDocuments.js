import supabase from '../supabase.js';

/*
  Raw Supabase queries for the clientdocument table.
  Called by clientDocumentService. Returns unformatted data.
*/

export async function findAllByClientId(clientId) {
  const { data, error } = await supabase
    .from('clientdocument')
    .select(`
      document_id,
      client_id,
      document_type,
      file_url,
      created_at,
      created_by,
      users (
        first_name,
        last_name
      )
    `)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function create({ client_id, document_type, file_url, created_by }) {
  const { data, error } = await supabase
    .from('clientdocument')
    .insert({ client_id, document_type, file_url, created_by })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function findById(documentId) {
  const { data, error } = await supabase
    .from('clientdocument')
    .select('document_id, client_id, file_url')
    .eq('document_id', documentId)
    .single();

  if (error) throw error;
  return data;
}

export async function remove(documentId) {
  const { error } = await supabase
    .from('clientdocument')
    .delete()
    .eq('document_id', documentId);

  if (error) throw error;
  return { document_id: documentId };
}
