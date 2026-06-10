import { useEffect, useMemo, useRef, useState } from "react";
import { Show, useAuth } from "../auth";
import { fetchClients, fetchAllInvoices, createClient, updateClient, deleteClient, fetchInvoices } from "../api";
import AppShell from "../components/AppShell";
import { SEED_INVOICES } from "../data/mockInvoices";
import {
  formatClientId,
  formatCurrency,
  getAvatarClass,
  getDisplayName,
  getInitials,
  matchesClientSearch,
} from "../utils/formatters";

function emptyClientForm() {
  return {
    first_name: "",
    last_name: "",
    company_name: "",
    tin: "",
    email: "",
    phone: "",
    address: "",
  };
}

function getClientType(client) {
  return client.company_name?.trim() ? "Corporate" : "Individual";
}

function getClientStatus(client, invoiceClientIds) {
  return invoiceClientIds.has(client.customer_id) ? "Active" : "Inactive";
}

const CUSTOMER_TABS = [
  { id: "all", label: "All Clients" },
  { id: "Corporate", label: "Corporate" },
  { id: "Individual", label: "Individual" },
  { id: "Inactive", label: "Inactive" },
];

export default function ClientsPage() {
  const { isSignedIn, orgId, getToken } = useAuth();
  const [clients, setClients] = useState([]);
  const [organizationInvoices, setOrganizationInvoices] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientFormMode, setClientFormMode] = useState("create");
  const [clientForm, setClientForm] = useState(emptyClientForm());
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTargetClient, setDeleteTargetClient] = useState(null);
  const [activeTab, setActiveTab] = useState("all");
  const [invoiceTotals, setInvoiceTotals] = useState({});
  const refreshMessageTimer = useRef(null);

  useEffect(() => {
    if (!isSignedIn || !orgId) {
      setClients([]);
      setOrganizationInvoices([]);
      setSelectedClient(null);
      setInvoices([]);
      setDetailPanelOpen(false);
      setClientModalOpen(false);
      setClientForm(emptyClientForm());
      setSearchQuery("");
      setInvoiceTotals({});
      return;
    }
    loadClients();
  }, [isSignedIn, orgId]);

  useEffect(() => {
    return () => {
      if (refreshMessageTimer.current) {
        window.clearTimeout(refreshMessageTimer.current);
      }
    };
  }, []);

  const filteredClients = useMemo(() => {
    const invoiceClientIds = new Set(organizationInvoices.map((invoice) => invoice.customer_id));

    let visibleClients = clients;
    if (activeTab !== "all") {
      visibleClients = visibleClients.filter((client) => {
        if (activeTab === "Corporate") return getClientType(client) === "Corporate";
        if (activeTab === "Individual") return getClientType(client) === "Individual";
        if (activeTab === "Inactive") return getClientStatus(client, invoiceClientIds) === "Inactive";
        return true;
      });
    }

    if (!searchQuery.trim()) return visibleClients;
    return visibleClients.filter((client) => matchesClientSearch(client, searchQuery));
  }, [clients, organizationInvoices, searchQuery, activeTab]);

  const invoiceClientIds = useMemo(
    () => new Set(organizationInvoices.map((invoice) => invoice.customer_id)),
    [organizationInvoices],
  );

  const tabCounts = useMemo(() => {
    return {
      all: clients.length,
      Corporate: clients.filter((client) => getClientType(client) === "Corporate").length,
      Individual: clients.filter((client) => getClientType(client) === "Individual").length,
      Inactive: clients.filter((client) => getClientStatus(client, invoiceClientIds) === "Inactive").length,
    };
  }, [clients, invoiceClientIds]);

  async function loadClients() {
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const [clientData, invoiceData] = await Promise.all([
        fetchClients(token),
        fetchAllInvoices(token),
      ]);
      setClients(clientData);
      setOrganizationInvoices(invoiceData);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshClients() {
    await loadClients();
    setMessage("Client records refreshed");
  }

  useEffect(() => {
    if (message !== "Client records refreshed") return undefined;

    if (refreshMessageTimer.current) {
      window.clearTimeout(refreshMessageTimer.current);
    }

    refreshMessageTimer.current = window.setTimeout(() => {
      setMessage("");
      refreshMessageTimer.current = null;
    }, 3000);

    return () => {
      if (refreshMessageTimer.current) {
        window.clearTimeout(refreshMessageTimer.current);
      }
    };
  }, [message]);

  function openCreateClientModal() {
    setClientFormMode("create");
    setClientForm(emptyClientForm());
    setError("");
    setMessage("");
    setClientModalOpen(true);
  }

  function openEditClientModal(client) {
    if (!client) return;
    setClientFormMode("edit");
    setClientForm({
      first_name: client.first_name || "",
      last_name: client.last_name || "",
      company_name: client.company_name || "",
      tin: client.tin || "",
      email: client.email || "",
      phone: client.phone || "",
      address: client.address || "",
    });
    setSelectedClient(client);
    setError("");
    setMessage("");
    setClientModalOpen(true);
  }

  function closeClientModal() {
    setClientModalOpen(false);
    setClientForm(emptyClientForm());
  }

  function openDeleteConfirm(client) {
    if (!client) return;
    setDeleteTargetClient(client);
    setDeleteConfirmOpen(true);
  }

  function closeDeleteConfirm() {
    setDeleteConfirmOpen(false);
    setDeleteTargetClient(null);
  }

  function handleClientOverlayClick(event) {
    if (event.target === event.currentTarget) closeClientModal();
  }

  function updateClientField(field, value) {
    setClientForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSaveClient(event) {
    event.preventDefault();

    const payload = {
      first_name: clientForm.first_name.trim(),
      last_name: clientForm.last_name.trim(),
      company_name: clientForm.company_name.trim(),
      tin: clientForm.tin.trim(),
      email: clientForm.email.trim(),
      phone: clientForm.phone.trim(),
      address: clientForm.address.trim(),
    };

    if (!payload.first_name || !payload.last_name || !payload.tin || !payload.email || !payload.phone || !payload.address) {
      setError("Fill in all required client fields");
      return;
    }

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const savedClient = clientFormMode === "edit" && selectedClient
        ? await updateClient(token, selectedClient.customer_id, payload)
        : await createClient(token, payload);

      setError("");
      setMessage(clientFormMode === "edit" ? "Client updated successfully" : "Client created successfully");
      closeClientModal();
      setSelectedClient(savedClient);
      setDetailPanelOpen(true);
      await loadClients();
    } catch (err) {
      setError(err.message);
      setMessage("");
    }
  }

  async function handleDeleteClient(client = selectedClient) {
    if (!client) return;

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      await deleteClient(token, client.customer_id);
      setError("");
      setMessage("Client removed successfully");
      if (selectedClient?.customer_id === client.customer_id) {
        closePanel();
      }
      await loadClients();
    } catch (err) {
      setError(err.message);
      setMessage("");
    }
  }

  async function confirmDeleteClient() {
    if (!deleteTargetClient) return;
    await handleDeleteClient(deleteTargetClient);
    closeDeleteConfirm();
  }

  async function handleManage(client) {
    setSelectedClient(client);
    setDetailPanelOpen(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const invoiceData = await fetchInvoices(token, client.customer_id);
      setInvoices(invoiceData);
      const total = invoiceData.reduce((sum, inv) => sum + inv.total_amount, 0);
      setInvoiceTotals((prev) => ({ ...prev, [client.customer_id]: total }));
      setError("");
    } catch (err) {
      setError(err.message);
      setInvoices([]);
    }
  }

  function closePanel() {
    setDetailPanelOpen(false);
    setSelectedClient(null);
    setInvoices([]);
  }

  function closeModal() {
    closeClientModal();
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  const hasSelectedClient = Boolean(selectedClient);

  const topbarActions = (
    <div className="topbar-hint">Client records</div>
  );

  return (
    <AppShell
      breadcrumb="Clients"
      topbarActions={topbarActions}
      clientCount={clients.length}
      invoiceCount={organizationInvoices.length}
      error={error}
      message={message}
    >
      <div className="tab-bar">
        {CUSTOMER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab${activeTab === tab.id ? " active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            <span className="tab-count">{tabCounts[tab.id]}</span>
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
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <button type="button" className="filter-btn">
              <i className="ti ti-adjustments-horizontal" style={{ fontSize: 14 }} /> Filter
            </button>
            <div className="table-actions">
              <Show when={(has) => has({ role: "org:admin" })}>
                <button type="button" className="btn btn-ghost" onClick={refreshClients}>
                  <i className="ti ti-refresh" /> Refresh
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateClientModal}>
                  <i className="ti ti-plus" /> Add Client
                </button>
              </Show>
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
                      {clients.length === 0 ? "No clients added yet." : "No clients match your search."}
                    </td>
                  </tr>
                ) : (
                  filteredClients.map((client) => {
                    const isSelected = selectedClient?.customer_id === client.customer_id;
                    const total = invoiceTotals[client.customer_id];
                    return (
                      <tr
                        key={client.customer_id}
                        className={isSelected ? "selected" : ""}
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
                        <td><span className={`badge ${getClientType(client) === "Corporate" ? "badge-corp" : "badge-ind"}`}>{getClientType(client)}</span></td>
                        <td style={{ color: "var(--color-text-secondary)" }}>Customer</td>
                        <td style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>{client.email}</td>
                        <td className="amount-cell">{total != null ? formatCurrency(total) : "—"}</td>
                        <td><span className={`badge ${getClientStatus(client, invoiceClientIds) === "Active" ? "badge-active" : "badge-inactive"}`}>{getClientStatus(client, invoiceClientIds)}</span></td>
                        <td>
                          <div className="action-dots">
                            <button type="button" className="action-btn" title="Invoice History" onClick={(event) => {
                              stopPropagation(event);
                              handleManage(client);
                            }}>
                              <i className="ti ti-clock-history" />
                            </button>
                            <button type="button" className="action-btn" title="Edit" onClick={(event) => {
                              stopPropagation(event);
                              openEditClientModal(client);
                            }}>
                              <i className="ti ti-edit" />
                            </button>
                            <button type="button" className="action-btn" title="Delete" onClick={(event) => {
                              stopPropagation(event);
                              openDeleteConfirm(client);
                            }}>
                              <i className="ti ti-trash" />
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

      <div className={`detail-panel${detailPanelOpen && selectedClient ? " open" : ""}`}>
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
              <div className="panel-type">{formatClientId(selectedClient.customer_id)}</div>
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
                        : "—"}
                    </div>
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
                    {invoices.map((inv) => (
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
              <button type="button" className="panel-btn" onClick={() => openDeleteConfirm(selectedClient)}>
                <i className="ti ti-trash" /> Delete Client
              </button>
              <button type="button" className="panel-btn panel-btn-primary" onClick={() => openEditClientModal(selectedClient)}>
                <i className="ti ti-edit" /> Edit Client
              </button>
            </div>
          </>
        )}
      </div>

      <div className={`modal-overlay${deleteConfirmOpen ? " open" : ""}`} onClick={(event) => {
        if (event.target === event.currentTarget) closeDeleteConfirm();
      }}>
        <div className="modal modal-confirm">
          <div className="modal-header">
            <h2>Delete Client</h2>
            <button type="button" className="panel-close" onClick={closeDeleteConfirm}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body">
            <div className="confirm-copy">
              {deleteTargetClient
                ? `Delete ${getDisplayName(deleteTargetClient)} from this organization? This cannot be undone.`
                : "Delete this client from the organization? This cannot be undone."}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={closeDeleteConfirm}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={confirmDeleteClient}>
              <i className="ti ti-trash" /> Delete Client
            </button>
          </div>
        </div>
      </div>

      <div className={`modal-overlay${clientModalOpen ? " open" : ""}`} onClick={handleClientOverlayClick}>
        <div className="modal">
          <div className="modal-header">
            <h2>{clientFormMode === "edit" ? "Edit Client" : "Add Client"}</h2>
            <button type="button" className="panel-close" onClick={closeClientModal}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <form onSubmit={handleSaveClient}>
            <div className="modal-body">
              <div className="section-divider">Client Details</div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="first_name">First Name *</label>
                  <input
                    id="first_name"
                    type="text"
                    value={clientForm.first_name}
                    onChange={(e) => updateClientField("first_name", e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="last_name">Last Name *</label>
                  <input
                    id="last_name"
                    type="text"
                    value={clientForm.last_name}
                    onChange={(e) => updateClientField("last_name", e.target.value)}
                  />
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="company_name">Company Name</label>
                <input
                  id="company_name"
                  type="text"
                  value={clientForm.company_name}
                  onChange={(e) => updateClientField("company_name", e.target.value)}
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="tin">TIN *</label>
                  <input
                    id="tin"
                    type="text"
                    value={clientForm.tin}
                    onChange={(e) => updateClientField("tin", e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="email">Email *</label>
                  <input
                    id="email"
                    type="email"
                    value={clientForm.email}
                    onChange={(e) => updateClientField("email", e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="phone">Phone *</label>
                  <input
                    id="phone"
                    type="text"
                    value={clientForm.phone}
                    onChange={(e) => updateClientField("phone", e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="address">Address *</label>
                  <input
                    id="address"
                    type="text"
                    value={clientForm.address}
                    onChange={(e) => updateClientField("address", e.target.value)}
                  />
                </div>
              </div>
              {clientFormMode === "edit" && selectedClient && (
                <div className="form-group">
                  <label>Client ID</label>
                  <input type="text" value={formatClientId(selectedClient.customer_id)} disabled />
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={closeClientModal}>Cancel</button>
              <button type="submit" className="btn btn-primary">
                <i className="ti ti-check" /> {clientFormMode === "edit" ? "Save Changes" : "Create Client"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
