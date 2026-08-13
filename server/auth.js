import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { clerkMiddleware, getAuth as clerkGetAuth, requireAuth as clerkRequireAuth } from '@clerk/express';

const hasClerkPublishableKey = Boolean(process.env.CLERK_PUBLISHABLE_KEY);

const localAuth = {
    orgId: 'local-org',
    userId: 'local-user',
    orgRole: 'org:super_admin',
};

export const getAuth = hasClerkPublishableKey
    ? clerkGetAuth
    : () => localAuth;

export const requireAuth = hasClerkPublishableKey
    ? clerkRequireAuth
    : () => (req, res, next) => {
        req.auth = localAuth;
        next();
    };

export function requireRole(allowedRoles = []) {
    return (req, res, next) => {
        const auth = getAuth(req);
        if (!auth.orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }
        const userRole = auth.orgRole;
        if (!userRole || !allowedRoles.includes(userRole)) {
            return res.status(403).json({ message: 'Forbidden: Insufficient organization permissions' });
        }
        next();
    };
}

export function appAuthMiddleware(req, res, next) {
    if (hasClerkPublishableKey) {
        const mw = clerkMiddleware();
        return mw(req, res, () => {
            const auth = clerkGetAuth(req);
            next();
        });
    }

    console.warn('CLERK_PUBLISHABLE_KEY is missing. Running in local demo auth mode.');
    req.auth = localAuth;
    next();
}

// Also expose userId/orgId on routes that call getAuth()
export function logAuth(req, res, next) {
    const auth = getAuth(req);
    console.log(`[Auth Check] userId=${auth.userId}, orgId=${auth.orgId}, orgRole=${auth.orgRole}`);
    next();
}

