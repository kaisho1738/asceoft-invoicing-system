require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

const users = [
  { id: 1, username: 'admin', password: 'password', name: 'Admin User' },
  { id: 2, username: 'user', password: 'secret', name: 'Standard User' }
];

const customers = [
  { customer_id: 101, first_name: 'Miguel', last_name: 'Santos', address: 'Barangay San Roque, Quezon City', company_name: 'Santos Trading', tin: 'TIN101', email: 'miguel@santostrading.ph', phone: '0917-555-0101' },
  { customer_id: 102, first_name: 'Liza', last_name: 'Reyes', address: 'Poblacion, Makati City', company_name: 'Reyes Logistics', tin: 'TIN102', email: 'liza@reyeslogistics.ph', phone: '0917-555-0102' },
  { customer_id: 103, first_name: 'Ella', last_name: 'Dela Cruz', address: 'Laoag City, Ilocos Norte', company_name: 'Dela Cruz Crafts', tin: 'TIN103', email: 'ella@delacruzcrafts.ph', phone: '0917-555-0103' }
];

const invoices = [
  { invoice_id: 2001, customer_id: 101, invoice_date: '2026-05-01', due_date: '2026-05-31', total_amount: 1080.00, status: 'Paid' },
  { invoice_id: 2002, customer_id: 101, invoice_date: '2026-06-01', due_date: '2026-06-30', total_amount: 450.50, status: 'Pending' },
  { invoice_id: 2003, customer_id: 102, invoice_date: '2026-05-15', due_date: '2026-06-14', total_amount: 1200.00, status: 'Overdue' },
  { invoice_id: 2004, customer_id: 103, invoice_date: '2026-05-20', due_date: '2026-06-19', total_amount: 780.25, status: 'Paid' }
];

const sessions = {};
const userClients = {
  1: [101],
  2: []
};

function createToken(user) {
  const token = `${user.username}-${Date.now()}`;
  sessions[token] = user;
  return token;
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  if (!token || !sessions[token]) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  req.user = sessions[token];
  next();
}

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = users.find(u => u.username === username && u.password === password);
  if (!user) {
    return res.status(401).json({ message: 'Invalid username or password' });
  }
  const token = createToken(user);
  return res.json({ token, user: { id: user.id, username: user.username, name: user.name } });
});

app.get('/api/clients', authMiddleware, (req, res) => {
  const clientIds = userClients[req.user.id] || [];
  const results = clientIds
    .map(id => customers.find(customer => customer.customer_id === id))
    .filter(Boolean);
  res.json(results);
});

app.post('/api/clients', authMiddleware, (req, res) => {
  const { customer_id } = req.body;
  if (!customer_id || typeof customer_id !== 'number') {
    return res.status(400).json({ message: 'customer_id must be a number' });
  }

  const customer = customers.find(c => c.customer_id === customer_id);
  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }

  const clientIds = userClients[req.user.id] || [];
  if (clientIds.includes(customer_id)) {
    return res.status(400).json({ message: 'Client already added' });
  }

  userClients[req.user.id] = [...clientIds, customer_id];
  res.status(201).json(customer);
});

app.get('/api/clients/:customerId/invoices', authMiddleware, (req, res) => {
  const customerId = Number(req.params.customerId);
  const clientIds = userClients[req.user.id] || [];
  if (!clientIds.includes(customerId)) {
    return res.status(403).json({ message: 'Client not in your list' });
  }
  const clientInvoices = invoices.filter(inv => inv.customer_id === customerId);
  res.json(clientInvoices);
});

app.get('/api/customers/:customerId', authMiddleware, (req, res) => {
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
