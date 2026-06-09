import { useEffect, useMemo, useState } from "react";
import { Show, useAuth } from "@clerk/react";
import { fetchClients, addClientById, fetchInvoices } from "../api";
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

const CUSTOMER_TABS = [
  { id: "all", label: "All Clients" },
  { id: "Corporate", label: "Corporate" },
  { id: "Individual", label: "Individual" },
  { id: "Inactive", label: "Inactive" },
];

export default function ClientsPage() {
  const { isSignedIn, orgId, getToken } = useAuth();
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  const [invoiceTotals, setInvoiceTotals] = useState({});

  useEffect(() => {
    if (!isSignedIn || !orgId) {
      setClients([]);
      setSelectedClient(null);
      setInvoices([]);
      setDetailPanelOpen(false);
      setModalOpen(false);
      setSearchQuery("");
      setInvoiceTotals({});
      return;
    }
    loadClients();
  }, [isSignedIn, orgId]);

  const filteredClients = useMemo(() => {
    if (!searchQuery.trim()) return clients;
    return clients.filter((client) => matchesClientSearch(client, searchQuery));
  }, [clients, searchQuery]);

  async function loadClients() {
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const clientData = await fetchClients(token);
      setClients(clientData);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddClient(event) {
    event.preventDefault();
    const id = Number(customerId);
    if (!id) {
      setError("Enter a valid customer_id");
      return;
    }
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      await addClientById(token, id);
      setCustomerId("");
      setError("");
      setMessage("Client added successfully");
      setModalOpen(false);
      loadClients();
    } catch (err) {
      setError(err.message);
      setMessage("");
    }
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
    setModalOpen(false);
    setCustomerId("");
  }

  function handleModalOverlayClick(event) {
    if (event.target === event.currentTarget) closeModal();
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  const topbarActions = (
    <Show
      when={(has) => has({ role: "org:admin" })}
      fallback={<div className="topbar-hint">View Only</div>}
    >
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => setModalOpen(true)}
      >
        <i className="ti ti-plus" /> Add Client
      </button>
    </Show>
  );

  return (
    <AppShell
      breadcrumb="Clients"
      topbarActions={topbarActions}
      clientCount={clients.length}
      invoiceCount={SEED_INVOICES.length}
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
            <span className="tab-count">
              {tab.id === "all" ? clients.length : tab.count}
            </span>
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
                        <td><span className="badge badge-corp">Corporate</span></td>
                        <td style={{ color: "var(--color-text-secondary)" }}>Customer</td>
                        <td style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>{client.email}</td>
                        <td className="amount-cell">{total != null ? formatCurrency(total) : "—"}</td>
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
              <button type="button" className="panel-btn panel-btn-primary">
                <i className="ti ti-edit" /> Edit Client
              </button>
            </div>
          </>
        )}
      </div>

      <div className={`modal-overlay${modalOpen ? " open" : ""}`} onClick={handleModalOverlayClick}>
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
                  onChange={(e) => setCustomerId(e.target.value)}
                />
              </div>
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
    </AppShell>
  );
}
