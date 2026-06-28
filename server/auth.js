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
        return clerkMiddleware()(req, res, next);
    }

    console.warn('CLERK_PUBLISHABLE_KEY is missing. Running in local demo auth mode.');
    req.auth = localAuth;
    next();
}
