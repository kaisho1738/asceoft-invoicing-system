import supabase from '../supabase.js';

/**
 * Main dispatcher for Clerk webhook events
 * @param {Object} event - Verified Clerk event payload
 */
export async function handleClerkWebhook(event) {
    const { type, data } = event;
    console.log(`[Clerk Webhook] Processing event type: ${type}`);

    switch (type) {
        case 'user.created':
            await handleUserCreated(data);
            break;
        case 'user.updated':
            await handleUserUpdated(data);
            break;
        case 'user.deleted':
            await handleUserDeleted(data);
            break;
        case 'organization.created':
            await handleOrganizationCreated(data);
            break;
        case 'organization.updated':
            await handleOrganizationUpdated(data);
            break;
        case 'organization.deleted':
            await handleOrganizationDeleted(data);
            break;
        case 'organizationMembership.created':
            await handleOrganizationMembershipCreated(data);
            break;
        case 'organizationMembership.updated':
            await handleOrganizationMembershipUpdated(data);
            break;
        case 'organizationMembership.deleted':
            await handleOrganizationMembershipDeleted(data);
            break;
        case 'organizationInvitation.created':
            await handleOrganizationInvitationCreated(data);
            break;
        case 'organizationInvitation.accepted':
            await handleOrganizationInvitationAccepted(data);
            break;
        case 'organizationInvitation.revoked':
            await handleOrganizationInvitationRevoked(data);
            break;
        default:
            console.log(`[Clerk Webhook] Unhandled event type: ${type}`);
    }
}

// ==========================================
// HELPER FUNCTIONS FOR VALIDATION & REPO LOOKUPS
// ==========================================

/**
 * Parses and validates membership payload from Clerk organizationMembership.* webhooks
 */
function parseMembershipPayload(data, { requireRole = true } = {}) {
    const clerkUserId = data.public_user_data?.user_id || data.user_id;
    const clerkOrgId = data.organization?.id || data.organization_id;
    const rawRole = data.role;

    if (!clerkUserId) {
        throw new Error('[Clerk Webhook] Membership user ID (public_user_data.user_id) is required.');
    }
    if (!clerkOrgId) {
        throw new Error('[Clerk Webhook] Membership organization ID (organization.id) is required.');
    }
    if (requireRole && !rawRole) {
        throw new Error('[Clerk Webhook] Membership role (data.role) is required.');
    }

    const role = rawRole ? rawRole.replace(/^org:/, '') : null;
    return { clerkUserId, clerkOrgId, role };
}

/**
 * Resolves user_id and company_id integer keys from Supabase database based on Clerk IDs
 */
async function getDbUserAndCompany(clerkUserId, clerkOrgId, contextMsg) {
    const { data: user, error: userError } = await supabase
        .from('users')
        .select('user_id, company_id')
        .eq('clerk_user_id', clerkUserId)
        .maybeSingle();

    if (userError || !user) {
        throw new Error(`[Clerk Webhook] User ${clerkUserId} not found in DB when ${contextMsg}.`);
    }

    const { data: company, error: compError } = await supabase
        .from('company')
        .select('company_id')
        .eq('clerk_org_id', clerkOrgId)
        .maybeSingle();

    if (compError || !company) {
        throw new Error(`[Clerk Webhook] Company ${clerkOrgId} not found in DB when ${contextMsg}.`);
    }

    return { user, company };
}

// ==========================================
// EVENT HANDLERS
// ==========================================

/**
 * Handle user.created event from Clerk
 */
