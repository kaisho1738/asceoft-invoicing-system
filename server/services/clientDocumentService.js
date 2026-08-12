import supabase from '../supabase.js';
import * as docRepo from '../repositories/clientDocuments.js';
import * as clientRepo from '../repositories/clientRepository.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

/*
  Business logic for client document operations.
  Verifies ownership before any DB/storage operation.
*/

function mapDocument(doc) {
  return {
    document_id: doc.document_id,
    client_id: doc.client_id,
    document_type: doc.document_type || '',
    file_url: doc.file_url,
    created_at: doc.created_at,
    created_by_name: doc.users
      ? `${doc.users.first_name || ''} ${doc.users.last_name || ''}`.trim()
      : '',
  };
}

async function getDbUser(clerkUserId) {
  const { data, error } = await supabase
    .from('users')
    .select('user_id')
    .eq('clerk_user_id', clerkUserId)
    .single();

  if (error || !data) {
    throw Object.assign(new Error('User not found'), { statusCode: 404 });
  }
  return data;
}

async function verifyClientOwnership(clientId, companyId) {
  const client = await clientRepo.findById(clientId);
  if (!client || client.company_id !== companyId) {
    throw Object.assign(new Error('Client not found'), { statusCode: 404 });
  }
  return client;
}

export async function getClientDocuments(clerkUserId, clientId, orgId) {
  const company_id = await getActiveCompanyId(orgId, clerkUserId);
  await verifyClientOwnership(clientId, company_id);

  const docs = await docRepo.findAllByClientId(clientId);
  return docs.map(mapDocument);
}

export async function uploadDocument(clerkUserId, clientId, file, document_type, orgId) {
  const { user_id } = await getDbUser(clerkUserId);
  const company_id = await getActiveCompanyId(orgId, clerkUserId);
  await verifyClientOwnership(clientId, company_id);

  const ext = file.originalname.split('.').pop();
  const storagePath = `${company_id}/${clientId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('client-documents')
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data: signedData, error: signedError } = await supabase.storage
    .from('client-documents')
    .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);

  if (signedError) throw signedError;

  const doc = await docRepo.create({
    client_id: clientId,
    document_type: document_type || 'Not specified',
    file_url: signedData.signedUrl,
    created_by: user_id,
  });

  return mapDocument(doc);
}

export async function deleteDocument(clerkUserId, clientId, documentId, orgId) {
  const company_id = await getActiveCompanyId(orgId, clerkUserId);
  await verifyClientOwnership(clientId, company_id);

  const doc = await docRepo.findById(documentId);
  if (!doc || doc.client_id !== clientId) {
    throw Object.assign(new Error('Document not found'), { statusCode: 404 });
  }

  const urlObj = new URL(doc.file_url);
  const pathMatch = urlObj.pathname.match(/\/object\/sign\/client-documents\/(.+)/);
  if (pathMatch) {
    await supabase.storage.from('client-documents').remove([pathMatch[1]]);
  }

  await docRepo.remove(documentId);
  return { document_id: documentId };
}
