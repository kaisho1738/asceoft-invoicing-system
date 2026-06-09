require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { clerkMiddleware, getAuth, requireAuth } = require('@clerk/express');

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());
app.use(clerkMiddleware());

const customers = [
  { customer_id: 101, first_name: 'Miguel', last_name: 'Santos', address: 'Barangay San Roque, Quezon City', company_name: 'Santos Trading', tin: 'TIN101', email: 'miguel@santostrading.ph', phone: '0917-555-0101' },
  { customer_id: 102, first_name: 'Liza', last_name: 'Reyes', address: 'Poblacion, Makati City', company_name: 'Reyes Logistics', tin: 'TIN102', email: 'liza@reyeslogistics.ph', phone: '0917-555-0102' },
  { customer_id: 103, first_name: 'Ella', last_name: 'Dela Cruz', address: 'Laoag City, Ilocos Norte', company_name: 'Dela Cruz Crafts', tin: 'TIN103', email: 'ella@delacruzcrafts.ph', phone: '0917-555-0103' }
];

const invoices = [
  {
    invoice_id: 2004,
    customer_id: 103,
    invoice_date: '2026-05-20',
    due_date: '2026-06-19',
    total_amount: 780.25,
    status: 'Paid',
    items: [
      { description: 'Handcrafted goods batch', quantity: 5, unit_price: 120.05, subtotal: 600.25 },
      { description: 'Packaging materials', quantity: 2, unit_price: 90, subtotal: 180 }
    ]
  },
  {
    invoice_id: 2003,
    customer_id: 102,
    invoice_date: '2026-05-15',
    due_date: '2026-06-14',
    total_amount: 1200.00,
    status: 'Overdue',
    items: [
      { description: 'Freight coordination', quantity: 4, unit_price: 200, subtotal: 800 },
      { description: 'Warehouse handling', quantity: 8, unit_price: 50, subtotal: 400 }
    ]
  },
  {
    invoice_id: 2002,
    customer_id: 101,
    invoice_date: '2026-06-01',
    due_date: '2026-06-30',
    total_amount: 450.50,
    status: 'Pending',
    items: [
      { description: 'Office supplies', quantity: 10, unit_price: 25.5, subtotal: 255 },
      { description: 'Delivery fee', quantity: 1, unit_price: 195.5, subtotal: 195.5 }
    ]
  },
  {
    invoice_id: 2001,
    customer_id: 101,
    invoice_date: '2026-05-01',
    due_date: '2026-05-31',
    total_amount: 1080.00,
    status: 'Paid',
    items: [
      { description: 'Bulk inventory order', quantity: 6, unit_price: 150, subtotal: 900 },
      { description: 'Logistics surcharge', quantity: 1, unit_price: 180, subtotal: 180 }
    ]
  }
];

const orgClients = Object.create(null);

function getOrgClientIds(orgId) {
  if (!orgClients[orgId]) {
    orgClients[orgId] = [101];
  }
  return orgClients[orgId];
}

app.get('/api/clients', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const results = getOrgClientIds(orgId)
    .map(id => customers.find(customer => customer.customer_id === id))
    .filter(Boolean);
  res.json(results);
});

app.post('/api/clients', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const { customer_id } = req.body;
  if (!customer_id || typeof customer_id !== 'number') {
    return res.status(400).json({ message: 'customer_id must be a number' });
  }

  const customer = customers.find(c => c.customer_id === customer_id);
  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }

  const clientIds = getOrgClientIds(orgId);
  if (clientIds.includes(customer_id)) {
    return res.status(400).json({ message: 'Client already added' });
  }

  clientIds.push(customer_id);
  res.status(201).json(customer);
});

app.get('/api/invoices', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const clientIds = getOrgClientIds(orgId);
  const results = invoices
    .filter(inv => clientIds.includes(inv.customer_id))
    .map(inv => {
      const customer = customers.find(c => c.customer_id === inv.customer_id);
      return {
        ...inv,
        client_name: customer ? (customer.company_name || `${customer.first_name} ${customer.last_name}`) : 'Unknown',
        client_email: customer ? customer.email : ''
      };
    });
  results.sort((a, b) => b.invoice_id - a.invoice_id);
  res.json(results);
});

app.post('/api/invoices', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const { customer_id, invoice_date, due_date, total_amount, status, items } = req.body;
  if (!customer_id || !invoice_date || !due_date || total_amount === undefined || !status || !items) {
    return res.status(400).json({ message: 'Missing required invoice fields' });
  }

  const clientIds = getOrgClientIds(orgId);
  if (!clientIds.includes(Number(customer_id))) {
    return res.status(403).json({ message: 'Client not in your list' });
  }

  const nextId = invoices.length > 0 ? Math.max(...invoices.map(inv => inv.invoice_id)) + 1 : 2001;
  const newInvoice = {
    invoice_id: nextId,
    customer_id: Number(customer_id),
    invoice_date,
    due_date,
    total_amount: Number(total_amount),
    status,
    items
  };

  invoices.push(newInvoice);

  const customer = customers.find(c => c.customer_id === newInvoice.customer_id);
  res.status(201).json({
    ...newInvoice,
    client_name: customer ? (customer.company_name || `${customer.first_name} ${customer.last_name}`) : 'Unknown',
    client_email: customer ? customer.email : ''
  });
});

app.put('/api/invoices/:invoiceId', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const invoiceId = Number(req.params.invoiceId);
  const invoiceIndex = invoices.findIndex(inv => inv.invoice_id === invoiceId);
  if (invoiceIndex === -1) {
    return res.status(404).json({ message: 'Invoice not found' });
  }

  const invoice = invoices[invoiceIndex];
  const clientIds = getOrgClientIds(orgId);
  if (!clientIds.includes(invoice.customer_id)) {
    return res.status(403).json({ message: "Access denied to this client's invoice" });
  }

  const { customer_id, invoice_date, due_date, total_amount, status, items } = req.body;

  if (customer_id !== undefined) {
    if (!clientIds.includes(Number(customer_id))) {
      return res.status(403).json({ message: 'Target client not in your list' });
    }
    invoice.customer_id = Number(customer_id);
  }
  if (invoice_date !== undefined) invoice.invoice_date = invoice_date;
  if (due_date !== undefined) invoice.due_date = due_date;
  if (total_amount !== undefined) invoice.total_amount = Number(total_amount);
  if (status !== undefined) invoice.status = status;
  if (items !== undefined) invoice.items = items;

  const customer = customers.find(c => c.customer_id === invoice.customer_id);
  res.json({
    ...invoice,
    client_name: customer ? (customer.company_name || `${customer.first_name} ${customer.last_name}`) : 'Unknown',
    client_email: customer ? customer.email : ''
  });
});

app.get('/api/clients/:customerId/invoices', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const customerId = Number(req.params.customerId);
  if (!getOrgClientIds(orgId).includes(customerId)) {
    return res.status(403).json({ message: 'Client not in your list' });
  }
  const customer = customers.find(c => c.customer_id === customerId);
  const clientInvoices = invoices
    .filter(inv => inv.customer_id === customerId)
    .map(inv => ({
      ...inv,
      client_name: customer ? (customer.company_name || `${customer.first_name} ${customer.last_name}`) : 'Unknown',
      client_email: customer ? customer.email : ''
    }));
  res.json(clientInvoices);
});

app.get('/api/customers/:customerId', requireAuth(), (req, res) => {
  const customerId = Number(req.params.customerId);
  const customer = customers.find(c => c.customer_id === customerId);
  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }
  res.json(customer);
});

const port = 4000;
app.listen(port, () => {
  console.log(`Client management server listening on http://localhost:${port}`);
});
