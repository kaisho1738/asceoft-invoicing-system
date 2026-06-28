import supabase from '../supabase.js';
import * as clientRepo from '../repositories/clientRepository.js';

/*
Service functions for client ops. 
Handles verfications/requirements before calling repository functions.
Shapes data returned from repositories to match format expected by frontend.
*/

export async function getClients(userId) {
    const companyId = await getUserCompanyId(userId);
    const clients = await clientRepo.findAllByCompanyId(companyId);

    return clients.map(client => ({
        customer_id: client.client_id,
        first_name: client.contactpersons?.[0]?.first_name || '',
        last_name: client.contactpersons?.[0]?.last_name || '',
        company_name: client.client_type === 'corporate' ? client.display_name || '' : '',
        email: client.billinginformation?.[0]?.email || client.contactpersons?.[0]?.email || '',
        phone: client.contactpersons?.[0]?.phone_number || '',
        address: client.billinginformation?.[0]?.billing_address || '',
        tin: client.billinginformation?.[0]?.tin || '',
    }));
}

export async function getClientById(userId, clientId) {
    const companyId = await getUserCompanyId(userId);
    const client = await clientRepo.findById(clientId);

    if (!client || client.company_id !== companyId) {
        return null;
    }

    return {
        customer_id: client.client_id,
        first_name: client.contactpersons?.[0]?.first_name || '',
        last_name: client.contactpersons?.[0]?.last_name || '',
        company_name: client.client_type === 'corporate' ? client.display_name || '' : '',
        email: client.billinginformation?.[0]?.email || client.contactpersons?.[0]?.email || '',
        phone: client.contactpersons?.[0]?.phone_number || '',
        address: client.billinginformation?.[0]?.billing_address || '',
        tin: client.billinginformation?.[0]?.tin || '',
    };
}

export async function createClient(userId, body) {
    //to be implemented
}

export async function updateClient(userId, clientId, body) {
    //to be implemented
}

export async function deleteClient(userId, clientId) {
    //to be implemented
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
