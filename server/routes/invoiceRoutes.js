import { Router } from 'express';
import { getAuth, requireAuth } from '../auth.js';
import * as invoiceService from '../services/invoiceService.js';


//Manages only HTTP requests and responses for invoice ops. Serves as a caller to the invoiceService functions.


const router = Router();

// GET /api/invoices
router.get('/', requireAuth(), async (req, res) => {
    try {
        const { userId, orgId } = getAuth(req);
        if (!orgId) {
            return res.status(403).json({ message: 'Select an organization' });
        }

        const invoices = await invoiceService.getInvoices(userId);
        res.json(invoices);
    } catch (err) {
        console.error('GET /api/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// POST /api/invoices
router.post('/', requireAuth(), async (req, res) => {
    try {
        //to be implemented
    } catch (err) {
        console.error('POST /api/invoices error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

// PUT /api/invoices/:invoiceId
router.put('/:invoiceId', requireAuth(), async (req, res) => {
    try {
        //to be implemented
    } catch (err) {
        console.error('PUT /api/invoices/:invoiceId error:', err);
        res.status(err.statusCode || 500).json({ message: err.message });
    }
});

export default router;
