import { useEffect, useMemo, useState } from 'react';
import { loginUser, fetchClients, addClientById, fetchInvoices } from './api';

const AVATAR_CLASSES = ['av-blue', 'av-teal', 'av-amber', 'av-coral', 'av-purple'];

function getDisplayName(client) {
  return client.company_name || `${client.first_name} ${client.last_name}`;
}

function getInitials(client) {
  const name = getDisplayName(client);
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getAvatarClass(customerId) {
  return AVATAR_CLASSES[customerId % AVATAR_CLASSES.length];
}

function formatClientId(customerId) {
  return `CLT-${String(customerId).padStart(4, '0')}`;
}

function formatCurrency(amount) {
  return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function getUserInitials(name) {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function matchesSearch(client, query) {
  const q = query.toLowerCase();
  const haystack = [
    getDisplayName(client),
    client.email,
    client.tin,
    String(client.customer_id),
    client.company_name,
    client.first_name,
    client.last_name
  ].join(' ').toLowerCase();
  return haystack.includes(q);
}

const CUSTOMER_TABS = [
  { id: 'all', label: 'All Clients' },
  { id: 'Corporate', label: 'Corporate' },
  { id: 'Individual', label: 'Individual' },
  { id: 'Inactive', label: 'Inactive' }
];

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
  const [searchQuery, setSearchQuery] = useState('');
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [invoiceTotals, setInvoiceTotals] = useState({});

  useEffect(() => {
    if (token) {
      loadClients();
    }
  }, [token]);

  const filteredClients = useMemo(() => {
    if (!searchQuery.trim()) return clients;
    return clients.filter(client => matchesSearch(client, searchQuery));
  }, [clients, searchQuery]);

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

  async function handleAddClient(event) {
    event.preventDefault();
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
      setModalOpen(false);
      loadClients();
    } catch (err) {
      setError(err.message);
      setMessage('');
    }
  }

  async function handleManage(client) {
    setSelectedClient(client);
    setDetailPanelOpen(true);
    try {
      const invoiceData = await fetchInvoices(token, client.customer_id);
      setInvoices(invoiceData);
      const total = invoiceData.reduce((sum, inv) => sum + inv.total_amount, 0);
      setInvoiceTotals(prev => ({ ...prev, [client.customer_id]: total }));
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
    setDetailPanelOpen(false);
    setModalOpen(false);
    setSearchQuery('');
    setInvoiceTotals({});
    setError('');
    setMessage('Logged out successfully');
  }

  function closePanel() {
    setDetailPanelOpen(false);
    setSelectedClient(null);
    setInvoices([]);
  }

  function closeModal() {
    setModalOpen(false);
    setCustomerId('');
  }

  function handleModalOverlayClick(event) {
    if (event.target === event.currentTarget) {
      closeModal();
    }
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  if (!token) {
    return (
      <>
        <div className="login-page">
          <div className="login-card">
            <div className="logo-mark">
              <div className="logo-icon"><i className="ti ti-receipt-2" /></div>
              <div>
                <div className="logo-text">Asceoft</div>
                <div className="logo-sub">Invoicing</div>
              </div>
            </div>
            <h2>Sign in</h2>
            <form className="login-form" onSubmit={handleLogin}>
              <div className="form-group">
                <label htmlFor="username">Username</label>
                <input
                  id="username"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                Sign in
              </button>
            </form>
          </div>
        </div>
        {(error || message) && (
          <footer className={error ? 'toast error' : 'toast success'}>
            {error || message}
          </footer>
        )}
      </>
    );
  }

  return (
    <div className="app-root">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-mark">
            <div className="logo-icon"><i className="ti ti-receipt-2" /></div>
            <div>
              <div className="logo-text">Asceoft</div>
              <div className="logo-sub">Invoicing</div>
            </div>
          </div>
        </div>
        <nav className="nav-section">
          <div className="nav-label nav-label-spaced">Menu</div>
          <button type="button" className="nav-item active">
            <i className="ti ti-users" /> <span>Clients</span>
            <span className="nav-badge">{clients.length}</span>
          </button>
          <button type="button" className="nav-item">
            <i className="ti ti-file-invoice" /> <span>Invoices</span>
            <span className="nav-badge"></span>
          </button>
          <button type="button" className="nav-item"><i className="ti ti-credit-card" /> <span>Payments</span></button>
          <button type="button" className="nav-item"><i className="ti ti-package" /> <span>Inventory</span></button>
          <div className="nav-label nav-label-spaced">System</div>
          <button type="button" className="nav-item"><i className="ti ti-settings" /> <span>Settings</span></button>
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="user-chip" onClick={handleLogout} title="Logout">
            <div className="avatar">{getUserInitials(user?.name)}</div>
            <div className="user-info">
              <div className="user-name">{user?.name || 'Admin User'}</div>
              <div className="user-role">Admin</div>
            </div>
            <i className="ti ti-dots-vertical" style={{ fontSize: 15, color: '#999' }} />
          </button>
        </div>
      </aside>

      <div className="main-wrap">
        <div className="topbar">
          <div className="breadcrumb">
            <i className="ti ti-home" style={{ fontSize: 13 }} />
            <i className="ti ti-chevron-right" style={{ fontSize: 11 }} />
            <span>Clients</span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
              <i className="ti ti-plus" /> Add Client
            </button>
          </div>
        </div>

        <div className="tab-bar">
          {CUSTOMER_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              className={`tab${activeTab === tab.id ? ' active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <span className="tab-count">{tab.id === 'all' ? clients.length : tab.count}</span>
            </button>
          ))}
        </div>

        <div className="content">
          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-label">Total Clients</div>
              <div className="stat-value">{clients.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Active</div>
              <div className="stat-value">{clients.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Outstanding</div>
              <div className="stat-value">-</div>
            </div>
          </div>

          <div className="table-card">
            <div className="table-header">
              <div className="table-title">Client Records</div>
              <div className="search-box">
                <i className="ti ti-search" />
                <input
                  type="text"
                  placeholder="Search name, TIN, email..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
              <button type="button" className="filter-btn">
                <i className="ti ti-adjustments-horizontal" style={{ fontSize: 14 }} /> Filter
              </button>
              <div className="table-actions">
                <button type="button" className="action-btn" title="Refresh" onClick={loadClients}>
                  <i className="ti ti-refresh" />
                </button>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 36, paddingRight: 0 }}>
                      <input type="checkbox" style={{ width: 14, height: 14 }} onClick={stopPropagation} readOnly />
                    </th>
                    <th>Client</th>
                    <th>Type</th>
                    <th>Role</th>
                    <th>Contact</th>
                    <th>Total Billed</th>
                    <th>Status</th>
                    <th style={{ width: 90 }} />
                  </tr>
                </thead>
                <tbody>
                  {filteredClients.length === 0 ? (
                    <tr className="empty-row">
                      <td colSpan={8}>
                        {clients.length === 0 ? 'No clients added yet.' : 'No clients match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map(client => {
                      const isSelected = selectedClient?.customer_id === client.customer_id;
                      const total = invoiceTotals[client.customer_id];
                      return (
                        <tr
                          key={client.customer_id}
                          className={isSelected ? 'selected' : ''}
                          onClick={() => handleManage(client)}
                        >
                          <td style={{ paddingRight: 0 }}>
                            <input type="checkbox" style={{ width: 14, height: 14 }} onClick={stopPropagation} readOnly />
                          </td>
                          <td>
                            <div className="client-cell">
                              <div className={`client-avatar ${getAvatarClass(client.customer_id)}`}>
                                {getInitials(client)}
                              </div>
                              <div>
                                <div className="client-name">{getDisplayName(client)}</div>
                                <div className="client-id">{formatClientId(client.customer_id)}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="badge badge-corp">Corporate</span>
                          </td>
                          <td style={{ color: 'var(--color-text-secondary)' }}>Customer</td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: 12 }}>{client.email}</td>
                          <td className="amount-cell">
                            {total != null ? formatCurrency(total) : '—'}
                          </td>
                          <td><span className="badge badge-active">Active</span></td>
                          <td>
                            <div className="action-dots">
                              <button type="button" className="action-btn" title="Invoice History" onClick={stopPropagation}>
                                <i className="ti ti-clock-history" />
                              </button>
                              <button type="button" className="action-btn" title="Edit" onClick={stopPropagation}>
                                <i className="ti ti-edit" />
                              </button>
                              <button type="button" className="action-btn" title="More" onClick={stopPropagation}>
                                <i className="ti ti-dots-vertical" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span className="footer-meta">
                Showing <b>{filteredClients.length}</b> of {clients.length} clients
              </span>
              <div className="page-nav">
                <button type="button" className="page-btn"><i className="ti ti-chevron-left" style={{ fontSize: 13 }} /></button>
                <button type="button" className="page-btn active">1</button>
                <button type="button" className="page-btn">2</button>
                <button type="button" className="page-btn">3</button>
                <button type="button" className="page-btn"><i className="ti ti-chevron-right" style={{ fontSize: 13 }} /></button>
              </div>
            </div>
          </div>
        </div>

        <div className={`detail-panel${detailPanelOpen && selectedClient ? ' open' : ''}`}>
          <div className="panel-header">
            <div className="panel-title">Client Details</div>
            <button type="button" className="panel-close" onClick={closePanel}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          {selectedClient && (
            <>
              <div className="panel-body">
                <div className={`client-avatar ${getAvatarClass(selectedClient.customer_id)} panel-avatar`}>
                  {getInitials(selectedClient)}
                </div>
                <div className="panel-name">{getDisplayName(selectedClient)}</div>
                <div className="panel-type">
                  {formatClientId(selectedClient.customer_id)}
                </div>
                <div className="panel-section">
                  <div className="panel-section-label">Contact</div>
                  <div className="panel-row">
                    <i className="ti ti-mail" />
                    <div>
                      <div className="panel-row-label">Email</div>
                      <div className="panel-row-val">{selectedClient.email}</div>
                    </div>
                  </div>
                  <div className="panel-row">
                    <i className="ti ti-phone" />
                    <div>
                      <div className="panel-row-label">Phone</div>
                      <div className="panel-row-val">{selectedClient.phone}</div>
                    </div>
                  </div>
                  <div className="panel-row">
                    <i className="ti ti-briefcase" />
                    <div>
                      <div className="panel-row-label">Role</div>
                      <div className="panel-row-val">Customer</div>
                    </div>
                  </div>
                  <div className="panel-row">
                    <i className="ti ti-circle-check" />
                    <div>
                      <div className="panel-row-label">Status</div>
                      <div className="panel-row-val">Active</div>
                    </div>
                  </div>
                </div>
                <div className="panel-section">
                  <div className="panel-section-label">Billing</div>
                  <div className="panel-row">
                    <i className="ti ti-receipt-2" />
                    <div>
                      <div className="panel-row-label">Total Billed</div>
                      <div className="panel-row-val">
                        {invoiceTotals[selectedClient.customer_id] != null
                          ? formatCurrency(invoiceTotals[selectedClient.customer_id])
                          : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="panel-row">
                    <i className="ti ti-map-pin" />
                    <div>
                      <div className="panel-row-label">Billing Address</div>
                      <div className="panel-row-val">{selectedClient.address || '— not set —'}</div>
                    </div>
                  </div>
                  <div className="panel-row">
                    <i className="ti ti-id-badge-2" />
                    <div>
                      <div className="panel-row-label">TIN</div>
                      <div className="panel-row-val">{selectedClient.tin || '— not set —'}</div>
                    </div>
                  </div>
                </div>
                <div className="panel-section">
                  <div className="panel-section-label">Invoices</div>
                  {invoices.length === 0 ? (
                    <div className="invoice-panel-empty">No invoices found for this client.</div>
                  ) : (
                    <div className="invoice-panel-table">
                      <div className="invoice-panel-row header">
                        <span>ID</span>
                        <span>Total</span>
                        <span>Date</span>
                        <span>Status</span>
                      </div>
                      {invoices.map(inv => (
                        <div key={inv.invoice_id} className="invoice-panel-row">
                          <span>{inv.invoice_id}</span>
                          <span>{formatCurrency(inv.total_amount)}</span>
                          <span>{inv.invoice_date}</span>
                          <span>{inv.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="panel-actions">
                <button type="button" className="panel-btn panel-btn-primary">
                  <i className="ti ti-edit" /> Edit Client
                </button>
                <button type="button" className="panel-btn">
                  <i className="ti ti-users" /> Manage Contacts
                </button>
                <button type="button" className="panel-btn">
                  <i className="ti ti-clock-history" /> View History
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div
        className={`modal-overlay${modalOpen ? ' open' : ''}`}
        onClick={handleModalOverlayClick}
      >
        <div className="modal">
          <div className="modal-header">
            <h2>Add Client</h2>
            <button type="button" className="panel-close" onClick={closeModal}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <form onSubmit={handleAddClient}>
            <div className="modal-body">
              <div className="section-divider">Link Existing Customer</div>
              <div className="form-group">
                <label htmlFor="customer_id">Customer ID *</label>
                <input
                  id="customer_id"
                  type="number"
                  placeholder="e.g. 102"
                  value={customerId}
                  onChange={e => setCustomerId(e.target.value)}
                />
              </div>
              <p className="modal-hint">
                Enter an existing customer ID from the system to add them to your client list.
              </p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={closeModal}>Cancel</button>
              <button type="submit" className="btn btn-primary">
                <i className="ti ti-check" /> Add Client
              </button>
            </div>
          </form>
        </div>
      </div>

      {(error || message) && (
        <footer className={error ? 'toast error' : 'toast success'}>
          {error || message}
        </footer>
      )}
    </div>
  );
}

export default App;
