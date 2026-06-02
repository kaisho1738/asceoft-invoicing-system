import { useEffect, useState } from 'react';
import { loginUser, fetchClients, addClientById, fetchInvoices } from './api';

function App() {
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('password');
  const [user, setUser] = useState(null);
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (token) {
      loadClients();
    }
  }, [token]);

  async function loadClients() {
    try {
      const clientData = await fetchClients(token);
      setClients(clientData);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    try {
      const response = await loginUser(username, password);
      setToken(response.token);
      setUser(response.user);
      setError('');
      setMessage(`Logged in as ${response.user.name}`);
    } catch (err) {
      setError(err.message);
      setMessage('');
    }
  }

  async function handleAddClient() {
    const id = Number(customerId);
    if (!id) {
      setError('Enter a valid customer_id');
      return;
    }
    try {
      await addClientById(token, id);
      setCustomerId('');
      setError('');
      setMessage('Client added successfully');
      loadClients();
    } catch (err) {
      setError(err.message);
      setMessage('');
    }
  }

  async function handleManage(client) {
    setSelectedClient(client);
    try {
      const invoiceData = await fetchInvoices(token, client.customer_id);
      setInvoices(invoiceData);
      setError('');
    } catch (err) {
      setError(err.message);
      setInvoices([]);
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    setClients([]);
    setSelectedClient(null);
    setInvoices([]);
    setError('');
    setMessage('Logged out successfully');
  }

  return (
    <div className="app-shell">
      <header>
        <h1>Client Management</h1>
        {user && (
          <div className="user-bar">
            <span>Welcome, {user.name}</span>
            <button className="secondary" onClick={handleLogout}>Logout</button>
          </div>
        )}
      </header>

      {!token ? (
        <main className="panel">
          <h2>Login</h2>
          <form onSubmit={handleLogin}>
            <label>
              Username
              <input value={username} onChange={e => setUsername(e.target.value)} />
            </label>
            <label>
              Password
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
            <button type="submit">Sign in</button>
          </form>
          <div className="hint">Try username <strong>admin</strong> and password <strong>password</strong></div>
        </main>
      ) : (
        <main className="grid">
          <section className="panel">
            <h2>Clients</h2>
            <div className="add-row">
              <input
                type="number"
                placeholder="Add customer_id"
                value={customerId}
                onChange={e => setCustomerId(e.target.value)}
              />
              <button onClick={handleAddClient}>+</button>
            </div>
            <div className="panel-body">
              {clients.length === 0 ? (
                <p>No clients added yet.</p>
              ) : (
                <div className="list">
                  {clients.map(client => (
                    <article key={client.customer_id} className="card">
                      <div className="card-row">
                        <strong>{client.first_name} {client.last_name}</strong>
                        <button onClick={() => handleManage(client)}>Manage</button>
                      </div>
                      <p>{client.company_name}</p>
                      <p>ID: {client.customer_id}</p>
                      <p>{client.address}</p>
                      <p>{client.email} • {client.phone}</p>
                      <p>TIN: {client.tin}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <h2>Manage Client</h2>
            <div className="panel-body">
              {selectedClient ? (
                <>
                  <div className="client-summary">
                    <strong>{selectedClient.first_name} {selectedClient.last_name}</strong>
                    <p>{selectedClient.company_name}</p>
                    <p>ID: {selectedClient.customer_id}</p>
                  </div>

                  {invoices.length === 0 ? (
                    <p>No invoices found for this client.</p>
                  ) : (
                    <div className="invoice-table">
                      <div className="invoice-row header">
                        <span>ID</span>
                        <span>Invoice date</span>
                        <span>Due date</span>
                        <span>Total</span>
                        <span>Status</span>
                      </div>
                      {invoices.map(inv => (
                        <div key={inv.invoice_id} className="invoice-row">
                          <span>{inv.invoice_id}</span>
                          <span>{inv.invoice_date}</span>
                          <span>{inv.due_date}</span>
                          <span>₱{inv.total_amount.toFixed(2)}</span>
                          <span>{inv.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p>Select a client and press Manage to view invoices.</p>
              )}
            </div>
          </section>
        </main>
      )}

      {(error || message) && (
        <footer className={error ? 'toast error' : 'toast success'}>
          {error || message}
        </footer>
      )}
    </div>
  );
}

export default App;
