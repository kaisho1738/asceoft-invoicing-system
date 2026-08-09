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
        default:
            console.log(`[Clerk Webhook] Unhandled event type: ${type}`);
    }
}

/**
 * Handle user.created event from Clerk
 */
async function handleUserCreated(data) {
    const clerkUserId = data.id;
    const email = data.email_addresses?.[0]?.email_address || '';
    const firstName = data.first_name || '';
    const lastName = data.last_name || '';
    const userRole = data.public_metadata?.role || 'admin';

    // Check if user already exists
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

    // Insert user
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
