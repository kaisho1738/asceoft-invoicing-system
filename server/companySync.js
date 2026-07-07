const { createClient } = require('@supabase/supabase-js');

function buildCompanySyncPayload(clerkOrganization, fallback = {}) {
  const publicMetadata = clerkOrganization?.publicMetadata || {};
  const tin = (publicMetadata.tin || fallback.tin || '').toString().trim();

  return {
    clerk_org_id: clerkOrganization?.id || fallback.clerkOrgId || fallback.clerk_org_id || '',
    company_name: clerkOrganization?.name || fallback.companyName || fallback.company_name || '',
    slug: clerkOrganization?.slug || fallback.slug || '',
    created_by: clerkOrganization?.createdBy || fallback.createdBy || '',
    tin,
    created_at: clerkOrganization?.createdAt || fallback.createdAt || null,
  };
}

async function upsertCompanyToSupabase(supabaseClient, clerkOrganization, fallback = {}) {
  if (!supabaseClient || typeof supabaseClient.from !== 'function') {
    return null;
  }

  const payload = buildCompanySyncPayload(clerkOrganization, fallback);
  const tableName = process.env.SUPABASE_COMPANIES_TABLE || 'companies';

  const { data, error } = await supabaseClient
    .from(tableName)
    .upsert({
      clerk_org_id: payload.clerk_org_id,
      company_name: payload.company_name,
      slug: payload.slug,
      created_by: payload.created_by,
      tin: payload.tin,
      created_at: payload.created_at,
    }, {
      onConflict: 'clerk_org_id',
      ignoreDuplicates: false,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

function createSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  try {
    return createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch (error) {
    console.error('Failed to initialize Supabase client:', error);
    return null;
  }
}

module.exports = {
  buildCompanySyncPayload,
  upsertCompanyToSupabase,
  createSupabaseClient,
};
