import supabase from '../supabase.js';
import * as clientRepo from '../repositories/clientRepository.js';

/*
Service functions for client ops. 
Handles verfications/requirements before calling repository functions.
Shapes data returned from repositories to match format expected by frontend.
*/

const DOCUMENT_STATUSES = new Set(['pending', 'approved', 'rejected']);

function getVerificationStatus(client) {
    const documentCount = client.clientdocument?.length || 0;
    if (documentCount === 0) return 'not_verified';
    if (client.document_status === 'approved') return 'verified';
    if (client.document_status === 'rejected') return 'rejected';
    return 'pending';
}

function mapClient(client) {
    const primaryContact = client.contactpersons?.find(cp => cp.is_primary) || client.contactpersons?.[0];
    const documentCount = client.clientdocument?.length || 0;
    return {
        customer_id: client.client_id,
        client_type: client.client_type || '',
        display_name: client.display_name || '',
        document_status: client.document_status || 'pending',
        document_count: documentCount,
        verification_status: getVerificationStatus(client),
        first_name: primaryContact?.first_name || '',
        last_name: primaryContact?.last_name || '',
        company_name: client.client_type === 'corporate' ? client.display_name || '' : '',
        email: client.billinginformation?.[0]?.email || primaryContact?.email || '',
        phone: primaryContact?.phone_number || '',
        address: client.billinginformation?.[0]?.billing_address || '',
        tin: client.billinginformation?.[0]?.tin || '',
        contact_persons: (client.contactpersons || []).map(cp => ({
            id: cp.contact_person_id,
            first_name: cp.first_name || '',
            last_name: cp.last_name || '',
            phone_number: cp.phone_number || '',
            email: cp.email || '',
            is_primary: cp.is_primary || false,
        })),
    };
}

export async function getClients(userId) {
    const companyId = await getUserCompanyId(userId);
    const clients = await clientRepo.findAllByCompanyId(companyId);
    return clients.map(mapClient);
}

export async function getClientById(userId, clientId) {
    const companyId = await getUserCompanyId(userId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        return null;
    }

    return mapClient(client);
}

export async function createClient(userId, body) {
    const companyId = await getUserCompanyId(userId);
    const { contact_persons, billing_info, ...clientData } = body;

    const client = await clientRepo.createFull({
        company_id: companyId,
        ...clientData,
        contact_persons,
        billing_info,
    });

    return mapClient(client);
}

export async function updateClient(userId, clientId, body) {
    const client = await getClientById(userId, clientId);

    if (!client) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 })
    }

    const { contact_persons, billing_info, ...clientData } = body;

    const updatedClient = await
        clientRepo.update(clientId, {
            ...clientData, contact_persons, billing_info,
        });

    return mapClient(updatedClient);
}

export async function updateClientDocumentStatus(userId, clientId, documentStatus) {
    if (!DOCUMENT_STATUSES.has(documentStatus)) {
        throw Object.assign(new Error('Invalid document status'), { statusCode: 400 });
    }

    const companyId = await getUserCompanyId(userId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    const updatedClient = await clientRepo.updateDocumentStatus(clientId, documentStatus);
    return mapClient(updatedClient);
}

export async function deleteClient(userId, clientId) {
    const client = await getClientById(userId, clientId);

    if (!client) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    await clientRepo.remove(clientId);

    return { client_id: clientId };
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
