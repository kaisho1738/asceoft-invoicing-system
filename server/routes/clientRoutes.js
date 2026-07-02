import { Router } from 'express';
import { getAuth, requireAuth } from '../auth.js';
import * as clientService from '../services/clientService.js';
import * as invoiceService from '../services/invoiceService.js';


//Manages only HTTP requests and responses for client ops. Serves as a caller to the clientService functions.

const router = Router();

// GET /api/clients
router.get('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const clients = await clientService.getClients(userId);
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

        const client = await clientService.getClientById(userId, Number(req.params.customerId));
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

        const client = await clientService.createClient(userId, req.body);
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
        const updatedClient = await clientService.updateClient(userId, customerId, req.body);
        res.json(updatedClient);
    } catch (err) {
        console.error('PUT /api/clients/:customerId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// DELETE /api/clients/:customerId
router.delete('/:customerId', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const customerId = Number(req.params.customerId);
        const toDelete = await clientService.deleteClient(userId, customerId);
        res.json(toDelete);
    } catch (err) {
        console.error('DELETE /api/clients/:customerId error:', err);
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

        const invoices = await invoiceService.getClientInvoices(userId, Number(req.params.customerId));
        res.json(invoices);
    } catch (err) {
        console.error('GET /api/clients/:customerId/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

export default router;
