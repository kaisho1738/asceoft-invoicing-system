import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { clerkMiddleware, getAuth as clerkGetAuth, requireAuth as clerkRequireAuth } from '@clerk/express';

const hasClerkPublishableKey = Boolean(process.env.CLERK_PUBLISHABLE_KEY);

const localAuth = {
    orgId: 'local-org',
    userId: 'local-user',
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

export function appAuthMiddleware(req, res, next) {
    if (hasClerkPublishableKey) {
        const mw = clerkMiddleware();
        return mw(req, res, () => {
            const auth = clerkGetAuth(req);
            console.log(`[Auth] userId=${auth.userId}, orgId=${auth.orgId}`);
            next();
        });
    }

    console.warn('CLERK_PUBLISHABLE_KEY is missing. Running in local demo auth mode.');
    req.auth = localAuth;
    console.log(`[Auth] userId=${req.auth.userId}, orgId=${req.auth.orgId}`);
    next();
}

// Also expose userId/orgId on routes that call getAuth()
export function logAuth(req, res, next) {
    const auth = getAuth(req);
    console.log(`[Auth Check] userId=${auth.userId}, orgId=${auth.orgId}`);
    next();
}
