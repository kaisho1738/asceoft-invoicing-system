require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { clerkMiddleware, getAuth: clerkGetAuth, requireAuth: clerkRequireAuth } = require('@clerk/express');
const { verifyWebhook } = require('@clerk/express/webhooks');
const { buildCompanySyncPayload, upsertCompanyToSupabase, createSupabaseClient } = require('./companySync');

const hasClerkPublishableKey = Boolean(process.env.CLERK_PUBLISHABLE_KEY);
const localAuth = {
  orgId: 'local-org',
  userId: 'local-user',
};

let customers = [
  { customer_id: 101, first_name: 'Miguel', last_name: 'Santos', address: 'Barangay San Roque, Quezon City', company_name: 'Santos Trading', tin: 'TIN101', email: 'miguel@santostrading.ph', phone: '0917-555-0101' },
  { customer_id: 102, first_name: 'Liza', last_name: 'Reyes', address: 'Poblacion, Makati City', company_name: 'Reyes Logistics', tin: 'TIN102', email: 'liza@reyeslogistics.ph', phone: '0917-555-0102' },
  { customer_id: 103, first_name: 'Ella', last_name: 'Dela Cruz', address: 'Laoag City, Ilocos Norte', company_name: 'Dela Cruz Crafts', tin: 'TIN103', email: 'ella@delacruzcrafts.ph', phone: '0917-555-0103' }
];

const getAuth = hasClerkPublishableKey
  ? clerkGetAuth
  : () => localAuth;

const requireAuth = hasClerkPublishableKey
  ? clerkRequireAuth
  : () => (req, res, next) => {
      req.auth = localAuth;
      next();
    };

const app = express();
app.use(cors({
  origin: true,
  credentials: true,
}));
app.options('*', cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    message: 'Asceoft invoicing API is running',
    status: 'ok',
    endpoints: ['/api/clients', '/api/invoices', '/api/webhooks/clerk']
  });
});

app.post('/api/webhooks/clerk', async (req, res) => {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET) {
    return res.status(200).json({ received: true, skipped: true, reason: 'missing-webhook-secret' });
  }

  try {
    const evt = await verifyWebhook(req);
    if (evt.type === 'organization.created' || evt.type === 'organization.updated') {
      const supabaseClient = createSupabaseClient();
      const organization = evt.data || {};
      await upsertCompanyToSupabase(supabaseClient, organization);
    }
    return res.status(200).json({ received: true, eventType: evt.type });
  } catch (error) {
    console.error('Clerk webhook sync failed:', error);
    return res.status(400).json({ message: error.message || 'Webhook verification failed' });
  }
});

app.post('/api/organizations/sync', requireAuth(), async (req, res) => {
  try {
    const { orgId } = getAuth(req);
    if (!orgId) {
      return res.status(403).json({ message: 'Select an organization' });
    }

    const supabaseClient = createSupabaseClient();
    if (!supabaseClient) {
      return res.status(200).json({ synced: false, reason: 'supabase-not-configured' });
    }

    const payload = buildCompanySyncPayload(req.body, {
      clerkOrgId: orgId,
      companyName: req.body?.name || '',
      slug: req.body?.slug || '',
      createdBy: req.body?.createdBy || req.auth?.userId || '',
      createdAt: req.body?.createdAt || null,
      tin: req.body?.publicMetadata?.tin || '',
    });

    const synced = await upsertCompanyToSupabase(supabaseClient, req.body, payload);
    return res.status(200).json({ synced: true, company: synced || payload });
  } catch (error) {
    console.error('Company sync failed:', error);
    return res.status(500).json({ message: error.message || 'Company sync failed' });
  }
});

if (hasClerkPublishableKey) {
  app.use(clerkMiddleware());
} else {
  console.warn('CLERK_PUBLISHABLE_KEY is missing. Running in local demo auth mode.');
  app.use((req, res, next) => {
    req.auth = localAuth;
    next();
  });
}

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

function nextCustomerId() {
  return customers.length > 0 ? Math.max(...customers.map(customer => customer.customer_id)) + 1 : 101;
}

