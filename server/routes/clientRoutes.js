import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../auth.js';
import * as clientService from '../services/clientService.js';
import * as invoiceService from '../services/invoiceService.js';
import * as reminderService from '../services/reminderService.js';
import multer from 'multer';
import * as clientDocumentService from '../services/clientDocumentService.js';

const upload = multer({ storage: multer.memoryStorage() });
//Manages only HTTP requests and responses for client ops. Serves as a caller to the clientService functions.

const router = Router();

// GET /api/clients
router.get('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const clients = await clientService.getClients(userId, orgId);
        res.json(clients);
    } catch (err) {
        console.error('GET /api/clients error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/clients/:customerId
router.get('/:customerId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const client = await clientService.getClientById(userId, Number(req.params.customerId), orgId);
        if (!client) {
            return res.status(404).json({ message: 'Client not found' });
        }

        res.json(client);
    } catch (err) {
        console.error('GET /api/clients/:customerId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/clients
router.post('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const client = await clientService.createClient(userId, req.body, orgId);
        if (!client) {
            return res.status(400).json({ message: 'Failed to create client' });
        }
        res.status(201).json(client);
    } catch (err) {
        console.error('POST /api/clients error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/clients/:customerId
router.put('/:customerId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        //extract customer id from URL
        const customerId = Number(req.params.customerId);
        const updatedClient = await clientService.updateClient(userId, customerId, req.body, orgId);
        res.json(updatedClient);
    } catch (err) {
        console.error('PUT /api/clients/:customerId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PATCH /api/clients/:customerId/document-status
router.patch('/:customerId/document-status', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const updatedClient = await clientService.updateClientDocumentStatus(
            userId,
            customerId,
            req.body.document_status,
            orgId
        );
        res.json(updatedClient);
    } catch (err) {
        console.error('PATCH /api/clients/:customerId/document-status error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/clients/:customerId
router.delete('/:customerId', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const toDelete = await clientService.deleteClient(userId, customerId, orgId);
        res.json(toDelete);
    } catch (err) {
        console.error('DELETE /api/clients/:customerId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/clients/:customerId/unarchive
router.post('/:customerId/unarchive', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const restoredClient = await clientService.unarchiveClient(userId, customerId, orgId);
        res.json(restoredClient);
    } catch (err) {
        console.error('POST /api/clients/:customerId/unarchive error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/clients/:customerId/invoices
router.get('/:customerId/invoices', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoices = await invoiceService.getClientInvoices(userId, Number(req.params.customerId), orgId);
        res.json(invoices);
    } catch (err) {
        console.error('GET /api/clients/:customerId/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/clients/:customerId/write-off-invoices
router.post('/:customerId/write-off-invoices', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const reason = req.body.reason || 'Client archived';
        const writtenOff = await invoiceService.writeOffClientInvoices(userId, customerId, reason, orgId);
        res.json(writtenOff);
    } catch (err) {
        console.error('POST /api/clients/:customerId/write-off-invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/clients/:customerId/send-archive-reminder
router.post('/:customerId/send-archive-reminder', requireAuth(), requireRole(['org:super_admin', 'org:admin']), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const result = await reminderService.sendArchiveReminder(userId, customerId, orgId, req.body || {});
        res.json(result);
    } catch (err) {
        console.error('POST /api/clients/:customerId/send-archive-reminder error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// GET /api/clients/:customerId/documents
router.get('/:customerId/documents', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) return res.status(403).json({ message: 'Select an organization' });

        const docs = await clientDocumentService.getClientDocuments(
            userId,
            Number(req.params.customerId),
            orgId
        );
        res.json(docs);
    } catch (err) {
        console.error('GET /api/clients/:customerId/documents error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/clients/:customerId/documents  (multipart/form-data)
router.post('/:customerId/documents', requireAuth(), upload.single('file'), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) return res.status(403).json({ message: 'Select an organization' });

        if (!req.file) return res.status(400).json({ message: 'No file provided' });

        const doc = await clientDocumentService.uploadDocument(
            userId,
            Number(req.params.customerId),
            req.file,
            req.body.document_type,
            orgId
        );
        res.status(201).json(doc);
    } catch (err) {
        console.error('POST /api/clients/:customerId/documents error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/clients/:customerId/documents/:documentId
router.delete('/:customerId/documents/:documentId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) return res.status(403).json({ message: 'Select an organization' });

        const result = await clientDocumentService.deleteDocument(
            userId,
            Number(req.params.customerId),
            Number(req.params.documentId),
            orgId
        );
        res.json(result);
    } catch (err) {
        console.error('DELETE /api/clients/:customerId/documents/:documentId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

export default router;