async function handleUserCreated(data) {
    const clerkUserId = data.id;
    const email = data.email_addresses?.[0]?.email_address;
    const firstName = data.first_name || '';
    const lastName = data.last_name || '';
    const userRole = data.public_metadata?.role || 'member';

    if (!clerkUserId) {
        throw new Error('[Clerk Webhook] User ID (data.id) is required.');
    }

    if (!email) {
        throw new Error('[Clerk Webhook] Primary email address is required.');
    }

    // 1. Check if user already exists
    const { data: existingUser, error: findError } = await supabase
        .from('users')
        .select('user_id')
        .eq('clerk_user_id', clerkUserId)
        .maybeSingle();

    if (findError) {
        console.error('[Clerk Webhook] Error checking existing user:', findError);
        throw findError;
    }

    if (existingUser) {
        console.log(`[Clerk Webhook] User ${clerkUserId} already exists in DB.`);
        return existingUser;
    }

    // 2. Insert user
    const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
            clerk_user_id: clerkUserId,
            email: email,
            password: 'CLERK_MANAGED_AUTH',
            first_name: firstName,
            last_name: lastName,
            user_role: userRole,
        })
        .select()
        .single();

    if (insertError) {
        console.error('[Clerk Webhook] Error inserting user:', insertError);
        throw insertError;
    }

    console.log(`[Clerk Webhook] Successfully created user record for ${clerkUserId} (${email})`);
    return newUser;
}

/**
 * Handle user.updated event from Clerk
 */
async function handleUserUpdated(data) {
    const clerkUserId = data.id;
    if (!clerkUserId) {
        throw new Error('[Clerk Webhook] User ID (data.id) is required.');
    }

    const email = data.email_addresses?.[0]?.email_address;
    const firstName = data.first_name;
    const lastName = data.last_name;
    const userRole = data.public_metadata?.role;

    const updates = {
        updated_at: new Date().toISOString(),
    };
    if (email) updates.email = email;
    if (firstName !== undefined) updates.first_name = firstName;
    if (lastName !== undefined) updates.last_name = lastName;
    if (userRole) updates.user_role = userRole;

    const { data: updatedUser, error } = await supabase
        .from('users')
        .update(updates)
        .eq('clerk_user_id', clerkUserId)
        .select()
        .maybeSingle();

    if (error) {
        console.error('[Clerk Webhook] Error updating user:', error);
        throw error;
    }

    console.log(`[Clerk Webhook] Successfully updated user record for ${clerkUserId}`);
    return updatedUser;
}

/**
 * Handle user.deleted event from Clerk
 */
async function handleUserDeleted(data) {
    const clerkUserId = data.id;
    if (!clerkUserId) {
        throw new Error('[Clerk Webhook] User ID (data.id) is required.');
    }

    const { error } = await supabase
        .from('users')
        .delete()
        .eq('clerk_user_id', clerkUserId);

    if (error) {
        console.error('[Clerk Webhook] Error deleting user:', error);
        throw error;
    }

    console.log(`[Clerk Webhook] Successfully deleted user record for ${clerkUserId}`);
    return true;
}

/**
 * Handle organization.created event from Clerk
 */
async function handleOrganizationCreated(data) {
    const clerkOrgId = data.id;
    const legalName = data.name;
    const tin = data.public_metadata?.tin || '';
    const companyLogo = data.image_url || data.logo_url || null;
    const createdBy = data.created_by;

    if (!clerkOrgId) {
        throw new Error('[Clerk Webhook] Organization ID (data.id) is required.');
    }

    if (!legalName) {
        throw new Error('[Clerk Webhook] Organization name (data.name) is required.');
    }

    if (!createdBy) {
        throw new Error('[Clerk Webhook] Organization creator ID (data.created_by) is required.');
    }

    // Check if company already exists
    let companyRecord;
    const { data: existingCompany, error: findError } = await supabase
        .from('company')
        .select('company_id')
        .eq('clerk_org_id', clerkOrgId)
        .maybeSingle();

    if (findError) {
        console.error('[Clerk Webhook] Error checking existing organization:', findError);
        throw findError;
    }

    if (existingCompany) {
        console.log(`[Clerk Webhook] Organization ${clerkOrgId} already exists in DB.`);
        companyRecord = existingCompany;
    } else {
        // Insert company record
        const { data: newCompany, error: insertError } = await supabase
            .from('company')
            .insert({
                clerk_org_id: clerkOrgId,
                legal_name: legalName,
                tin: tin || '000-000-000-000',
                company_logo: companyLogo,
            })
            .select()
            .single();

        if (insertError) {
            console.error('[Clerk Webhook] Error inserting organization:', insertError);
            throw insertError;
        }

        console.log(`[Clerk Webhook] Successfully created company record for ${clerkOrgId} (${legalName})`);
        companyRecord = newCompany;
    }

    // Link creator user to the company in user_companies if created_by is provided
    if (createdBy && companyRecord?.company_id) {
        const { data: creatorUser } = await supabase
            .from('users')
            .select('user_id')
            .eq('clerk_user_id', createdBy)
            .maybeSingle();

        if (creatorUser) {
            const { error: linkError } = await supabase
                .from('user_companies')
                .upsert({
                    user_id: creatorUser.user_id,
                    company_id: companyRecord.company_id,
                    role: 'super admin',
                }, { onConflict: 'user_id,company_id' });

            if (linkError) {
                console.error('[Clerk Webhook] Error linking creator in user_companies:', linkError);
            } else {
                console.log(`[Clerk Webhook] Linked creator ${createdBy} to company ${companyRecord.company_id} as super admin`);
            }

            // Update user default company_id if currently null, and set user_role to super admin
            await supabase
                .from('users')
                .update({
                    company_id: companyRecord.company_id,
                    user_role: 'super admin',
                })
                .eq('user_id', creatorUser.user_id)
                .is('company_id', null);

            await supabase
                .from('users')
                .update({ user_role: 'super admin' })
                .eq('user_id', creatorUser.user_id);
        }
    }

    return companyRecord;
}

