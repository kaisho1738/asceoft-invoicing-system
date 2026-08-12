import supabase from '../supabase.js';

/**
 * Resolves the active database `company_id`.
 * 1. If `orgId` (Clerk Organization ID) is provided:
 *    Queries the `company` table by `clerk_org_id`.
 * 2. Fallback if `orgId` is missing/null:
 *    Queries `users.company_id` using `clerkUserId` (for legacy/default contexts). <- no  clerk keys
 * 3. For users that does not have a personal company prior
 *    Queries `user_companies` for any company assigned to the user.
 */
export async function getActiveCompanyId(orgId, clerkUserId) {
    if (orgId) {
        const { data } = await supabase
            .from('company')
            .select('company_id')
            .eq('clerk_org_id', orgId)
            .maybeSingle();

        if (data?.company_id) {
            return data.company_id;
        }
    }

    if (clerkUserId) {
        const { data: user } = await supabase
            .from('users')
            .select('user_id, company_id')
            .eq('clerk_user_id', clerkUserId)
            .maybeSingle();

        if (user?.company_id) {
            return user.company_id;
        }

        if (user?.user_id) {
            const { data: userCompany } = await supabase
                .from('user_companies')
                .select('company_id')
                .eq('user_id', user.user_id)
                .limit(1)
                .maybeSingle();

            if (userCompany?.company_id) {
                return userCompany.company_id;
            }
        }
    }

    throw Object.assign(
        new Error(`Company context could not be resolved for orgId: ${orgId || 'N/A'}, userId: ${clerkUserId || 'N/A'}`),
        { statusCode: 404 }
    );
}
