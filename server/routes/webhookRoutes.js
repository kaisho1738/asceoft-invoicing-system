import { Router } from 'express';
import express from 'express';
import { Webhook } from 'svix';
import { handleClerkWebhook } from '../services/webhookService.js';

const router = Router();

/**
 * POST /api/webhooks/clerk
 * Endpoint for Clerk webhooks verified via Svix signature
 */
router.post(
    '/clerk',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
        const webhookSecret = process.env.WEBHOOK_SECRET;

        if (!webhookSecret) {
            console.error('[Clerk Webhook] Missing WEBHOOK_SECRET in environment variables.');
            return res.status(500).json({ error: 'Server configuration error: WEBHOOK_SECRET not set.' });
        }

        // Extract Svix headers
        const svixId = req.headers['svix-id'];
        const svixTimestamp = req.headers['svix-timestamp'];
        const svixSignature = req.headers['svix-signature'];

        // If headers are missing, reject request immediately
        if (!svixId || !svixTimestamp || !svixSignature) {
            console.warn('[Clerk Webhook] Missing Svix verification headers.');
            return res.status(400).json({ error: 'Missing Svix verification headers.' });
        }

        let evt;

        try {
            const wh = new Webhook(webhookSecret);
            // req.body is a Buffer due to express.raw()
            const payload = req.body.toString('utf8');
            evt = wh.verify(payload, {
                'svix-id': svixId,
                'svix-timestamp': svixTimestamp,
                'svix-signature': svixSignature,
            });
        } catch (err) {
            console.error('[Clerk Webhook] Verification failed:', err.message);
            return res.status(400).json({ error: `Webhook verification failed: ${err.message}` });
        }

        try {
            await handleClerkWebhook(evt);
            return res.status(200).json({ success: true, message: 'Webhook processed successfully' });
        } catch (err) {
            console.error('[Clerk Webhook] Error processing event:', err.message);
            return res.status(400).json({ error: err.message || 'Error processing webhook event' });
        }
    }
);

export default router;