/**
 * Handle organization.updated event from Clerk
 */
async function handleOrganizationUpdated(data) {
    const clerkOrgId = data.id;
    if (!clerkOrgId) {
        throw new Error('[Clerk Webhook] Organization ID (data.id) is required.');
    }

    const legalName = data.name;
    const tin = data.public_metadata?.tin;
    const companyLogo = data.image_url || data.logo_url;

    const updates = {
        updated_at: new Date().toISOString(),
    };
    if (legalName) updates.legal_name = legalName;
    if (tin !== undefined) updates.tin = tin;
    if (companyLogo !== undefined) updates.company_logo = companyLogo;

    const { data: updatedCompany, error } = await supabase
        .from('company')
        .update(updates)
        .eq('clerk_org_id', clerkOrgId)
        .select()
        .maybeSingle();

    if (error) {
        console.error('[Clerk Webhook] Error updating organization:', error);
        throw error;
    }

    console.log(`[Clerk Webhook] Successfully updated company record for ${clerkOrgId}`);
    return updatedCompany;
}

/**
 * Handle organization.deleted event from Clerk
 */
async function handleOrganizationDeleted(data) {
    const clerkOrgId = data.id;
    if (!clerkOrgId) {
        throw new Error('[Clerk Webhook] Organization ID (data.id) is required.');
    }

    const { error } = await supabase
        .from('company')
        .delete()
        .eq('clerk_org_id', clerkOrgId);

    if (error) {
        console.error('[Clerk Webhook] Error deleting organization:', error);
        throw error;
    }

    console.log(`[Clerk Webhook] Successfully deleted company record for ${clerkOrgId}`);
    return true;
}

/**
 * Handle organizationMembership.created event from Clerk
 */
async function handleOrganizationMembershipCreated(data) {
    const { clerkUserId, clerkOrgId, role } = parseMembershipPayload(data, { requireRole: true });
    const { user, company } = await getDbUserAndCompany(clerkUserId, clerkOrgId, 'creating membership');

    // Check existing membership to preserve super admin role
    const { data: existingMembership } = await supabase
        .from('user_companies')
        .select('role')
        .eq('user_id', user.user_id)
        .eq('company_id', company.company_id)
        .maybeSingle();

    const assignedRole = (existingMembership?.role === 'super admin')
        ? 'super admin'
        : role;

    // Upsert into user_companies junction table
    const { error: membershipError } = await supabase
        .from('user_companies')
        .upsert({
            user_id: user.user_id,
            company_id: company.company_id,
            role: assignedRole,
        }, { onConflict: 'user_id,company_id' });

    if (membershipError) {
        console.error('[Clerk Webhook] Error inserting user_companies membership:', membershipError);
        throw membershipError;
    }

    // If user's company_id is null, set it to this company
    if (!user.company_id) {
        await supabase
            .from('users')
            .update({ company_id: company.company_id })
            .eq('user_id', user.user_id);
    }

    console.log(`[Clerk Webhook] Successfully added membership: user ${user.user_id} -> company ${company.company_id} (${assignedRole})`);
}

