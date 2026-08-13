import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../auth.js';
import * as companyService from '../services/companyService.js';
import multer from 'multer';
import { clerkClient } from '@clerk/express';

const upload = multer({ storage: multer.memoryStorage() });
const router = Router();

// GET /api/company
router.get('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const branding = await companyService.getCompanyBranding(userId, orgId);
        res.json(branding);
    } catch (err) {
        console.error('GET /api/company error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/company/logo
router.post('/logo', requireAuth(), requireRole(['org:super_admin']), upload.single('file'), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'No file provided' });
        }

        const logoUrl = await companyService.uploadCompanyLogo(userId, req.file, orgId);
        res.json({ company_logo: logoUrl });
    } catch (err) {
        console.error('POST /api/company/logo error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/company/logo
router.delete('/logo', requireAuth(), requireRole(['org:super_admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        await companyService.removeCompanyLogo(userId, orgId);
        res.json({ company_logo: null });
    } catch (err) {
        console.error('DELETE /api/company/logo error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/company/default-template
router.put('/default-template', requireAuth(), requireRole(['org:super_admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const { template } = req.body;
        const defaultTemplate = await companyService.updateDefaultTemplate(userId, template, orgId);
        res.json({ default_template: defaultTemplate });
    } catch (err) {
        console.error('PUT /api/company/default-template error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/company/profile
router.get('/profile', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const profile = await companyService.getCompanyProfile(userId, orgId);
        res.json(profile);
    } catch (err) {
        console.error('GET /api/company/profile error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/company/profile
router.put('/profile', requireAuth(), requireRole(['org:super_admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const profile = await companyService.updateCompanyProfile(userId, req.body, orgId);
        res.json(profile);
    } catch (err) {
        console.error('PUT /api/company/profile error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/company/invite
router.post('/invite', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const auth = getAuth(req);
        const hasPermission = auth.has ? auth.has({ permission: 'org:admin_exclusive_invite:admin_invite_member' }) : true;

        if (!hasPermission) {
            return res.status(403).json({ message: 'Unauthorized: missing org:admin_exclusive_invite:admin_invite_member permission' });
        }

        const { emailAddress } = req.body;
        if (!emailAddress) {
            return res.status(400).json({ message: 'Email address is required' });
        }

        if (process.env.CLERK_PUBLISHABLE_KEY) {
            await clerkClient.organizations.createOrganizationInvitation({
                organizationId: orgId,
                emailAddress,
                role: 'org:member',
            });
        }

        res.json({ success: true, message: 'Invitation sent successfully' });
    } catch (err) {
        console.error('POST /api/company/invite error:', err);
        const errorMessage = err.errors ? err.errors[0].longMessage : err.message;
        res.status(err.statusCode || 500).json({ message: errorMessage || 'Failed to send invitation' });
    }
});

// GET /api/company/financial
router.get('/financial', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const settings = await companyService.getFinancialSettings(userId, orgId);
        res.json(settings);
    } catch (err) {
        console.error('GET /api/company/financial error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/company/financial
router.put('/financial', requireAuth(), requireRole(['org:super_admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const settings = await companyService.updateFinancialSettings(userId, req.body, orgId);
        res.json(settings);
    } catch (err) {
        console.error('PUT /api/company/financial error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

export default router;