function findCustomer(customerId) {
  return customers.find(customer => customer.customer_id === customerId);
}

function serializeCustomer(customer) {
  return {
    ...customer,
  };
}

function requireOrgClient(orgId, customerId) {
  const clientIds = getOrgClientIds(orgId);
  if (!clientIds.includes(customerId)) {
    return null;
  }
  return clientIds;
}

app.get('/api/clients', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const results = getOrgClientIds(orgId)
    .map(id => findCustomer(id))
    .filter(Boolean);
  res.json(results.map(serializeCustomer));
});

app.post('/api/clients', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const { customer_id, first_name, last_name, company_name = '', tin = '', email = '', phone = '', address = '' } = req.body;
  const clientIds = getOrgClientIds(orgId);

  if (customer_id !== undefined && customer_id !== null && customer_id !== '') {
    const existingCustomerId = Number(customer_id);
    const customer = findCustomer(existingCustomerId);
    if (customer) {
      if (!clientIds.includes(existingCustomerId)) {
        clientIds.push(existingCustomerId);
      }
      return res.status(201).json(serializeCustomer(customer));
    }

    if (!first_name || !last_name || !email || !phone || !address || !tin) {
      return res.status(400).json({ message: 'Missing required client fields' });
    }

    const createdCustomer = {
      customer_id: existingCustomerId,
      first_name,
      last_name,
      company_name,
      tin,
      email,
      phone,
      address
    };

    if (findCustomer(existingCustomerId)) {
      return res.status(400).json({ message: 'Customer ID already exists' });
    }

    customers.push(createdCustomer);
    if (!clientIds.includes(existingCustomerId)) {
      clientIds.push(existingCustomerId);
    }
    return res.status(201).json(serializeCustomer(createdCustomer));
  }

  if (!first_name || !last_name || !email || !phone || !address || !tin) {
    return res.status(400).json({ message: 'Missing required client fields' });
  }

  const createdCustomer = {
    customer_id: nextCustomerId(),
    first_name,
    last_name,
    company_name,
    tin,
    email,
    phone,
    address
  };

  customers.push(createdCustomer);
  clientIds.push(createdCustomer.customer_id);
  res.status(201).json(serializeCustomer(createdCustomer));
});

app.put('/api/clients/:customerId', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const customerId = Number(req.params.customerId);
  const clientIds = requireOrgClient(orgId, customerId);
  if (!clientIds) {
    return res.status(403).json({ message: 'Client not in your list' });
  }

  const customer = findCustomer(customerId);
  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }

  const { first_name, last_name, company_name, tin, email, phone, address } = req.body;

  if (first_name !== undefined) customer.first_name = first_name;
  if (last_name !== undefined) customer.last_name = last_name;
  if (company_name !== undefined) customer.company_name = company_name;
  if (tin !== undefined) customer.tin = tin;
  if (email !== undefined) customer.email = email;
  if (phone !== undefined) customer.phone = phone;
  if (address !== undefined) customer.address = address;

  res.json(serializeCustomer(customer));
});

app.delete('/api/clients/:customerId', requireAuth(), (req, res) => {
  const { orgId } = getAuth(req);
  if (!orgId) {
    return res.status(403).json({ message: 'Select an organization' });
  }

  const customerId = Number(req.params.customerId);
  const clientIds = getOrgClientIds(orgId);
  if (!clientIds.includes(customerId)) {
    return res.status(403).json({ message: 'Client not in your list' });
  }

  orgClients[orgId] = clientIds.filter(id => id !== customerId);
  res.json({ message: 'Client removed' });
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
      const customer = findCustomer(inv.customer_id);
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

  const customer = findCustomer(newInvoice.customer_id);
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

  const customer = findCustomer(invoice.customer_id);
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
  const customer = findCustomer(customerId);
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
  const customer = findCustomer(customerId);
  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }
  res.json(serializeCustomer(customer));
});

const port = 4000;
app.listen(port, () => {
  console.log(`Client management server listening on http://localhost:${port}`);
});
