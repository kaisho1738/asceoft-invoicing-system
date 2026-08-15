import { Router } from 'express';
import { pollInbox } from '../services/replyPollingService.js';

const router = Router();

//POST /api/cron/poll-replies
//Triggered by Supabase pg_cron or manually (via curl sync now)
router.post('/poll-replies', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    const provided = req.headers['x-cron-secret'];

    if (!secret || provided !== secret) {
        return res.status(401).json({ error: 'Wrong Secret' });
    }

    try {
        await pollInbox();
        return res.status(200).json({ success: true, message: 'Email Poll Successful' });
    } catch (err) {
        console.error('[Cron] Reply poll failed:', err.message || err);
        return res.status(500).json({ error: 'Reply poll failed' });
    }
});

router.get('/health', (_req, res) => {
    res.status(200).json({ health: 'good' });
});

export default router;
