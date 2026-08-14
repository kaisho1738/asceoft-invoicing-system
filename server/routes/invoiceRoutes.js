import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../auth.js';
import * as invoiceService from '../services/invoiceService.js';
import * as reminderService from '../services/reminderService.js';
import * as replyService from '../services/replyService.js';
import * as replyAttachmentService from '../services/replyAttachmentService.js';


//Manages only HTTP requests and responses for invoice ops. Serves as a caller to the invoiceService functions.


const router = Router();

// GET /api/invoices
router.get('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoices = await invoiceService.getInvoices(userId, orgId);
        res.json(invoices);
    } catch (err) {
        console.error('GET /api/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/invoices/:invoiceId
router.get('/:invoiceId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const invoice = await invoiceService.getInvoiceById(userId, invoiceId, orgId);
        res.json(invoice);
    } catch (err) {
        console.error('GET /api/invoices/:invoiceId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices
router.post('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoice = await invoiceService.createInvoice(userId, req.body, orgId);
        res.status(201).json(invoice);
    } catch (err) {
        console.error('POST /api/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/invoices/:invoiceId
router.put('/:invoiceId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoice = await invoiceService.updateInvoice(userId, Number(req.params.invoiceId), req.body, orgId);
        res.json(invoice);
    } catch (err) {
        console.error('PUT /api/invoices/:invoiceId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/invoices/:invoiceId
router.delete('/:invoiceId', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const result = await invoiceService.deleteInvoice(userId, Number(req.params.invoiceId), orgId);
        res.json(result);
    } catch (err) {
        console.error('DELETE /api/invoices/:invoiceId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices/:invoiceId/void
router.post('/:invoiceId/void', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const result = await invoiceService.voidInvoice(userId, invoiceId, req.body, orgId);
        res.json(result);
    } catch (err) {
        console.error('POST /api/invoices/:invoiceId/void error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/invoices/:invoiceId/reminders
router.get('/:invoiceId/reminders', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const reminders = await reminderService.getInvoiceReminders(userId, invoiceId, orgId);
        res.json(reminders);
    } catch (err) {
        console.error('GET /api/invoices/:invoiceId/reminders error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices/:invoiceId/reminders
router.post('/:invoiceId/reminders', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const reminder = await reminderService.createInvoiceReminder(userId, invoiceId, req.body, orgId);
        res.status(201).json(reminder);
    } catch (err) {
        console.error('POST /api/invoices/:invoiceId/reminders error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/invoices/:invoiceId/replies
router.get('/:invoiceId/replies', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const replies = await replyService.getInvoiceReplies(userId, invoiceId, orgId);
        res.json(replies);
    } catch (err) {
        console.error('GET /api/invoices/:invoiceId/replies error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices/:invoiceId/replies/:replyId/ack
router.post('/:invoiceId/replies/:replyId/ack', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const replyId = Number(req.params.replyId);
        if (Number.isNaN(replyId)) {
            return res.status(400).json({ message: 'Invalid reply id' });
        }

        const reply = await replyService.acknowledgeReply(userId, replyId, orgId);
        res.json(reply);
    } catch (err) {
        console.error('POST /api/invoices/:invoiceId/replies/:replyId/ack error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/invoices/:invoiceId/replies/:replyId/attachments/:attachmentId  (admin only)
router.delete('/:invoiceId/replies/:replyId/attachments/:attachmentId', requireAuth(), async (req, res) => {
    try {
        const auth = getAuth(req);
        const { userId, orgId } = auth;
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        const replyId = Number(req.params.replyId);
        const attachmentId = Number(req.params.attachmentId);
        if (Number.isNaN(invoiceId) || Number.isNaN(replyId) || Number.isNaN(attachmentId)) {
            return res.status(400).json({ message: 'Invalid id in URL' });
        }

        const orgRole = auth.orgRole || auth.sessionClaims?.orgRole;
        const result = await replyAttachmentService.deleteReplyAttachment(
            userId,
            attachmentId,
            orgId,
            orgRole,
        );
        res.json(result);
    } catch (err) {
        console.error('DELETE /api/invoices/:invoiceId/replies/:replyId/attachments/:attachmentId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/invoices/:invoiceId/upload-url
router.get('/:invoiceId/upload-url', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const uploadInfo = await invoiceService.getInvoiceUploadUrl(userId, invoiceId, orgId);
        res.json(uploadInfo);
    } catch (err) {
        console.error('GET /api/invoices/:invoiceId/upload-url error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices/:invoiceId/send
router.post('/:invoiceId/send', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const result = await invoiceService.sendInvoice(userId, invoiceId, req.body, orgId);
        res.json(result);
    } catch (err) {
        console.error('POST /api/invoices/:invoiceId/send error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PATCH /api/invoices/:invoiceId/payment-status
router.patch('/:invoiceId/payment-status', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoiceId = Number(req.params.invoiceId);
        if (Number.isNaN(invoiceId)) {
            return res.status(400).json({ message: 'Invalid invoice id' });
        }

        const { payment_status, paymentStatus } = req.body;
        const targetStatus = payment_status || paymentStatus;
        if (!targetStatus) {
            return res.status(400).json({ message: 'payment_status is required' });
        }

        const result = await invoiceService.updatePaymentStatus(userId, invoiceId, targetStatus, req.body, orgId);
        res.json(result);
    } catch (err) {
        console.error('PATCH /api/invoices/:invoiceId/payment-status error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

export default router;
