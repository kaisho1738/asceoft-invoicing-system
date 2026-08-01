import supabase from '../supabase.js';

export async function getCompanyBranding(clerkUserId) {
    const { company_id } = await getDbUserId(clerkUserId);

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

export async function uploadCompanyLogo(clerkUserId, file) {
    const { company_id } = await getDbUserId(clerkUserId);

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

export async function removeCompanyLogo(clerkUserId) {
    const { company_id } = await getDbUserId(clerkUserId);

    const { error: updateError } = await supabase
        .from('company')
        .update({ company_logo: null })
        .eq('company_id', company_id);

    if (updateError) throw updateError;

    return true;
}

export async function updateDefaultTemplate(clerkUserId, template) {
    const { company_id } = await getDbUserId(clerkUserId);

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

async function getDbUserId(clerkUserId) {
    const { data, error } = await supabase
        .from('users')
        .select('user_id, company_id')
        .eq('clerk_user_id', clerkUserId)
        .single();

    if (error || !data) {
        throw Object.assign(new Error('User not found'), { statusCode: 404 });
    }
    return data;
}
