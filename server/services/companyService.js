import supabase from '../supabase.js';
import { getActiveCompanyId } from '../utils/companyHelper.js';

export async function getCompanyBranding(clerkUserId, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const { data, error } = await supabase
        .from('company')
        .select('company_logo, default_template')
        .eq('company_id', company_id)
        .single();

    if (error) {
        // Fallback if column default_template is missing in existing table schema
        if (error.code === 'PGRST116' || error.message?.includes('default_template')) {
            const { data: fallbackData } = await supabase
                .from('company')
                .select('company_logo')
                .eq('company_id', company_id)
                .single();
            return {
                company_logo: fallbackData?.company_logo || null,
                default_template: null,
            };
        }
        throw error;
    }

    return {
        company_logo: data?.company_logo || null,
        default_template: data?.default_template || null,
    };
}

export async function uploadCompanyLogo(clerkUserId, file, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const ext = file.originalname.split('.').pop();
    const storagePath = `${company_id}/logo_${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
        .from('company-logos')
        .upload(storagePath, file.buffer, {
            contentType: file.mimetype,
            upsert: true,
        });

    if (uploadError) throw uploadError;

    const { data: signedData, error: signedError } = await supabase.storage
        .from('company-logos')
        .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);

    if (signedError) throw signedError;

    const logoUrl = signedData.signedUrl;

    const { error: updateError } = await supabase
        .from('company')
        .update({ company_logo: logoUrl })
        .eq('company_id', company_id);

    if (updateError) throw updateError;

    return logoUrl;
}

export async function removeCompanyLogo(clerkUserId, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const { error: updateError } = await supabase
        .from('company')
        .update({ company_logo: null })
        .eq('company_id', company_id);

    if (updateError) throw updateError;

    return true;
}

export async function updateDefaultTemplate(clerkUserId, template, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    let templateValue = template;
    if (templateValue !== null && templateValue !== undefined && templateValue !== '') {
        templateValue = String(templateValue).toLowerCase();
        if (!['minimal', 'classic', 'formal'].includes(templateValue)) {
            throw Object.assign(new Error('Invalid template type'), { statusCode: 400 });
        }
    } else {
        templateValue = null;
    }

    const { error: updateError } = await supabase
        .from('company')
        .update({ default_template: templateValue })
        .eq('company_id', company_id);

    if (updateError) {
        if (updateError.code === '42703') { // 42703 is undefined_column in Postgres
            console.warn("default_template column does not exist in DB table 'company' yet.");
        } else {
            throw updateError;
        }
    }

    return templateValue;
}

export async function getCompanyProfile(clerkUserId, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const { data, error } = await supabase
        .from('company')
        .select('company_id, legal_name, tin, company_logo, default_template, is_profile_complete')
        .eq('company_id', company_id)
        .single();

    if (error) {
        // Fallback handling if is_profile_complete column does not exist yet
        if (error.code === 'PGRST116' || error.message?.includes('is_profile_complete')) {
            const { data: fallbackData } = await supabase
                .from('company')
                .select('company_id, legal_name, tin, company_logo, default_template')
                .eq('company_id', company_id)
                .single();

            const isComplete = Boolean(
                fallbackData?.legal_name &&
                fallbackData?.tin &&
                fallbackData?.tin !== '000-000-000-000'
            );

            return {
                company_id: fallbackData?.company_id,
                legal_name: fallbackData?.legal_name || '',
                tin: fallbackData?.tin || '',
                company_logo: fallbackData?.company_logo || null,
                default_template: fallbackData?.default_template || null,
                is_profile_complete: isComplete,
            };
        }
        throw error;
    }

    // A profile is complete if is_profile_complete flag is set or tin is updated from default placeholder
    const isComplete = Boolean(
        data.is_profile_complete ||
        (data.legal_name && data.tin && data.tin !== '000-000-000-000')
    );

    return {
        company_id: data.company_id,
        legal_name: data.legal_name || '',
        tin: data.tin || '',
        company_logo: data.company_logo || null,
        default_template: data.default_template || null,
        is_profile_complete: isComplete,
    };
}

export async function updateCompanyProfile(clerkUserId, profileData, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const { legal_name, tin } = profileData;

    if (!legal_name || !tin) {
        throw Object.assign(new Error('Legal name and Tax ID (TIN) are required'), { statusCode: 400 });
    }

    const { data, error } = await supabase
        .from('company')
        .update({
            legal_name,
            tin,
            is_profile_complete: true,
            updated_at: new Date().toISOString(),
        })
        .eq('company_id', company_id)
        .select()
        .single();

    if (error) throw error;

    return {
        company_id: data.company_id,
        legal_name: data.legal_name,
        tin: data.tin,
        company_logo: data.company_logo || null,
        default_template: data.default_template || null,
        is_profile_complete: data.is_profile_complete,
    };
}

export async function getFinancialSettings(clerkUserId, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const { data, error } = await supabase
        .from('company')
        .select('vat_percentage')
        .eq('company_id', company_id)
        .single();

    if (error) {
        if (error.code === 'PGRST116' || error.message?.includes('vat_percentage') || error.code === '42703') {
            return { vat_percentage: 0 };
        }
        throw error;
    }

    return {
        vat_percentage: data?.vat_percentage !== null && data?.vat_percentage !== undefined ? Number(data.vat_percentage) : 0,
    };
}

export async function updateFinancialSettings(clerkUserId, settingsData, orgId) {
    const company_id = await getActiveCompanyId(orgId, clerkUserId);

    const vat_percentage = settingsData.vat_percentage ?? settingsData.tax_percentage;
    const numericVat = Number(vat_percentage);

    if (isNaN(numericVat) || numericVat < 0 || numericVat > 100) {
        throw Object.assign(new Error('VAT percentage must be a valid number between 0 and 100'), { statusCode: 400 });
    }

    const { data, error } = await supabase
        .from('company')
        .update({
            vat_percentage: numericVat,
            updated_at: new Date().toISOString(),
        })
        .eq('company_id', company_id)
        .select('vat_percentage')
        .single();

    if (error) {
        if (error.code === '42703') {
            throw Object.assign(new Error("vat_percentage column does not exist in DB table 'company' yet. Please run migration."), { statusCode: 500 });
        }
        throw error;
    }

    return {
        vat_percentage: Number(data.vat_percentage),
    };
}


