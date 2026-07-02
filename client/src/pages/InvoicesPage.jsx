import { useEffect, useMemo, useRef, useState } from "react";
import { Show, useAuth } from "../auth";
import { fetchClients, fetchAllInvoices, createInvoice, updateInvoice, deleteInvoice } from "../api";
import AppShell from "../components/AppShell";
import { REMINDER_TEMPLATE, SEED_INVOICES } from "../data/mockInvoices";
import {
  addDaysISO,
  emptyLineItem,
  formatCurrency,
  formatInvoiceId,
  getDisplayName,
  lineSubtotal,
  matchesInvoiceSearch,
  todayISO,
} from "../utils/formatters";

function statusBadgeClass(status) {
  if (status === "Paid") return "badge-paid";
  if (status === "Overdue") return "badge-overdue";
  if (status === "Pending") return "badge-pending";
  return "badge-ind";
}

export default function InvoicesPage() {
  const { isSignedIn, orgId, getToken } = useAuth();
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [reminderInvoice, setReminderInvoice] = useState(null);
  const [pdfLoadingId, setPdfLoadingId] = useState(null);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(30));
  const [lineItems, setLineItems] = useState([emptyLineItem()]);

  // Details Modal States
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState(null);
  const [invoiceStatus, setInvoiceStatus] = useState("Pending");
  const refreshMessageTimer = useRef(null);

  useEffect(() => {
    if (!isSignedIn || !orgId) {
      setClients([]);
      setInvoices([]);
      return;
    }
    loadData();
  }, [isSignedIn, orgId]);

  useEffect(() => {
    return () => {
      if (refreshMessageTimer.current) {
        window.clearTimeout(refreshMessageTimer.current);
      }
    };
  }, []);

  const filteredInvoices = useMemo(() => {
    if (!searchQuery.trim()) return invoices;
    return invoices.filter((inv) => matchesInvoiceSearch(inv, searchQuery));
  }, [invoices, searchQuery]);

  const pendingCount = useMemo(
    () => invoices.filter((inv) => inv.status === "Pending").length,
    [invoices],
  );

  const outstandingTotal = useMemo(
    () =>
      invoices
        .filter((inv) => inv.status === "Pending" || inv.status === "Overdue")
        .reduce((sum, inv) => sum + inv.total_amount, 0),
    [invoices],
  );

  const invoiceTotal = useMemo(
    () =>
      lineItems.reduce(
        (sum, item) => sum + lineSubtotal(item.quantity, item.unit_price),
        0,
      ),
    [lineItems],
  );

  async function loadData() {
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const [clientData, invoiceData] = await Promise.all([
        fetchClients(token),
        fetchAllInvoices(token),
      ]);
      setClients(clientData);
      setInvoices(invoiceData);

      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshInvoices() {
    await loadData();
    setMessage("Invoice records refreshed");
  }

  useEffect(() => {
    if (message !== "Invoice records refreshed") return undefined;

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

  function resetCreateForm() {
    setSelectedClientId("");
    setInvoiceDate(todayISO());
    setDueDate(addDaysISO(30));
    setLineItems([emptyLineItem()]);
    setInvoiceStatus("Pending");
    setEditingInvoiceId(null);
  }

  function openCreateModal() {
    resetCreateForm();
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    resetCreateForm();
  }

  function handleModalOverlayClick(event) {
    if (event.target === event.currentTarget) closeModal();
  }

  function handleReminderOverlayClick(event) {
    if (event.target === event.currentTarget) {
      setReminderModalOpen(false);
      setReminderInvoice(null);
    }
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  function updateLineItem(index, field, value) {
    setLineItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    );
  }

  function addLineItem() {
    setLineItems((prev) => [...prev, emptyLineItem()]);
  }

  function removeLineItem(index) {
    setLineItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  function validateInvoiceDates() {
    if (!invoiceDate || !dueDate) {
      setError("Invoice date and due date are required");
      return false;
    }

    if (dueDate < invoiceDate) {
      setError("Due date cannot be earlier than the invoice date");
      return false;
    }

    return true;
  }

  function getEffectiveInvoiceStatus(baseStatus) {
    if (baseStatus === "Paid") return "Paid";
    return dueDate && dueDate < todayISO() ? "Overdue" : baseStatus;
  }

  async function handleCreateInvoice(event) {
    event.preventDefault();
    const client = clients.find((c) => String(c.customer_id) === selectedClientId);
    if (!client) {
      setError("Select a client");
      return;
    }

    if (!validateInvoiceDates()) return;

    const validItems = lineItems
      .map((item) => ({
        description: item.description.trim(),
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
        subtotal: lineSubtotal(item.quantity, item.unit_price),
      }))
      .filter((item) => item.description && item.quantity > 0 && item.unit_price > 0);

    if (validItems.length === 0) {
      setError("Add at least one line item with description, quantity, and unit price");
      return;
    }

    const total = validItems.reduce((sum, item) => sum + item.subtotal, 0);

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const payload = {
        customer_id: client.customer_id,
        invoice_date: invoiceDate,
        due_date: dueDate,
        total_amount: total,
        status: editingInvoiceId ? getEffectiveInvoiceStatus(invoiceStatus) : getEffectiveInvoiceStatus("Pending"),
        items: validItems
      };

      if (editingInvoiceId) {
        const updated = await updateInvoice(token, editingInvoiceId, payload);
        setInvoices((prev) => prev.map(inv => inv.invoice_id === editingInvoiceId ? updated : inv));
        // If the details modal is showing the same invoice, update it as well
        if (selectedInvoice && selectedInvoice.invoice_id === editingInvoiceId) {
          setSelectedInvoice(updated);
        }
        setMessage("Invoice updated successfully");
      } else {
        const created = await createInvoice(token, payload);
        setInvoices((prev) => [created, ...prev]);
        setMessage("Invoice created successfully");
      }

      setError("");
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleGeneratePdf(invoice) {
    setPdfLoadingId(invoice.invoice_id);
    setError("");
    await new Promise((resolve) => setTimeout(resolve, 300));
    setPdfLoadingId(null);
    setMessage(`PDF generated for ${formatInvoiceId(invoice.invoice_id)}`);
  }

  function openReminderModal(invoice) {
    setReminderInvoice(invoice);
    setReminderModalOpen(true);
  }

  function handleSendReminder() {
    if (!reminderInvoice) return;
    setReminderModalOpen(false);
    setMessage(`Reminder sent to ${reminderInvoice.client_email}`);
    setReminderInvoice(null);
  }

  function openDetailsModal(invoice) {
    setSelectedInvoice(invoice);
    setDetailsModalOpen(true);
  }

  function closeDetailsModal() {
    setSelectedInvoice(null);
    setDetailsModalOpen(false);
  }

  function openEditModal(invoice) {
    if (!invoice) return;

    setSelectedClientId(String(invoice.customer_id ?? invoice.client_id ?? ""));
    setInvoiceDate(invoice.invoice_date);
    setDueDate(invoice.due_date);
    setInvoiceStatus(invoice.status);
    setEditingInvoiceId(invoice.invoice_id);

    const itemsCopy = (invoice.items || []).map((item) => ({
      description: item.description || "",
      quantity: item.quantity,
      unit_price: item.unit_price,
    }));
    setLineItems(itemsCopy.length > 0 ? itemsCopy : [emptyLineItem()]);

    setDetailsModalOpen(false);
    setModalOpen(true);
  }

  function handleEditClick() {
    openEditModal(selectedInvoice);
  }

  async function handleDeleteInvoice(invoice) {
    if (!invoice) return;
    if (!window.confirm(`Delete ${formatInvoiceId(invoice.invoice_id)}?`)) return;

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      await deleteInvoice(token, invoice.invoice_id);
      setInvoices((prev) => prev.filter((entry) => entry.invoice_id !== invoice.invoice_id));
      if (selectedInvoice?.invoice_id === invoice.invoice_id) {
        closeDetailsModal();
      }
      setMessage("Invoice deleted successfully");
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  const topbarActions = (
    <div className="topbar-hint">Invoice records</div>
  );

  const reminderText = reminderInvoice
    ? REMINDER_TEMPLATE({
      invoiceLabel: formatInvoiceId(reminderInvoice.invoice_id),
      amountLabel: formatCurrency(reminderInvoice.total_amount),
      due_date: reminderInvoice.due_date,
    })
    : "";

  return (
    <AppShell
      breadcrumb="Invoices"
      topbarActions={topbarActions}
      clientCount={clients.length}
      invoiceCount={invoices.length}
      error={error}
      message={message}
      setError={setError}
      setMessage={setMessage}
    >
      <div className="content">
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-label">Total Invoices</div>
            <div className="stat-value">{invoices.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Pending</div>
            <div className="stat-value">{pendingCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Outstanding</div>
            <div className="stat-value">{formatCurrency(outstandingTotal)}</div>
          </div>
        </div>

        <div className="table-card">
          <div className="table-header">
            <div className="table-title">Recent Invoices</div>
            <div className="search-box">
              <i className="ti ti-search" />
              <input
                type="text"
                placeholder="Search invoice, client, status..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <button type="button" className="filter-btn">
              <i className="ti ti-adjustments-horizontal" style={{ fontSize: 14 }} /> Filter
            </button>
            <div className="table-actions">
              <Show when={(has) => has({ role: "org:admin" })}>
                <button type="button" className="btn btn-ghost" onClick={refreshInvoices}>
                  <i className="ti ti-refresh" /> Refresh
                </button>
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <i className="ti ti-plus" /> Create Invoice
                </button>
              </Show>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Client</th>
                  <th>Date</th>
                  <th>Due</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th style={{ width: 100 }} />
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr className="empty-row">
                    <td colSpan={7}>No invoices match your search.</td>
                  </tr>
                ) : (
                  filteredInvoices.map((invoice) => (
                    <tr key={invoice.invoice_id} onClick={() => openDetailsModal(invoice)}>
                      <td>
                        <div className="client-cell">
                          <div>
                            <div className="client-name">{formatInvoiceId(invoice.invoice_id)}</div>
                            <div className="client-id">{invoice.invoice_date}</div>
                          </div>
                        </div>
                      </td>
                      <td>{invoice.client_name}</td>
                      <td>{invoice.invoice_date}</td>
                      <td>{invoice.due_date}</td>
                      <td className="amount-cell">{formatCurrency(invoice.total_amount)}</td>
                      <td>
                        <span className={`badge ${statusBadgeClass(invoice.status)}`}>
                          {invoice.status}
                        </span>
                      </td>
                      <td>
                        <Show when={(has) => has({ role: "org:admin" })}>
                          <div className="action-dots">
                            <button
                              type="button"
                              className="action-btn"
                              title="Edit Invoice"
                              onClick={(e) => {
                                stopPropagation(e);
                                openEditModal(invoice);
                              }}
                            >
                              <i className="ti ti-edit" />
                            </button>
                            <button
                              type="button"
                              className="action-btn"
                              title="Delete Invoice"
                              onClick={(e) => {
                                stopPropagation(e);
                                handleDeleteInvoice(invoice);
                              }}
                            >
                              <i className="ti ti-trash" />
                            </button>
                            <button
                              type="button"
                              className="action-btn"
                              title="Generate PDF"
                              disabled={pdfLoadingId === invoice.invoice_id}
                              onClick={(e) => {
                                stopPropagation(e);
                                handleGeneratePdf(invoice);
                              }}
                            >
                              <i className={pdfLoadingId === invoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} />
                            </button>
                            <button
                              type="button"
                              className="action-btn"
                              title="Send Manual Reminder"
                              onClick={(e) => {
                                stopPropagation(e);
                                openReminderModal(invoice);
                              }}
                            >
                              <i className="ti ti-mail-forward" />
                            </button>
                          </div>
                        </Show>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span className="footer-meta">
              Showing <b>{filteredInvoices.length}</b> of {invoices.length} invoices
            </span>
          </div>
        </div>
      </div>

      {/* Invoice Details Modal Overlay */}
      <div
        className={`modal-overlay${detailsModalOpen && selectedInvoice ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeDetailsModal();
        }}
      >
        <div className="modal modal-wide">
          <div className="modal-header">
            <h2>Invoice Details — {selectedInvoice && formatInvoiceId(selectedInvoice.invoice_id)}</h2>
            <button type="button" className="panel-close" onClick={closeDetailsModal}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body">
            {selectedInvoice && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
                  <div>
                    <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                      Billed To
                    </div>
                    <div style={{ fontWeight: 600, fontSize: "15px", marginBottom: "2px" }}>
                      {selectedInvoice.client_name}
                    </div>
                    <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>
                      {selectedInvoice.client_email}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Invoice Date
                      </div>
                      <div style={{ fontWeight: 500 }}>{selectedInvoice.invoice_date}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Due Date
                      </div>
                      <div style={{ fontWeight: 500 }}>{selectedInvoice.due_date}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Status
                      </div>
                      <div>
                        <span className={`badge ${statusBadgeClass(selectedInvoice.status)}`}>
                          {selectedInvoice.status}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Total Amount
                      </div>
                      <div style={{ fontWeight: 600, color: "var(--color-text-primary)" }}>
                        {formatCurrency(selectedInvoice.total_amount)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="section-divider" style={{ marginTop: "12px" }}>Items Breakdown</div>
                <div className="line-items-table-wrap">
                  <table className="line-items-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: "left" }}>Description</th>
                        <th style={{ textAlign: "center", width: "80px" }}>Qty</th>
                        <th style={{ textAlign: "right", width: "120px" }}>Unit Price</th>
                        <th style={{ textAlign: "right", width: "120px" }}>Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.items && selectedInvoice.items.length > 0 ? (
                        selectedInvoice.items.map((item, index) => (
                          <tr key={index} style={{ cursor: "default" }}>
                            <td style={{ textAlign: "left", padding: "10px" }}>{item.description}</td>
                            <td style={{ textAlign: "center", padding: "10px" }}>{item.quantity}</td>
                            <td style={{ textAlign: "right", padding: "10px" }} className="amount-cell">
                              {formatCurrency(item.unit_price)}
                            </td>
                            <td style={{ textAlign: "right", padding: "10px" }} className="amount-cell">
                              {formatCurrency(lineSubtotal(item.quantity, item.unit_price))}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} style={{ textAlign: "center", color: "var(--color-text-tertiary)", padding: "16px" }}>
                            No items specified.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
          <div className="modal-footer" style={{ background: "#fafaf8", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", gap: "8px" }}>
              {selectedInvoice && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title="Generate PDF"
                    disabled={pdfLoadingId === selectedInvoice.invoice_id}
                    onClick={() => {
                      handleGeneratePdf(selectedInvoice);
                    }}
                  >
                    <i className={pdfLoadingId === selectedInvoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} /> PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title="Send Manual Reminder"
                    onClick={() => {
                      openReminderModal(selectedInvoice);
                    }}
                  >
                    <i className="ti ti-mail-forward" /> Send Reminder
                  </button>
                </>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="button" className="btn btn-ghost" onClick={closeDetailsModal}>
                Close
              </button>
              <Show when={(has) => has({ role: "org:admin" })}>
                <button type="button" className="btn btn-primary" onClick={handleEditClick}>
                  <i className="ti ti-edit" /> Edit Invoice
                </button>
              </Show>
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Invoice Modal Overlay */}
      <div className={`modal-overlay${modalOpen ? " open" : ""}`} onClick={handleModalOverlayClick}>
        <div className="modal modal-wide">
          <div className="modal-header">
            <h2>{editingInvoiceId ? `Edit Invoice — ${formatInvoiceId(editingInvoiceId)}` : "Create Invoice"}</h2>
            <button type="button" className="panel-close" onClick={closeModal}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <form onSubmit={handleCreateInvoice}>
            <div className="modal-body">
              <div className="section-divider">Invoice Details</div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="invoice_client">Client *</label>
                  <select
                    id="invoice_client"
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    required
                  >
                    <option value="">Select client...</option>
                    {clients.map((client) => (
                      <option key={client.customer_id} value={client.customer_id}>
                        {getDisplayName(client)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="invoice_date">Invoice Date</label>
                  <input
                    id="invoice_date"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="due_date">Due Date</label>
                  <input
                    id="due_date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                {editingInvoiceId && (
                  <div className="form-group">
                    <label htmlFor="invoice_status">Status</label>
                    <select
                      id="invoice_status"
                      value={invoiceStatus}
                      onChange={(e) => setInvoiceStatus(e.target.value)}
                    >
                      <option value="Pending">Pending</option>
                      <option value="Paid">Paid</option>
                      <option value="Overdue">Overdue</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="section-divider">Line Items</div>
              <div className="line-items-table-wrap">
                <table className="line-items-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Qty</th>
                      <th>Unit Price</th>
                      <th>Subtotal</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((item, index) => (
                      <tr key={index} style={{ cursor: "default" }}>
                        <td>
                          <input
                            type="text"
                            placeholder="Item description"
                            value={item.description}
                            onChange={(e) => updateLineItem(index, "description", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.quantity}
                            onChange={(e) => updateLineItem(index, "quantity", e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unit_price}
                            onChange={(e) => updateLineItem(index, "unit_price", e.target.value)}
                          />
                        </td>
                        <td className="amount-cell">
                          {formatCurrency(lineSubtotal(item.quantity, item.unit_price))}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="action-btn"
                            title="Remove row"
                            onClick={() => removeLineItem(index)}
                          >
                            <i className="ti ti-trash" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="btn btn-ghost line-items-add" onClick={addLineItem}>
                <i className="ti ti-plus" /> Add line item
              </button>
            </div>
            <div className="modal-footer modal-footer-split">
              <div className="invoice-total-row">
                <span>Invoice Total</span>
                <strong className="amount-cell">{formatCurrency(invoiceTotal)}</strong>
              </div>
              <div className="modal-footer-actions">
                <button type="button" className="btn btn-ghost" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary">
                  <i className="ti ti-check" /> Save Invoice
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Reminder Modal Overlay */}
      <div
        className={`modal-overlay${reminderModalOpen ? " open" : ""}`}
        onClick={handleReminderOverlayClick}
      >
        <div className="modal">
          <div className="modal-header">
            <h2>Send Manual Reminder</h2>
            <button
              type="button"
              className="panel-close"
              onClick={() => {
                setReminderModalOpen(false);
                setReminderInvoice(null);
              }}
            >
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body">
            <p className="modal-hint">Preset message to {reminderInvoice?.client_email}</p>
            <div className="reminder-preview">{reminderText}</div>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setReminderModalOpen(false);
                setReminderInvoice(null);
              }}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSendReminder}>
              <i className="ti ti-mail" /> Send Reminder
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