/**
 * Handle organizationMembership.updated event from Clerk
 */
async function handleOrganizationMembershipUpdated(data) {
    const { clerkUserId, clerkOrgId, role } = parseMembershipPayload(data, { requireRole: true });
    const { user, company } = await getDbUserAndCompany(clerkUserId, clerkOrgId, 'updating membership');

    // Preserve super admin role if it's the organization creator
    const { data: currentMembership } = await supabase
        .from('user_companies')
        .select('role')
        .eq('user_id', user.user_id)
        .eq('company_id', company.company_id)
        .maybeSingle();

    const updatedRole = (currentMembership?.role === 'super admin' && role === 'admin')
        ? 'super admin'
        : role;

    const { error } = await supabase
        .from('user_companies')
        .update({ role: updatedRole })
        .eq('user_id', user.user_id)
        .eq('company_id', company.company_id);

    if (error) {
        console.error('[Clerk Webhook] Error updating user_companies membership:', error);
        throw error;
    }

    console.log(`[Clerk Webhook] Successfully updated membership: user ${user.user_id} -> company ${company.company_id} (${updatedRole})`);
}

/**
 * Handle organizationMembership.deleted event from Clerk
 */
async function handleOrganizationMembershipDeleted(data) {
    const { clerkUserId, clerkOrgId } = parseMembershipPayload(data, { requireRole: false });

    // Look up user and company directly to handle missing user gracefully
    const { data: user } = await supabase
        .from('users')
        .select('user_id, company_id')
        .eq('clerk_user_id', clerkUserId)
        .maybeSingle();

    const { data: company } = await supabase
        .from('company')
        .select('company_id')
        .eq('clerk_org_id', clerkOrgId)
        .maybeSingle();

    if (!user) {
        console.log(`[Clerk Webhook] User ${clerkUserId} not found when deleting membership. They may have been deleted already.`);
        return;
    }

    if (!company) {
        console.log(`[Clerk Webhook] Company ${clerkOrgId} not found when deleting membership.`);
        return;
    }

    const { error } = await supabase
        .from('user_companies')
        .delete()
        .eq('user_id', user.user_id)
        .eq('company_id', company.company_id);

    if (error) {
        console.error('[Clerk Webhook] Error deleting user_companies membership:', error);
        throw error;
    }

    // If active company was the deleted membership, switch or clear it
    if (user.company_id === company.company_id) {
        const { data: otherMembership } = await supabase
            .from('user_companies')
            .select('company_id')
            .eq('user_id', user.user_id)
            .limit(1)
            .maybeSingle();

        await supabase
            .from('users')
            .update({ company_id: otherMembership?.company_id || null })
            .eq('user_id', user.user_id);
    }

    console.log(`[Clerk Webhook] Successfully deleted membership: user ${user.user_id} -> company ${company.company_id}`);
}

/**
 * Handle organizationInvitation.created event from Clerk
 */
async function handleOrganizationInvitationCreated(data) {
    const emailAddress = data.email_address;
    const organizationId = data.organization_id;
    const role = data.role;
    const invitationId = data.id;

    console.log(`[Clerk Webhook] Organization invitation created (${invitationId}): ${emailAddress} invited to org ${organizationId} as ${role}`);
}

/**
 * Handle organizationInvitation.accepted event from Clerk
 */
async function handleOrganizationInvitationAccepted(data) {
    const emailAddress = data.email_address;
    const organizationId = data.organization_id;
    const role = data.role;
    const invitationId = data.id;

    console.log(`[Clerk Webhook] Organization invitation accepted (${invitationId}): ${emailAddress} accepted invite to org ${organizationId} as ${role}`);
}

/**
 * Handle organizationInvitation.revoked event from Clerk
 */
async function handleOrganizationInvitationRevoked(data) {
    const emailAddress = data.email_address;
    const organizationId = data.organization_id;
    const invitationId = data.id;

    console.log(`[Clerk Webhook] Organization invitation revoked (${invitationId}): Invite for ${emailAddress} to org ${organizationId} was revoked`);
}

