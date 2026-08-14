import supabase from '../supabase.js';
import * as clientRepo from '../repositories/clientRepository.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

/*
Service functions for client ops. 
Handles verfications/requirements before calling repository functions.
Shapes data returned from repositories to match format expected by frontend.
*/

const DOCUMENT_STATUSES = new Set(['pending', 'approved', 'rejected']);

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

export function validateClientPayload(clientData, existingClients, clientId) {
    const clientType = normalizeText(clientData.client_type);
    const displayName = String(clientData.display_name || '').trim();
    const contactPersons = Array.isArray(clientData.contact_persons) ? clientData.contact_persons : [];

    const emails = new Set();
    for (const contactPerson of contactPersons) {
        const email = normalizeText(contactPerson?.email);
        if (!email) continue;
        if (emails.has(email)) {
            throw Object.assign(new Error('Each contact person must have a unique email address'), { statusCode: 400 });
        }
        emails.add(email);
    }

    if (clientType === 'corporate') {
        if (!displayName) {
            throw Object.assign(new Error('Company name is required'), { statusCode: 400 });
        }

        const duplicateCompany = existingClients.some((client) =>
            client.client_id !== clientId &&
            normalizeText(client.client_type) === 'corporate' &&
            normalizeText(client.display_name) === normalizeText(displayName)
        );

        if (duplicateCompany) {
            throw Object.assign(new Error('A company with this name already exists'), { statusCode: 400 });
        }
    }

    return { clientType, displayName };
}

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
        created_at: client.created_at || null,
        deleted_at: client.deleted_at || null,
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

export async function getClients(userId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const clients = await clientRepo.findAllByCompanyId(companyId);
    return clients.map(mapClient);
}

export async function getClientById(userId, clientId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        return null;
    }

    return mapClient(client);
}

export async function createClient(userId, body, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const { contact_persons, billing_info, ...clientData } = body;
    const existingClients = await clientRepo.findAllByCompanyId(companyId);
    const { clientType, displayName } = validateClientPayload({ ...clientData, contact_persons }, existingClients);

    const processedContacts = Array.isArray(contact_persons)
        ? contact_persons.map((cp, idx) => ({
            ...cp,
            is_primary: clientType === 'individual' ? idx === 0 || cp.is_primary : cp.is_primary,
          }))
        : contact_persons;

    const client = await clientRepo.createFull({
        company_id: companyId,
        ...clientData,
        client_type: clientType,
        display_name: displayName,
        contact_persons: processedContacts,
        billing_info,
    });

    return mapClient(client);
}

export async function updateClient(userId, clientId, body, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    const { contact_persons, billing_info, ...clientData } = body;
    const existingClients = await clientRepo.findAllByCompanyId(companyId);
    const { clientType, displayName } = validateClientPayload({ ...clientData, contact_persons }, existingClients, clientId);

    const processedContacts = Array.isArray(contact_persons)
        ? contact_persons.map((cp, idx) => ({
            ...cp,
            is_primary: clientType === 'individual' ? idx === 0 || cp.is_primary : cp.is_primary,
          }))
        : contact_persons;

    const updatedClient = await clientRepo.update(clientId, {
        ...clientData,
        client_type: clientType,
        display_name: displayName,
        contact_persons: processedContacts,
        billing_info,
    });

    return mapClient(updatedClient);
}

export async function updateClientDocumentStatus(userId, clientId, documentStatus, orgId) {
    if (!DOCUMENT_STATUSES.has(documentStatus)) {
        throw Object.assign(new Error('Invalid document status'), { statusCode: 400 });
    }

    const companyId = await getUserCompanyId(userId, orgId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    const updatedClient = await clientRepo.updateDocumentStatus(clientId, documentStatus);
    return mapClient(updatedClient);
}

export async function deleteClient(userId, clientId, orgId) {
    const client = await getClientById(userId, clientId, orgId);

    if (!client) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    await clientRepo.remove(clientId);

    return { client_id: clientId };
}

export async function unarchiveClient(userId, clientId, orgId) {
    const companyId = await getUserCompanyId(userId, orgId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        throw Object.assign(new Error('Client not found'), { statusCode: 404 });
    }

    await clientRepo.restore(clientId);
    const updatedClient = await clientRepo.findById(clientId);
    return mapClient(updatedClient);
}

async function getUserCompanyId(userId, orgId) {
    return await getActiveCompanyId(orgId, userId);
}
