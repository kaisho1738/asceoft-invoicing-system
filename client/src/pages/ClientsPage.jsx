import { useEffect, useMemo, useRef, useState } from "react";
import { Show, useAuth } from "../auth";
import html2pdf from "html2pdf.js";
import {
  fetchClients,
  fetchAllInvoices,
  createClient,
  createInvoice,
  updateClient,
  deleteClient,
  fetchInvoices,
  fetchClientDocuments,
  uploadClientDocument,
  deleteClientDocument,
  updateClientDocumentStatus,
  fetchCompanyBranding,
  voidInvoice,
  writeOffClientInvoices,
  unarchiveClient,
  sendArchiveReminder,
} from "../api";
import { TEMPLATES, TemplateCard } from "../components/templates/InvoiceTemplates";
import AppShell from "../components/AppShell";
import {
  CLIENT_IMPORT_COLUMNS,
  CLIENT_IMPORT_SAMPLE,
  parseClientInvoiceCsv,
} from "../utils/clientCsvImport";
import {
  addDaysISO,
  formatClientId,
  formatCurrency,
  formatDisplayDate,
  getAvatarClass,
  getDisplayName,
  getInitials,
  matchesClientSearch,
  todayISO,
} from "../utils/formatters";

function emptyContactPerson() {
  return {
    id: crypto.randomUUID(),
    first_name: "",
    last_name: "",
    phone_number: "",
    email: "",
    is_primary: false,
    minimized: false,
  };
}

function emptyClientForm() {
  return {
    client_type: "",
    display_name: "",
    contact_persons: [emptyContactPerson()],
    billing_info: {
      tin: "",
      billing_address: "",
      email: "",
    },
  };
}

function getClientType(client) {
  if (client.client_type === "corporate") return "Corporate";
  if (client.client_type === "individual") return "Individual";
  return client.company_name?.trim() ? "Corporate" : "Individual";
}

function getClientStatus(client, allInvoices) {
  if (client.deleted_at) return "Archived";
  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
  const clientInvoices = allInvoices.filter((inv) => inv.client_id === client.customer_id);
  const hasCurrentInvoice = clientInvoices.some((inv) => inv.invoice_status !== "paid" && inv.invoice_status !== "written off");
  const hasRecentInvoice = clientInvoices.some(
    (inv) => new Date(inv.created_at || inv.invoice_date || inv.date) >= twoYearsAgo
  );
  return hasCurrentInvoice || hasRecentInvoice ? "Active" : "Inactive";
}

const DOCUMENT_STATUS_LABELS = {
  not_verified: "Not verified",
  verified: "Verified",
  pending: "Pending",
  rejected: "Rejected",
};

function getDocumentVerificationStatus(client, loadedDocuments) {
  const documentCount = loadedDocuments ? loadedDocuments.length : Number(client.document_count || 0);
  if (documentCount === 0) return "not_verified";
  if (client.verification_status) return client.verification_status;
  if (client.document_status === "approved") return "verified";
  if (client.document_status === "rejected") return "rejected";
  return "pending";
}

function getDocumentStatusLabel(status) {
  return DOCUMENT_STATUS_LABELS[status] || DOCUMENT_STATUS_LABELS.pending;
}

function getDocumentStatusBadgeClass(status) {
  if (status === "verified") return "badge-active";
  if (status === "rejected") return "badge-rejected";
  if (status === "not_verified") return "badge-inactive";
  return "badge-pending";
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeCompareText(value) {
  return normalizeText(value).replace(/\s+/g, " ");
}

function getPrimaryImportedContact(clientPayload) {
  return clientPayload.contact_persons?.find((contact) => contact.is_primary) || clientPayload.contact_persons?.[0] || {};
}

function buildClientComparisonSignature(clientPayload) {
  const primaryContact = getPrimaryImportedContact(clientPayload);
  return [
    normalizeCompareText(clientPayload.client_type),
    normalizeCompareText(clientPayload.display_name),
    normalizeCompareText(clientPayload.billing_info?.tin),
    normalizeCompareText(clientPayload.billing_info?.billing_address),
    normalizeCompareText(clientPayload.billing_info?.email),
    normalizeCompareText(primaryContact.email),
    normalizeCompareText(primaryContact.phone_number),
  ].filter(Boolean).join("|");
}

function buildExistingClientComparisonSignature(client) {
  const primaryContact = client.contact_persons?.find((contact) => contact.is_primary) || client.contact_persons?.[0] || {};
  return [
    normalizeCompareText(client.client_type),
    normalizeCompareText(client.display_name || client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()),
    normalizeCompareText(client.tin),
    normalizeCompareText(client.address),
    normalizeCompareText(client.email),
    normalizeCompareText(primaryContact.email),
    normalizeCompareText(primaryContact.phone_number),
  ].filter(Boolean).join("|");
}

function buildInvoiceComparisonSignature(invoicePayload) {
  const itemSignature = (invoicePayload.items || [])
    .map((item) => [
      normalizeCompareText(item.item_type),
      normalizeCompareText(item.description),
      String(item.quantity ?? ""),
      String(item.unit_price ?? ""),
      normalizeCompareText(item.frequency),
      String(item.rate ?? ""),
      String(item.total_number ?? ""),
      String(item.subtotal ?? ""),
    ].join("~"))
    .join("|");

  return [
    normalizeCompareText(invoicePayload.invoice_date),
    normalizeCompareText(invoicePayload.due_date),
    normalizeCompareText(invoicePayload.invoice_status),
    normalizeCompareText(invoicePayload.payment_status),
    String(Number(invoicePayload.total_amount || 0).toFixed(2)),
    itemSignature,
  ].join("||");
}

function buildExistingInvoiceComparisonSignature(invoice) {
  const itemSource = invoice.items || invoice.invoiceitems || [];
  const itemSignature = itemSource
    .map((item) => [
      normalizeCompareText(item.item_type),
      normalizeCompareText(item.description),
      String(item.quantity ?? ""),
      String(item.unit_price ?? ""),
      normalizeCompareText(item.frequency),
      String(item.rate ?? ""),
      String(item.total_number ?? ""),
      String(item.subtotal ?? ""),
    ].join("~"))
    .join("|");

  return [
    normalizeCompareText(invoice.invoice_date),
    normalizeCompareText(invoice.due_date),
    normalizeCompareText(invoice.invoice_status),
    normalizeCompareText(invoice.payment_status),
    String(Number(invoice.total_amount || 0).toFixed(2)),
    itemSignature,
  ].join("||");
}

function resetCsvImportState(setCsvDragActive, setCsvImporting, setCsvImportFileName, setCsvFormatInfoOpen) {
  setCsvDragActive(false);
  setCsvImporting(false);
  setCsvImportFileName("");
  setCsvFormatInfoOpen(false);
}

function buildClientCompareDetails(clientPayload, existingClient) {
  const primaryContact = getPrimaryImportedContact(clientPayload);
  const existingPrimary = existingClient?.contact_persons?.find((contact) => contact.is_primary) || existingClient?.contact_persons?.[0] || {};

  return [
    { label: "Name", imported: clientPayload.display_name || "—", existing: existingClient?.display_name || "—" },
    { label: "Client Type", imported: clientPayload.client_type || "—", existing: existingClient?.client_type || "—" },
    { label: "TIN", imported: clientPayload.billing_info?.tin || "—", existing: existingClient?.tin || "—" },
    { label: "Billing Address", imported: clientPayload.billing_info?.billing_address || "—", existing: existingClient?.address || "—" },
    { label: "Billing Email", imported: clientPayload.billing_info?.email || "—", existing: existingClient?.email || "—" },
    { label: "Primary Contact", imported: `${primaryContact.first_name || ""} ${primaryContact.last_name || ""}`.trim() || "—", existing: `${existingPrimary.first_name || ""} ${existingPrimary.last_name || ""}`.trim() || "—" },
    { label: "Contact Email", imported: primaryContact.email || "—", existing: existingPrimary.email || "—" },
  ];
}

function buildInvoiceCompareDetails(invoicePayload, existingInvoice) {
  const existingItems = existingInvoice?.items || existingInvoice?.invoiceitems || [];
  return [
    { label: "Invoice Date", imported: invoicePayload.invoice_date || "—", existing: existingInvoice?.invoice_date || "—" },
    { label: "Due Date", imported: invoicePayload.due_date || "—", existing: existingInvoice?.due_date || "—" },
    { label: "Status", imported: invoicePayload.invoice_status || "—", existing: existingInvoice?.status || existingInvoice?.invoice_status || "—" },
    { label: "Payment Status", imported: invoicePayload.payment_status || "—", existing: existingInvoice?.payment_status || "—" },
    { label: "Total Amount", imported: formatCurrency(invoicePayload.total_amount || 0), existing: formatCurrency(existingInvoice?.total_amount || 0) },
    { label: "Line Items", imported: String((invoicePayload.items || []).length), existing: String(existingItems.length) },
  ];
}

const CUSTOMER_TABS = [
  { id: "all", label: "All Clients" },
  { id: "Corporate", label: "Corporate" },
  { id: "Individual", label: "Individual" },
  { id: "Inactive", label: "Inactive" },
  { id: "Archived", label: "Archived" },
];

async function exportClientInvoicesPdf(client, clientInvoices, templateId) {
  const container = document.createElement("div");
  container.style.padding = "24px";
  container.style.fontFamily = "sans-serif";
  container.style.color = "#111827";
  container.style.background = "#ffffff";

  const header = document.createElement("div");
  header.style.borderBottom = "2px solid #e5e7eb";
  header.style.paddingBottom = "12px";
  header.style.marginBottom = "20px";
  header.innerHTML = `
    <h2 style="margin:0 0 4px 0; font-size:20px;">Client Invoice Records (${(templateId || 'MINIMAL').toUpperCase()} TEMPLATE)</h2>
    <p style="margin:0; color:#4b5563; font-size:13px;">Client: <strong>${client.display_name || getDisplayName(client)}</strong> | Date Exported: ${new Date().toLocaleDateString()}</p>
  `;
  container.appendChild(header);

  clientInvoices.forEach((inv) => {
    const invDiv = document.createElement("div");
    invDiv.style.marginBottom = "24px";
    invDiv.style.padding = "16px";
    invDiv.style.border = "1px solid #e5e7eb";
    invDiv.style.borderRadius = "8px";

    const items = inv.items || inv.invoiceitems || [];
    invDiv.innerHTML = `
      <div style="display:flex; justify-content:space-between; margin-bottom:12px;">
        <div>
          <h3 style="margin:0; font-size:16px;">Invoice #${inv.invoice_id}</h3>
          <p style="margin:4px 0 0; color:#6b7280; font-size:12px;">Date: ${inv.invoice_date || 'N/A'} | Due: ${inv.due_date || 'N/A'}</p>
        </div>
        <div style="text-align:right;">
          <div style="font-weight:bold; font-size:16px; color:#111827;">${formatCurrency(inv.total_amount || 0)}</div>
          <span style="font-size:11px; text-transform:uppercase; font-weight:700; color:${inv.invoice_status === 'paid' ? '#059669' : '#dc2626'};">${inv.invoice_status}</span>
        </div>
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:12px;">
        <thead>
          <tr style="background:#f9fafb; text-align:left;">
            <th style="padding:6px 8px; border-bottom:1px solid #e5e7eb;">Item / Description</th>
            <th style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:center;">Qty</th>
            <th style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:right;">Unit Price</th>
            <th style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:right;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(item => `
            <tr>
              <td style="padding:6px 8px; border-bottom:1px solid #f3f4f6;">${item.description || 'Item'}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #f3f4f6; text-align:center;">${item.quantity || 1}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #f3f4f6; text-align:right;">${formatCurrency(item.unit_price || 0)}</td>
              <td style="padding:6px 8px; border-bottom:1px solid #f3f4f6; text-align:right;">${formatCurrency(item.subtotal || 0)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    container.appendChild(invDiv);
  });

  const clientSlug = (client.display_name || getDisplayName(client) || "Client").replace(/[^a-zA-Z0-9_-]/g, "_");
  const opt = {
    margin: 10,
    filename: `Invoices_${clientSlug}_${templateId || 'minimal'}.pdf`,
    image: { type: "jpeg", quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
  };

  await html2pdf().set(opt).from(container).save();
}

const CLIENTS_PER_PAGE = 7;

export default function ClientsPage() {
  const { isSignedIn, orgId, getToken, orgRole } = useAuth();
  const isAdminOrSuperAdmin = orgRole === "org:super_admin" || orgRole === "org:admin" || !orgRole;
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
  const [currentPage, setCurrentPage] = useState(1);
  const [invoiceTotals, setInvoiceTotals] = useState({});
  const refreshMessageTimer = useRef(null);
  const [documents, setDocuments] = useState([]);
  const [docUploadOpen, setDocUploadOpen] = useState(false);
  const [docType, setDocType] = useState("");
  const [docFile, setDocFile] = useState(null);
  const [docUploading, setDocUploading] = useState(false);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [sortBy, setSortBy] = useState("created_at");
  const [sortOrder, setSortOrder] = useState("desc");
  const [draftSortBy, setDraftSortBy] = useState("created_at");
  const [draftSortOrder, setDraftSortOrder] = useState("desc");
  const [expectedTimeframe, setExpectedTimeframe] = useState("7_days");
  const [customExpectedDate, setCustomExpectedDate] = useState("");
  const [deleteModalStep, setDeleteModalStep] = useState("confirm");
  const [selectedTemplateForExport, setSelectedTemplateForExport] = useState("minimal");
  const [defaultCompanyTemplate, setDefaultCompanyTemplate] = useState(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [writingOff, setWritingOff] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvDragActive, setCsvDragActive] = useState(false);
  const [csvImportFileName, setCsvImportFileName] = useState("");
  const [csvFormatInfoOpen, setCsvFormatInfoOpen] = useState(false);
  const [csvImportReviewOpen, setCsvImportReviewOpen] = useState(false);
  const [csvImportPlan, setCsvImportPlan] = useState(null);
  const [csvDuplicateNotice, setCsvDuplicateNotice] = useState("");
  const csvFileInputRef = useRef(null);

  function openFilterModal() {
    setDraftSortBy(sortBy);
    setDraftSortOrder(sortOrder);
    setFilterModalOpen(true);
  }

  function closeFilterModal() {
    setFilterModalOpen(false);
  }

  function handleFilterOverlayClick(e) {
    if (e.target === e.currentTarget) {
      closeFilterModal();
    }
  }

  function handleApplyFilter() {
    setSortBy(draftSortBy);
    setSortOrder(draftSortOrder);
    setFilterModalOpen(false);
  }

  function handleResetFilter() {
    setDraftSortBy("created_at");
    setDraftSortOrder("desc");
    setSortBy("created_at");
    setSortOrder("desc");
    setFilterModalOpen(false);
  }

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
      resetCsvImportState(setCsvDragActive, setCsvImporting, setCsvImportFileName, setCsvFormatInfoOpen);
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
    let visibleClients = [...clients];
    if (activeTab === "Archived") {
      visibleClients = visibleClients.filter((client) => getClientStatus(client, organizationInvoices) === "Archived");
    } else {
      if (!showArchived) {
        visibleClients = visibleClients.filter((client) => getClientStatus(client, organizationInvoices) !== "Archived");
      }
      if (activeTab !== "all") {
        visibleClients = visibleClients.filter((client) => {
          if (activeTab === "Corporate") return getClientType(client) === "Corporate";
          if (activeTab === "Individual") return getClientType(client) === "Individual";
          if (activeTab === "Inactive") return getClientStatus(client, organizationInvoices) === "Inactive";
          return true;
        });
      }
    }

    if (searchQuery.trim()) {
      visibleClients = visibleClients.filter((client) => matchesClientSearch(client, searchQuery));
    }

    const orderMult = sortOrder === "asc" ? 1 : -1;
    visibleClients.sort((a, b) => {
      if (sortBy === "organization") {
        const orgA = (a.company_name || a.display_name || getClientType(a) || "").toLowerCase();
        const orgB = (b.company_name || b.display_name || getClientType(b) || "").toLowerCase();
        if (orgA !== orgB) return orgA.localeCompare(orgB) * orderMult;
      } else if (sortBy === "name") {
        const nameA = getDisplayName(a).toLowerCase();
        const nameB = getDisplayName(b).toLowerCase();
        if (nameA !== nameB) return nameA.localeCompare(nameB) * orderMult;
      } else {
        const dateA = a.created_at ? new Date(a.created_at).getTime() : (a.customer_id || 0);
        const dateB = b.created_at ? new Date(b.created_at).getTime() : (b.customer_id || 0);
        if (dateA !== dateB) return (dateA - dateB) * orderMult;
      }
      return (a.customer_id - b.customer_id) * orderMult;
    });

    return visibleClients;
  }, [clients, organizationInvoices, searchQuery, activeTab, sortBy, sortOrder, showArchived]);

  const totalClientPages = Math.max(1, Math.ceil(filteredClients.length / CLIENTS_PER_PAGE));
  const activeClientPage = Math.min(currentPage, totalClientPages);
  const currentPageClients = useMemo(() => {
    const startIndex = (activeClientPage - 1) * CLIENTS_PER_PAGE;
    return filteredClients.slice(startIndex, startIndex + CLIENTS_PER_PAGE);
  }, [filteredClients, activeClientPage]);
  const visibleClientStart = filteredClients.length === 0 ? 0 : (activeClientPage - 1) * CLIENTS_PER_PAGE + 1;
  const visibleClientEnd = Math.min(activeClientPage * CLIENTS_PER_PAGE, filteredClients.length);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, sortBy, sortOrder]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalClientPages));
  }, [totalClientPages]);

  const tabCounts = useMemo(() => {
    return {
      all: clients.length,
      Corporate: clients.filter((client) => getClientType(client) === "Corporate").length,
      Individual: clients.filter((client) => getClientType(client) === "Individual").length,
      Inactive: clients.filter((client) => getClientStatus(client, organizationInvoices) === "Inactive").length,
      Archived: clients.filter((client) => getClientStatus(client, organizationInvoices) === "Archived").length,
    };
  }, [clients, organizationInvoices]);

  const activeClientCount = useMemo(() => {
    return clients.filter((client) => getClientStatus(client, organizationInvoices) === "Active").length;
  }, [clients, organizationInvoices]);

  const overdueTotal = useMemo(() => {
    return organizationInvoices
      .filter((invoice) => invoice.invoice_status === "overdue")
      .reduce((total, invoice) => total + Number(invoice.total_amount || 0), 0);
  }, [organizationInvoices]);

  const expectedTotal = useMemo(() => {
    const today = todayISO();
    let cutoff = "";
    if (expectedTimeframe === "7_days") {
      cutoff = addDaysISO(7);
    } else if (expectedTimeframe === "30_days") {
      cutoff = addDaysISO(30);
    } else if (expectedTimeframe === "90_days") {
      cutoff = addDaysISO(90);
    } else if (expectedTimeframe === "custom") {
      cutoff = customExpectedDate;
    }

    if (!cutoff) return 0;

    return organizationInvoices
      .filter((invoice) => {
        const dueDate = invoice.due_date;
        return Boolean(dueDate)
          && dueDate >= today
          && dueDate <= cutoff
          && !["paid", "voided"].includes(invoice.invoice_status);
      })
      .reduce((total, invoice) => total + Number(invoice.total_amount || 0), 0);
  }, [organizationInvoices, expectedTimeframe, customExpectedDate]);

  async function loadClients() {
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const [clientData, invoiceData] = await Promise.all([
        fetchClients(token, orgId),
        fetchAllInvoices(token, orgId),
      ]);
      setClients(clientData);
      setOrganizationInvoices(invoiceData);
      // Compute totals for all clients so "Total Billed" shows on page load
      const totals = {};
      invoiceData.forEach((inv) => {
        totals[inv.client_id] = (totals[inv.client_id] || 0) + inv.total_amount;
      });
      setInvoiceTotals(totals);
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

  async function openEditClientModal(client) {
    if (!client) return;
    setClientFormMode("edit");
    setClientForm({
      client_type: client.client_type || "",
      display_name: client.display_name || "",
      contact_persons: (client.contact_persons?.length
        ? client.contact_persons
        : [emptyContactPerson()]
      ).map((cp) => ({ ...cp, minimized: false, id: cp.id || cp.contact_person_id || crypto.randomUUID() })),
      billing_info: {
        tin: client.tin || "",
        billing_address: client.address || "",
        email: client.email || "",
      },
    });
    setSelectedClient(client);
    setDocuments([]);
    setDocUploadOpen(false);
    setError("");
    setMessage("");
    setClientModalOpen(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const docData = await fetchClientDocuments(token, orgId, client.customer_id);
      setDocuments(docData);
    } catch (err) {
      setError(err.message);
      setDocuments([]);
    }
  }

  function closeClientModal() {
    setClientModalOpen(false);
    setClientForm(emptyClientForm());
    setDocUploadOpen(false);
    setDocFile(null);
    setDocType("");
    resetCsvImportState(setCsvDragActive, setCsvImporting, setCsvImportFileName, setCsvFormatInfoOpen);
    setCsvImportReviewOpen(false);
    setCsvImportPlan(null);
    setCsvDuplicateNotice("");
    if (csvFileInputRef.current) {
      csvFileInputRef.current.value = "";
    }
  }

  async function openDeleteConfirm(client) {
    if (!client) return;
    setDeleteTargetClient(client);
    setIsExportingPdf(false);
    setWritingOff(false);
    setSendingReminder(false);

    const clientInvoices = organizationInvoices.filter((inv) => inv.client_id === client.customer_id);
    const unpaidInvoices = clientInvoices.filter((inv) =>
      ["unpaid", "overdue", "partial", "not sent"].includes(String(inv.invoice_status).toLowerCase())
    );

    let defaultTmpl = null;
    try {
      const token = await getToken();
      if (token) {
        const branding = await fetchCompanyBranding(token, orgId);
        if (branding?.default_template) {
          defaultTmpl = branding.default_template;
        }
      }
    } catch (e) {
      console.error("Failed to fetch branding for delete confirmation:", e);
    }
    setDefaultCompanyTemplate(defaultTmpl);

    if (unpaidInvoices.length > 0) {
      setDeleteModalStep("unpaid");
    } else if (clientInvoices.length > 0) {
      if (defaultTmpl) {
        setSelectedTemplateForExport(defaultTmpl);
        setDeleteModalStep("paid_default");
      } else {
        setSelectedTemplateForExport("minimal");
        setDeleteModalStep("select_template");
      }
    } else {
      setDeleteModalStep("confirm");
    }

    setDeleteConfirmOpen(true);
  }

  function closeDeleteConfirm() {
    setDeleteConfirmOpen(false);
    setDeleteTargetClient(null);
    setDeleteModalStep("confirm");
    setIsExportingPdf(false);
    setWritingOff(false);
    setSendingReminder(false);
  }

  function handleClientOverlayClick(event) {
    if (event.target === event.currentTarget) closeClientModal();
  }

  function updateClientField(field, value) {
    setClientForm((prev) => {
      if (field === "client_type" && value === "individual") {
        return {
          ...prev,
          client_type: value,
          contact_persons: [emptyContactPerson()],
        };
      }
      return { ...prev, [field]: value };
    });
  }

  function addContactPerson() {
    setClientForm((prev) => {
      const updated = [...prev.contact_persons, emptyContactPerson()];
      return {
        ...prev,
        contact_persons: updated.map((cp, i) =>
          i < updated.length - 1 ? { ...cp, minimized: true } : cp
        ),
      };
    });
  }

  function removeContactPerson(id) {
    setClientForm((prev) => ({
      ...prev,
      contact_persons: prev.contact_persons.filter((cp) => cp.id !== id),
    }));
  }

  function updateContactPerson(id, field, value) {
    setClientForm((prev) => ({
      ...prev,
      contact_persons: prev.contact_persons.map((cp) =>
        cp.id === id ? { ...cp, [field]: value } : cp
      ),
    }));
  }

  function toggleContactPersonMinimize(id) {
    setClientForm((prev) => ({
      ...prev,
      contact_persons: prev.contact_persons.map((cp) =>
        cp.id === id ? { ...cp, minimized: !cp.minimized } : cp
      ),
    }));
  }

  function updateBillingField(field, value) {
    setClientForm((prev) => ({
      ...prev,
      billing_info: { ...prev.billing_info, [field]: value },
    }));
  }

  async function handleSaveClient(event) {
    event.preventDefault();

    const { client_type, display_name, contact_persons, billing_info } = clientForm;
    const trimmedDisplayName = display_name.trim();

    if (!client_type) {
      setError("Select a client type (Individual or Company)");
      return;
    }

    if (client_type === "corporate" && !trimmedDisplayName) {
      setError("Enter a company name");
      return;
    }

    const validContacts = contact_persons.filter(
      (cp) => cp.first_name.trim() && cp.last_name.trim()
    );

    if (validContacts.length === 0) {
      setError("Add at least one contact person with first and last name");
      return;
    }

    if (!billing_info.tin.trim() || !billing_info.billing_address.trim()) {
      setError("Fill in all billing fields (TIN, Address)");
      return;
    }
    if (client_type === "corporate" && !billing_info.email.trim()) {
      setError("Fill in all billing fields (TIN, Address, Email)");
      return;
    }

    const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (client_type === "corporate" && trimmedDisplayName && !/^[a-zA-Z0-9\s&.,\-\/]+$/.test(trimmedDisplayName)) {
      setError("Company name contains invalid characters. (Allowed: letters, numbers, spaces, &, ., ,, -, /)");
      return;
    }

    const invalidNameContact = validContacts.find(
      (cp) => !/^[\p{L}\s\-']+$/u.test(cp.first_name.trim()) || !/^[\p{L}\s\-']+$/u.test(cp.last_name.trim())
    );
    if (invalidNameContact) {
      setError("Contact names can only contain letters, spaces, hyphens, and apostrophes");
      return;
    }

    const invalidPhoneContact = validContacts.find(
      (cp) => cp.phone_number.trim() && !/^[0-9+\s()\-]+$/.test(cp.phone_number.trim())
    );
    if (invalidPhoneContact) {
      setError("Phone numbers can only contain numbers, spaces, +, parentheses, and hyphens");
      return;
    }

    if (billing_info.tin.trim() && !/^[0-9\-]+$/.test(billing_info.tin.trim())) {
      setError("TIN can only contain numbers and hyphens");
      return;
    }

    const invalidContactEmail = validContacts.find(
      (cp) => cp.email.trim() && !isValidEmail(cp.email.trim())
    );
    if (invalidContactEmail) {
      setError("Please enter valid email addresses for all contact persons");
      return;
    }

    if (billing_info.email.trim() && !isValidEmail(billing_info.email.trim())) {
      setError("Please enter a valid billing email address");
      return;
    }

    const contactEmails = validContacts
      .map((cp) => normalizeText(cp.email))
      .filter(Boolean);
    if (new Set(contactEmails).size !== contactEmails.length) {
      setError("Each contact person must have a unique email address");
      return;
    }

    if (client_type === "corporate") {
      const duplicateCompany = clients.some((client) =>
        client.customer_id !== selectedClient?.customer_id &&
        client.client_type === "corporate" &&
        normalizeText(client.display_name) === normalizeText(trimmedDisplayName)
      );

      if (duplicateCompany) {
        setError("A company with this name already exists");
        return;
      }
    }

    const hasPrimary = validContacts.some((cp) => cp.is_primary);
    if (!hasPrimary) {
      validContacts[0].is_primary = true;
    }

    const primaryContact = validContacts.find((cp) => cp.is_primary) || validContacts[0];

    const payload = {
      client_type,
      display_name:
        client_type === "corporate"
          ? trimmedDisplayName
          : `${primaryContact.first_name.trim()} ${primaryContact.last_name.trim()}`,
      contact_persons: validContacts.map(({ id, minimized, ...cp }) => ({
        ...cp,
        first_name: cp.first_name.trim(),
        last_name: cp.last_name.trim(),
        phone_number: cp.phone_number.trim(),
        email: cp.email.trim(),
      })),
      billing_info: {
        tin: billing_info.tin.trim(),
        billing_address: billing_info.billing_address.trim(),
        email: client_type === "corporate" ? billing_info.email.trim() : (primaryContact.email.trim() || billing_info.email.trim()),
      },
    };

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const savedClient = clientFormMode === "edit" && selectedClient
        ? await updateClient(token, orgId, selectedClient.customer_id, payload)
        : await createClient(token, orgId, payload);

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

  async function handleWriteOffAndArchive() {
    if (!deleteTargetClient) return;
    try {
      setWritingOff(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to load session");
      await writeOffClientInvoices(token, orgId, deleteTargetClient.customer_id, "Client archived");
      await deleteClient(token, orgId, deleteTargetClient.customer_id);
      setMessage("Invoices written off and client archived successfully");
      setError("");
      closeDeleteConfirm();
      if (selectedClient?.customer_id === deleteTargetClient.customer_id) {
        closePanel();
      }
      await loadClients();
    } catch (err) {
      setError(err.message || "Failed to write off and archive client");
    } finally {
      setWritingOff(false);
    }
  }

  async function handleSendReminder() {
    if (!deleteTargetClient) return;
    try {
      setSendingReminder(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to load session");
      await sendArchiveReminder(token, orgId, deleteTargetClient.customer_id);
      setMessage(`Archive reminder sent to ${getDisplayName(deleteTargetClient)}`);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to send reminder");
    } finally {
      setSendingReminder(false);
    }
  }

  async function handleDownloadPdfAndArchive(templateId) {
    if (!deleteTargetClient) return;
    try {
      setIsExportingPdf(true);
      const tmplToUse = templateId || selectedTemplateForExport || defaultCompanyTemplate || "minimal";
      const clientInvoices = organizationInvoices.filter((inv) => inv.client_id === deleteTargetClient.customer_id);
      if (clientInvoices.length > 0) {
        await exportClientInvoicesPdf(deleteTargetClient, clientInvoices, tmplToUse);
      }
      const token = await getToken();
      if (!token) throw new Error("Unable to load session");
      await deleteClient(token, orgId, deleteTargetClient.customer_id);
      setMessage("Invoices PDF downloaded and client archived successfully");
      setError("");
      closeDeleteConfirm();
      if (selectedClient?.customer_id === deleteTargetClient.customer_id) {
        closePanel();
      }
      await loadClients();
    } catch (err) {
      setError(err.message || "Failed to download PDF and archive client");
    } finally {
      setIsExportingPdf(false);
    }
  }

  async function handleArchiveOnly() {
    if (!deleteTargetClient) return;
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load session");
      await deleteClient(token, orgId, deleteTargetClient.customer_id);
      setMessage("Client archived successfully");
      setError("");
      closeDeleteConfirm();
      if (selectedClient?.customer_id === deleteTargetClient.customer_id) {
        closePanel();
      }
      await loadClients();
    } catch (err) {
      setError(err.message || "Failed to archive client");
    }
  }

  async function handleUnarchiveClient(client) {
    if (!client) return;
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load session");
      await unarchiveClient(token, orgId, client.customer_id);
      setMessage(`Client ${getDisplayName(client)} unarchived successfully`);
      setError("");
      if (selectedClient?.customer_id === client.customer_id) {
        setSelectedClient((prev) => (prev ? { ...prev, deleted_at: null } : null));
      }
      await loadClients();
    } catch (err) {
      setError(err.message || "Failed to unarchive client");
    }
  }

  async function handleDeleteClient(client = selectedClient) {
    if (!client) return;
    openDeleteConfirm(client);
  }

  async function confirmDeleteClient() {
    if (!deleteTargetClient) return;
    await handleArchiveOnly();
  }

  async function handleManage(client) {
    setSelectedClient(client);
    setDetailPanelOpen(true);
    setDocuments([]); //reset on client switch
    setDocUploadOpen(false);
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const [invoiceData, docData] = await Promise.all([fetchInvoices(token, orgId, client.customer_id),
      fetchClientDocuments(token, orgId, client.customer_id)
      ]);

      setInvoices(invoiceData);
      setDocuments(docData);

      const total = invoiceData.reduce((sum, inv) => sum + inv.total_amount, 0);
      setInvoiceTotals((prev) => ({ ...prev, [client.customer_id]: total }));
      setError("");
    } catch (err) {
      setError(err.message);
      setInvoices([]);
      setDocuments([]);
    }
  }

  async function handleUploadDocument(event) {
    event?.preventDefault();
    if (!docFile || !selectedClient) return;

    const formData = new FormData();
    formData.append("file", docFile);
    formData.append("document_type", docType || "Other");

    try {
      setDocUploading(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const newDoc = await uploadClientDocument(token, orgId, selectedClient.customer_id, formData);
      const nextDocumentCount = documents.length + 1;
      setDocuments((prev) => [newDoc, ...prev]);
      setSelectedClient((prev) => prev
        ? {
          ...prev,
          document_count: nextDocumentCount,
          verification_status:
            prev.document_status === "approved"
              ? "verified"
              : prev.document_status === "rejected"
                ? "rejected"
                : "pending",
        }
        : prev);
      setClients((prev) => prev.map((client) => client.customer_id === selectedClient.customer_id
        ? {
          ...client,
          document_count: nextDocumentCount,
          verification_status:
            client.document_status === "approved"
              ? "verified"
              : client.document_status === "rejected"
                ? "rejected"
                : "pending",
        }
        : client));
      setDocUploadOpen(false);
      setDocFile(null);
      setDocType("");
      setMessage("Document uploaded successfully");
    } catch (err) {
      setError(err.message);
    } finally {
      setDocUploading(false);
    }
  }

  async function handleDeleteDocument(documentId) {
    if (!selectedClient) return;
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      await deleteClientDocument(token, orgId, selectedClient.customer_id, documentId);
      const nextDocuments = documents.filter((d) => d.document_id !== documentId);
      const nextDocumentCount = nextDocuments.length;
      setDocuments(nextDocuments);
      setSelectedClient((prev) => prev
        ? {
          ...prev,
          document_count: nextDocumentCount,
          verification_status: nextDocumentCount === 0
            ? "not_verified"
            : getDocumentVerificationStatus({ ...prev, document_count: nextDocumentCount }),
        }
        : prev);
      setClients((prev) => prev.map((client) => client.customer_id === selectedClient.customer_id
        ? {
          ...client,
          document_count: nextDocumentCount,
          verification_status: nextDocumentCount === 0
            ? "not_verified"
            : getDocumentVerificationStatus({ ...client, document_count: nextDocumentCount }),
        }
        : client));
      setMessage("Document removed");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUpdateDocumentStatus(documentStatus) {
    if (!selectedClient) return;
    if (documents.length === 0) {
      setError("Verification Failed: No documents found.");
      setMessage("");
      return;
    }

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");
      const updatedClient = await updateClientDocumentStatus(token, orgId, selectedClient.customer_id, documentStatus);
      const adjustedClient = {
        ...updatedClient,
        document_count: documents.length,
        verification_status: documents.length === 0
          ? "not_verified"
          : getDocumentVerificationStatus({ ...updatedClient, document_count: documents.length }),
      };
      setSelectedClient(adjustedClient);
      setClients((prev) => prev.map((client) => (
        client.customer_id === adjustedClient.customer_id ? adjustedClient : client
      )));
      setMessage(`Client status set to ${getDocumentStatusLabel(adjustedClient.verification_status)}`);
      setError("");
    } catch (err) {
      setError(err.message);
      setMessage("");
    }
  }

  function closePanel() {
    setDetailPanelOpen(false);
    setSelectedClient(null);
    setInvoices([]);
    setDocuments([]);
    setDocUploadOpen(false);
    setDocFile(null);
    setDocType("");
  }

  function openCsvPicker() {
    if (csvImporting) return;
    csvFileInputRef.current?.click();
  }

  function findExistingClientMatch(clientPayload) {
    let bestMatch = null;
    let bestScore = 0;
    const importedName = normalizeCompareText(clientPayload.display_name);
    const importedType = normalizeCompareText(clientPayload.client_type);
    const importedTin = normalizeCompareText(clientPayload.billing_info?.tin);
    const importedEmail = normalizeCompareText(clientPayload.billing_info?.email);
    const importedContact = getPrimaryImportedContact(clientPayload);
    const importedContactEmail = normalizeCompareText(importedContact.email);
    const importedContactPhone = normalizeCompareText(importedContact.phone_number);

    clients.forEach((client) => {
      const existingName = normalizeCompareText(client.display_name || client.company_name || getDisplayName(client));
      const existingType = normalizeCompareText(client.client_type);
      const existingTin = normalizeCompareText(client.tin);
      const existingEmail = normalizeCompareText(client.email);
      const existingPrimary = client.contact_persons?.find((contact) => contact.is_primary) || client.contact_persons?.[0] || {};
      const existingContactEmail = normalizeCompareText(existingPrimary.email);
      const existingContactPhone = normalizeCompareText(existingPrimary.phone_number);

      let score = 0;
      if (importedType && importedType === existingType) score += 1;
      if (importedName && importedName === existingName) score += 3;
      if (importedTin && importedTin === existingTin) score += 3;
      if (importedEmail && importedEmail === existingEmail) score += 2;
      if (importedContactEmail && importedContactEmail === existingContactEmail) score += 2;
      if (importedContactPhone && importedContactPhone === existingContactPhone) score += 1;

      if (score > bestScore) {
        bestScore = score;
        bestMatch = client;
      }
    });

    return bestScore >= 4 ? bestMatch : null;
  }

  function findExistingInvoiceMatch(invoicePayload, existingClientId) {
    if (!existingClientId) return null;

    const targetSignature = buildInvoiceComparisonSignature(invoicePayload);
    let bestMatch = null;
    let bestScore = 0;

    organizationInvoices
      .filter((invoice) => invoice.client_id === existingClientId)
      .forEach((invoice) => {
        const existingSignature = buildExistingInvoiceComparisonSignature(invoice);
        if (existingSignature === targetSignature) {
          bestMatch = invoice;
          bestScore = 999;
          return;
        }

        let score = 0;
        if (normalizeCompareText(invoice.invoice_date) === normalizeCompareText(invoicePayload.invoice_date)) score += 2;
        if (normalizeCompareText(invoice.due_date) === normalizeCompareText(invoicePayload.due_date)) score += 1;
        if (Number(invoice.total_amount || 0).toFixed(2) === Number(invoicePayload.total_amount || 0).toFixed(2)) score += 2;
        if (normalizeCompareText(invoice.invoice_status) === normalizeCompareText(invoicePayload.invoice_status)) score += 1;

        if (score > bestScore) {
          bestScore = score;
          bestMatch = invoice;
        }
      });

    return bestScore >= 4 ? bestMatch : null;
  }

  async function executeCsvImportPlan(plan) {
    if (!plan) return;

    setCsvImporting(true);
    setError("");
    setMessage("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const clientIdByKey = new Map();
      const createdClientKeys = new Set();

      for (const clientPlan of plan.clients) {
        if (clientPlan.action === "ignore_csv") {
          if (clientPlan.duplicateOfKey && clientIdByKey.has(clientPlan.duplicateOfKey)) {
            clientIdByKey.set(clientPlan.clientKey, clientIdByKey.get(clientPlan.duplicateOfKey));
          }
          continue;
        }

        if (clientPlan.action === "keep_existing") {
          clientIdByKey.set(clientPlan.clientKey, clientPlan.existingClient.customer_id);
          continue;
        }

        if (clientPlan.action === "replace_existing" && clientPlan.existingClient) {
          await deleteClient(token, orgId, clientPlan.existingClient.customer_id);
        }

        const createdClient = await createClient(token, orgId, clientPlan.payload);
        clientIdByKey.set(clientPlan.clientKey, createdClient.customer_id);
        createdClientKeys.add(clientPlan.clientKey);
      }

      let createdInvoiceCount = 0;
      for (const invoicePlan of plan.invoices) {
        const clientPlan = plan.clientLookup.get(invoicePlan.clientKey);
        if (!clientPlan || clientPlan.action === "ignore_csv") {
          continue;
        }

        if (invoicePlan.action === "ignore_csv") {
          continue;
        }

        if (invoicePlan.action === "keep_existing") {
          continue;
        }

        if (invoicePlan.action === "replace_existing" && invoicePlan.existingInvoice) {
          await voidInvoice(token, orgId, invoicePlan.existingInvoice.invoice_id, {
            void_reason: "CSV import duplicate replaced existing invoice",
          });
        }

        const customerId = clientIdByKey.get(invoicePlan.clientKey);
        if (!customerId) {
          throw new Error(`Missing imported client for invoice ${invoicePlan.invoiceKey}`);
        }

        await createInvoice(token, orgId, {
          ...invoicePlan.payload,
          customer_id: customerId,
        });
        createdInvoiceCount += 1;
      }

      await loadClients();
      closeClientModal();
      setCsvImportPlan(null);
      setCsvImportReviewOpen(false);
      setMessage(
        `Imported ${createdClientKeys.size} clients, ${createdInvoiceCount} invoices, and ${plan.lineItemCount} line items from ${plan.fileName}`
      );
    } catch (err) {
      setError(err.message || "Failed to import CSV file");
      setMessage("");
    } finally {
      setCsvImporting(false);
    }
  }

  async function handleCsvImport(file) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type && !String(file.type).includes("csv") && file.type !== "text/plain") {
      setError("Select a CSV file");
      return;
    }

    setCsvImporting(true);
    setCsvImportFileName(file.name);
    setError("");
    setMessage("");

    try {
      const parsed = await parseClientInvoiceCsv(file);

      const clientFingerprintMap = new Map();
      const invoiceFingerprintMap = new Map();
      const clientPlans = parsed.clients.map((clientEntry) => {
        const fingerprint = buildClientComparisonSignature(clientEntry.payload);
        const duplicateOfKey = clientFingerprintMap.get(fingerprint) || "";
        const existingClient = duplicateOfKey ? null : findExistingClientMatch(clientEntry.payload);
        const action = duplicateOfKey
          ? "ignore_csv"
          : existingClient
            ? "keep_existing"
            : "create";

        if (!duplicateOfKey) {
          clientFingerprintMap.set(fingerprint, clientEntry.clientKey);
        }

        return {
          clientKey: clientEntry.clientKey,
          payload: clientEntry.payload,
          existingClient,
          action,
          duplicateOfKey,
          fingerprint,
        };
      });

      const clientLookup = new Map(clientPlans.map((clientPlan) => [clientPlan.clientKey, clientPlan]));
      const invoicePlans = parsed.invoices.map((invoiceEntry) => {
        const clientPlan = clientLookup.get(invoiceEntry.clientKey);
        const fingerprint = buildInvoiceComparisonSignature(invoiceEntry.payload);
        const duplicateOfKey = invoiceFingerprintMap.get(fingerprint) || "";
        const existingInvoice = duplicateOfKey || !clientPlan || clientPlan.action === "ignore_csv"
          ? null
          : findExistingInvoiceMatch(invoiceEntry.payload, clientPlan.existingClient?.customer_id);
        const action = duplicateOfKey
          ? "ignore_csv"
          : existingInvoice
            ? "keep_existing"
            : "create";

        if (!duplicateOfKey) {
          invoiceFingerprintMap.set(fingerprint, invoiceEntry.invoiceKey);
        }

        return {
          clientKey: invoiceEntry.clientKey,
          invoiceKey: invoiceEntry.invoiceKey,
          payload: invoiceEntry.payload,
          existingInvoice,
          action,
          duplicateOfKey,
          fingerprint,
        };
      });

      const duplicateClientCount = clientPlans.filter((plan) => plan.action === "ignore_csv").length;
      const duplicateInvoiceCount = invoicePlans.filter((plan) => plan.action === "ignore_csv").length;
      const reviewClients = clientPlans.filter((plan) => plan.action === "keep_existing");
      const reviewInvoices = invoicePlans.filter((plan) => plan.action === "keep_existing");

      const plan = {
        fileName: file.name,
        clients: clientPlans,
        invoices: invoicePlans,
        clientLookup,
        lineItemCount: parsed.lineItemCount,
      };

      if (duplicateClientCount > 0 || duplicateInvoiceCount > 0) {
        setCsvDuplicateNotice([
          duplicateClientCount > 0 ? `${duplicateClientCount} duplicate client${duplicateClientCount === 1 ? "" : "s"} were ignored from the CSV.` : "",
          duplicateInvoiceCount > 0 ? `${duplicateInvoiceCount} duplicate invoice${duplicateInvoiceCount === 1 ? "" : "s"} were ignored from the CSV.` : "",
        ].filter(Boolean).join(" "));
      } else {
        setCsvDuplicateNotice("");
      }

      if (reviewClients.length > 0 || reviewInvoices.length > 0) {
        setCsvImportPlan(plan);
        setCsvImportReviewOpen(true);
        return;
      }

      await executeCsvImportPlan(plan);
    } catch (err) {
      setError(err.message || "Failed to import CSV file");
      setMessage("");
    } finally {
      setCsvImporting(false);
      setCsvDragActive(false);
      if (csvFileInputRef.current) {
        csvFileInputRef.current.value = "";
      }
    }
  }

  function handleCsvInputChange(event) {
    const file = event.target.files?.[0];
    if (file) {
      handleCsvImport(file);
    }
  }

  function handleCsvDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    setCsvDragActive(false);

    const file = event.dataTransfer.files?.[0];
    if (file) {
      handleCsvImport(file);
    }
  }

  function handleCsvDragOver(event) {
    event.preventDefault();
    if (!csvImporting) {
      setCsvDragActive(true);
    }
  }

  function handleCsvDragLeave(event) {
    event.preventDefault();
    setCsvDragActive(false);
  }

  function updateCsvClientAction(clientKey, action) {
    setCsvImportPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        clients: prev.clients.map((plan) => plan.clientKey === clientKey ? { ...plan, action } : plan),
      };
    });
  }

  function updateCsvInvoiceAction(invoiceKey, action) {
    setCsvImportPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        invoices: prev.invoices.map((plan) => plan.invoiceKey === invoiceKey ? { ...plan, action } : plan),
      };
    });
  }

  function closeCsvImportReview() {
    setCsvImportReviewOpen(false);
    setCsvImportPlan(null);
    setCsvDuplicateNotice("");
  }

  function closeCsvFormatInfo() {
    setCsvFormatInfoOpen(false);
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
      setError={setError}
      setMessage={setMessage}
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
            <div className="stat-label">Active Clients</div>
            <div className="stat-value">{activeClientCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
              <span>Expected</span>
              <select
                value={expectedTimeframe}
                onChange={(e) => setExpectedTimeframe(e.target.value)}
                style={{
                  fontSize: "11px",
                  textTransform: "none",
                  fontWeight: 500,
                  letterSpacing: "normal",
                  padding: "2px 6px",
                  borderRadius: "4px",
                  border: "1px solid var(--color-border)",
                  background: "var(--color-surface-hover, transparent)",
                  color: "var(--color-text-primary)",
                  cursor: "pointer",
                  outline: "none",
                }}
              >
                <option value="7_days">in 7 days</option>
                <option value="30_days">in 30 days</option>
                <option value="90_days">in 90 days</option>
                <option value="custom">Custom date</option>
              </select>
            </div>
            {expectedTimeframe === "custom" && (
              <div style={{ marginTop: 4, marginBottom: 6 }}>
                <input
                  type="date"
                  value={customExpectedDate}
                  onChange={(e) => setCustomExpectedDate(e.target.value)}
                  min={todayISO()}
                  style={{
                    width: "100%",
                    fontSize: "11.5px",
                    padding: "3px 6px",
                    borderRadius: "4px",
                    border: "1px solid var(--color-border)",
                    background: "var(--color-bg)",
                    color: "var(--color-text-primary)",
                    outline: "none",
                  }}
                />
              </div>
            )}
            <div className="stat-value">{formatCurrency(expectedTotal)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Overdue</div>
            <div className="stat-value">{formatCurrency(overdueTotal)}</div>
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
            <button
              type="button"
              className={`filter-btn${sortBy !== "created_at" || sortOrder !== "desc" ? " active" : ""}`}
              onClick={openFilterModal}
            >
              <i className="ti ti-adjustments-horizontal" style={{ fontSize: 14 }} /> Filter
              {sortBy !== "created_at" || sortOrder !== "desc" ? (
                <span style={{ marginLeft: 2, width: 6, height: 6, borderRadius: "50%", background: "#6366f1", display: "inline-block" }} />
              ) : null}
            </button>
            <label className="filter-toggle-label">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              <span>Show archived clients</span>
            </label>
            <div className="table-actions">
              <button type="button" className="btn btn-ghost" onClick={refreshClients}>
                <i className="ti ti-refresh" /> Refresh
              </button>
              <button type="button" className="btn btn-primary" onClick={openCreateClientModal}>
                <i className="ti ti-plus" /> Add Client
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Type</th>
                  <th>Verification</th>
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
                  currentPageClients.map((client) => {
                    const isSelected = selectedClient?.customer_id === client.customer_id;
                    const total = invoiceTotals[client.customer_id];
                    const documentStatus = getDocumentVerificationStatus(client);
                    return (
                      <tr
                        key={client.customer_id}
                        className={isSelected ? "selected" : ""}
                        onClick={() => handleManage(client)}
                      >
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
                        <td><span className={`badge ${getDocumentStatusBadgeClass(documentStatus)}`}>{getDocumentStatusLabel(documentStatus)}</span></td>
                        <td style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>{client.email}</td>
                        <td className="amount-cell">{total != null ? formatCurrency(total) : "—"}</td>
                        <td><span className={`badge ${getClientStatus(client, organizationInvoices) === "Active" ? "badge-active" : getClientStatus(client, organizationInvoices) === "Archived" ? "badge-archived" : "badge-inactive"}`}>{getClientStatus(client, organizationInvoices)}</span></td>
                        <td>
                          <div className="action-dots">
                            <button type="button" className="action-btn" title="Invoice History" onClick={(event) => {
                              stopPropagation(event);
                              handleManage(client);
                            }}>
                              <i className="ti ti-history" />
                            </button>
                            <button type="button" className="action-btn" title="Edit" onClick={(event) => {
                              stopPropagation(event);
                              openEditClientModal(client);
                            }}>
                              <i className="ti ti-edit" />
                            </button>
                            {getClientStatus(client, organizationInvoices) === "Archived" ? (
                              <button
                                type="button"
                                className="action-btn"
                                title={isAdminOrSuperAdmin ? "Unarchive Client" : "Only Admins can unarchive clients"}
                                disabled={!isAdminOrSuperAdmin}
                                onClick={(event) => {
                                  stopPropagation(event);
                                  handleUnarchiveClient(client);
                                }}
                              >
                                <i className="ti ti-rotate-clockwise" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="action-btn"
                                title={isAdminOrSuperAdmin ? "Archive" : "Only Admins can archive clients"}
                                disabled={!isAdminOrSuperAdmin}
                                onClick={(event) => {
                                  stopPropagation(event);
                                  openDeleteConfirm(client);
                                }}
                              >
                                <i className="ti ti-trash" />
                              </button>
                            )}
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
              Showing <b>{visibleClientStart}-{visibleClientEnd}</b> of {filteredClients.length} clients
            </span>
            <div className="page-nav">
              <button
                type="button"
                className="page-btn"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={activeClientPage === 1}
                aria-label="Previous client page"
              >
                <i className="ti ti-chevron-left" style={{ fontSize: 13 }} />
              </button>
              {Array.from({ length: totalClientPages }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  type="button"
                  className={`page-btn${activeClientPage === page ? " active" : ""}`}
                  onClick={() => setCurrentPage(page)}
                  aria-current={activeClientPage === page ? "page" : undefined}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                className="page-btn"
                onClick={() => setCurrentPage((page) => Math.min(totalClientPages, page + 1))}
                disabled={activeClientPage === totalClientPages}
                aria-label="Next client page"
              >
                <i className="ti ti-chevron-right" style={{ fontSize: 13 }} />
              </button>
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
                <div className="panel-section-label">Document Status</div>
                <div className="status-control-row">
                  {["pending", "approved", "rejected"].map((status) => {
                    const verificationStatus = getDocumentVerificationStatus(selectedClient, documents);
                    const buttonStatus = status === "approved" ? "verified" : status;
                    return (
                      <button
                        key={status}
                        type="button"
                        className={`status-choice${verificationStatus === buttonStatus ? " active" : ""}`}
                        onClick={() => handleUpdateDocumentStatus(status)}
                        disabled={!isAdminOrSuperAdmin}
                        title={isAdminOrSuperAdmin ? "" : "Only Admins can change document verification status"}
                      >
                        {getDocumentStatusLabel(buttonStatus)}
                      </button>
                    );
                  })}
                </div>
                <div className={`badge ${getDocumentStatusBadgeClass(getDocumentVerificationStatus(selectedClient, documents))}`}>
                  {getDocumentStatusLabel(getDocumentVerificationStatus(selectedClient, documents))}
                </div>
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
                        <span>{formatDisplayDate(inv.invoice_date)}</span>
                        <span>{inv.invoice_status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="panel-section">
                <div className="panel-section-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  Documents
                  <button
                    type="button"
                    className="btn-add-contact"
                    onClick={() => { setDocUploadOpen((v) => !v); setDocFile(null); setDocType(""); }}
                    title="Upload document"
                  >
                    <i className="ti ti-upload" />
                  </button>
                </div>

                {docUploadOpen && (
                  <form onSubmit={handleUploadDocument} style={{ marginBottom: 10 }}>
                    <div className="form-group" style={{ marginBottom: 6 }}>
                      <input
                        type="text"
                        placeholder="Document type (e.g. BIR Form, Contract)"
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        style={{ width: "100%", fontSize: 12 }}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 6 }}>
                      <input
                        type="file"
                        onChange={(e) => setDocFile(e.target.files[0] || null)}
                        style={{ fontSize: 12 }}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!docFile || docUploading}
                      style={{ fontSize: 12, padding: "4px 12px" }}
                    >
                      {docUploading ? "Uploading..." : "Upload"}
                    </button>
                  </form>
                )}

                {documents.length === 0 ? (
                  <div className="invoice-panel-empty">No documents uploaded yet.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {documents.map((doc) => (
                      <div
                        key={doc.document_id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          background: "var(--color-surface-alt, rgba(255,255,255,0.05))",
                          borderRadius: 6,
                          fontSize: 12,
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, overflow: "hidden" }}>
                          <i className="ti ti-file-description" style={{ flexShrink: 0, color: "var(--color-primary)" }} />
                          <div style={{ overflow: "hidden" }}>
                            <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {doc.document_type}
                            </div>
                            <div style={{ color: "var(--color-text-secondary)", fontSize: 11 }}>
                              {doc.created_by_name && `By ${doc.created_by_name} · `}
                              {formatDisplayDate(doc.created_at)}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="action-btn"
                            title="View file"
                          >
                            <i className="ti ti-external-link" />
                          </a>
                          <button
                            type="button"
                            className="action-btn"
                            title="Delete document"
                            onClick={() => handleDeleteDocument(doc.document_id)}
                          >
                            <i className="ti ti-trash" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="panel-actions">
              {getClientStatus(selectedClient, organizationInvoices) === "Archived" ? (
                <button
                  type="button"
                  className="panel-btn"
                  onClick={() => handleUnarchiveClient(selectedClient)}
                  disabled={!isAdminOrSuperAdmin}
                  title={isAdminOrSuperAdmin ? "" : "Only Admins can unarchive clients"}
                >
                  <i className="ti ti-rotate-clockwise" /> Unarchive Client
                </button>
              ) : (
                <button
                  type="button"
                  className="panel-btn"
                  onClick={() => openDeleteConfirm(selectedClient)}
                  disabled={!isAdminOrSuperAdmin}
                  title={isAdminOrSuperAdmin ? "" : "Only Admins can archive clients"}
                >
                  <i className="ti ti-trash" /> Archive Client
                </button>
              )}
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
            <h2>Archive Client</h2>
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
              <i className="ti ti-trash" /> Archive Client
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
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvInputChange}
                style={{ display: "none" }}
              />

              <div className={`csv-import-card${csvDragActive ? " drag-active" : ""}`}>
                <div className="csv-import-header">
                  <div>
                    <div className="section-divider csv-import-divider">Import CSV</div>
                    <div className="csv-import-copy">
                      Drop a CSV here or browse to transfer clients and invoices from another system.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setCsvFormatInfoOpen(true)}
                    title="CSV format guide"
                  >
                    <i className="ti ti-info-circle" />
                  </button>
                </div>

                <div
                  className="csv-dropzone"
                  onClick={openCsvPicker}
                  onDragOver={handleCsvDragOver}
                  onDragEnter={handleCsvDragOver}
                  onDragLeave={handleCsvDragLeave}
                  onDrop={handleCsvDrop}
                >
                  <i className="ti ti-file-upload" />
                  <div className="csv-dropzone-title">
                    {csvImporting ? "Importing CSV..." : "Drop CSV file here"}
                  </div>
                  <div className="csv-dropzone-copy">or click to choose a file</div>
                  {csvImportFileName ? <div className="csv-dropzone-file">Selected: {csvImportFileName}</div> : null}
                </div>

                <div className="csv-import-actions">
                  <button type="button" className="btn btn-ghost" onClick={openCsvPicker} disabled={csvImporting}>
                    <i className="ti ti-folder-open" /> Browse files
                  </button>
                  <span className="csv-import-hint">
                    Rows with the same client_key and invoice_key are merged.
                  </span>
                </div>
              </div>

              <div className="section-divider">Client Type</div>
              <div className="client-type-selector">
                <button
                  type="button"
                  className={`type-option${clientForm.client_type === "individual" ? " active" : ""}`}
                  onClick={() => updateClientField("client_type", "individual")}
                >
                  <i className="ti ti-user" />
                  <span>Individual</span>
                </button>
                <button
                  type="button"
                  className={`type-option${clientForm.client_type === "corporate" ? " active" : ""}`}
                  onClick={() => updateClientField("client_type", "corporate")}
                >
                  <i className="ti ti-building" />
                  <span>Company</span>
                </button>
              </div>

              {clientForm.client_type === "corporate" && (
                <div className="form-group">
                  <label htmlFor="display_name">Company Name *</label>
                  <input
                    id="display_name"
                    type="text"
                    value={clientForm.display_name}
                    onChange={(e) => updateClientField("display_name", e.target.value)}
                    placeholder="Enter company name"
                  />
                </div>
              )}

              {/* Contact Persons */}
              <div className="section-divider">
                Contact Persons
                {clientForm.client_type === "corporate" && (
                  <button type="button" className="btn-add-contact" onClick={addContactPerson} title="Add contact person">
                    <i className="ti ti-plus" />
                  </button>
                )}
              </div>

              {clientForm.contact_persons.map((cp, index) => (
                <div key={cp.id} className="contact-person-card">
                  <div className="contact-person-header" onClick={() => toggleContactPersonMinimize(cp.id)}>
                    <div className="contact-person-title">
                      <i className="ti ti-user-circle" />
                      <span>
                        {cp.first_name || cp.last_name
                          ? `${cp.first_name || "?"} ${cp.last_name || "?"}`
                          : `Contact Person ${index + 1}`}
                      </span>
                      {cp.is_primary && <span className="primary-badge">Primary</span>}
                    </div>
                    <div className="contact-person-actions">
                      {clientForm.contact_persons.length > 1 && clientForm.client_type === "corporate" && (
                        <button
                          type="button"
                          className="cp-remove-btn"
                          onClick={(e) => { e.stopPropagation(); removeContactPerson(cp.id); }}
                          title="Remove contact"
                        >
                          <i className="ti ti-trash" />
                        </button>
                      )}
                      <i className={`ti ti-chevron-${cp.minimized ? "down" : "up"}`} />
                    </div>
                  </div>

                  {!cp.minimized && (
                    <div className="contact-person-body">
                      <div className="form-row">
                        <div className="form-group">
                          <label>First Name *</label>
                          <input
                            type="text"
                            value={cp.first_name}
                            onChange={(e) => updateContactPerson(cp.id, "first_name", e.target.value)}
                            placeholder="First name"
                          />
                        </div>
                        <div className="form-group">
                          <label>Last Name *</label>
                          <input
                            type="text"
                            value={cp.last_name}
                            onChange={(e) => updateContactPerson(cp.id, "last_name", e.target.value)}
                            placeholder="Last name"
                          />
                        </div>
                      </div>
                      <div className="form-group">
                        <label>Phone Number</label>
                        <input
                          type="text"
                          value={cp.phone_number}
                          onChange={(e) => updateContactPerson(cp.id, "phone_number", e.target.value)}
                          placeholder="Phone number"
                        />
                      </div>
                      <div className="form-group">
                        <label>Email</label>
                        <input
                          type="email"
                          value={cp.email}
                          onChange={(e) => updateContactPerson(cp.id, "email", e.target.value)}
                          placeholder="Email address"
                        />
                      </div>
                      {clientForm.client_type === "corporate" && (
                        <label className="primary-checkbox">
                          <input
                            type="checkbox"
                            checked={cp.is_primary}
                            onChange={(e) => updateContactPerson(cp.id, "is_primary", e.target.checked)}
                          />
                          <span>Primary contact person</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Billing Information */}
              <div className="section-divider">Billing Information</div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="tin">TIN *</label>
                  <input
                    id="tin"
                    type="text"
                    value={clientForm.billing_info.tin}
                    onChange={(e) => updateBillingField("tin", e.target.value)}
                  />
                </div>
                {clientForm.client_type === "corporate" && (
                  <div className="form-group">
                    <label htmlFor="billing_email">Email *</label>
                    <input
                      id="billing_email"
                      type="email"
                      value={clientForm.billing_info.email}
                      onChange={(e) => updateBillingField("email", e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="form-group">
                <label htmlFor="billing_address">Address *</label>
                <input
                  id="billing_address"
                  type="text"
                  value={clientForm.billing_info.billing_address}
                  onChange={(e) => updateBillingField("billing_address", e.target.value)}
                />
              </div>

              {clientFormMode === "edit" && selectedClient && (
                <div className="form-group">
                  <label>Client ID</label>
                  <input type="text" value={formatClientId(selectedClient.customer_id)} disabled />
                </div>
              )}

              {clientFormMode === "edit" && selectedClient && (
                <div style={{ marginTop: 12 }}>
                  <div className="section-divider">Document Status</div>
                  <div className="status-control-row">
                    {["pending", "approved", "rejected"].map((status) => {
                      const verificationStatus = getDocumentVerificationStatus(selectedClient, documents);
                      const buttonStatus = status === "approved" ? "verified" : status;
                      return (
                        <button
                          key={status}
                          type="button"
                          className={`status-choice${verificationStatus === buttonStatus ? " active" : ""}`}
                          onClick={() => handleUpdateDocumentStatus(status)}
                          disabled={!isAdminOrSuperAdmin}
                          title={isAdminOrSuperAdmin ? "" : "Only Admins can change document verification status"}
                        >
                          {getDocumentStatusLabel(buttonStatus)}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <span className={`badge ${getDocumentStatusBadgeClass(getDocumentVerificationStatus(selectedClient, documents))}`}>
                      {getDocumentStatusLabel(getDocumentVerificationStatus(selectedClient, documents))}
                    </span>
                  </div>
                  <div className="section-divider" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    Onboarding Documents
                    <button
                      type="button"
                      className="btn-add-contact"
                      onClick={() => { setDocUploadOpen((v) => !v); setDocFile(null); setDocType(""); }}
                      title="Upload document"
                    >
                      <i className="ti ti-upload" />
                    </button>
                  </div>

                  {docUploadOpen && (
                    <div style={{ marginBottom: 10 }}>
                      <div className="form-group" style={{ marginBottom: 6 }}>
                        <input
                          type="text"
                          placeholder="Document type (e.g. BIR Form, Contract)"
                          value={docType}
                          onChange={(e) => setDocType(e.target.value)}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 6 }}>
                        <input
                          type="file"
                          onChange={(e) => setDocFile(e.target.files[0] || null)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleUploadDocument}
                        disabled={!docFile || docUploading}
                        style={{ fontSize: 12, padding: "4px 12px" }}
                      >
                        {docUploading ? "Uploading..." : "Upload"}
                      </button>
                    </div>
                  )}

                  {documents.length === 0 ? (
                    <div className="invoice-panel-empty" style={{ paddingLeft: 0 }}>No documents uploaded yet.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {documents.map((doc) => (
                        <div
                          key={doc.document_id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "6px 8px",
                            background: "var(--color-surface-alt, rgba(255,255,255,0.05))",
                            borderRadius: 6,
                            fontSize: 12,
                            gap: 8,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 6, overflow: "hidden" }}>
                            <i className="ti ti-file-description" style={{ flexShrink: 0, color: "var(--color-primary)" }} />
                            <div style={{ overflow: "hidden" }}>
                              <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {doc.document_type}
                              </div>
                              <div style={{ color: "var(--color-text-secondary)", fontSize: 11 }}>
                                {formatDisplayDate(doc.created_at)}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                            <a href={doc.file_url} target="_blank" rel="noopener noreferrer" className="action-btn" title="View">
                              <i className="ti ti-external-link" />
                            </a>
                            <button
                              type="button"
                              className="action-btn"
                              title="Delete"
                              onClick={() => handleDeleteDocument(doc.document_id)}
                            >
                              <i className="ti ti-trash" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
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

      <div className={`modal-overlay${csvFormatInfoOpen ? " open" : ""}`} onClick={(event) => {
        if (event.target === event.currentTarget) closeCsvFormatInfo();
      }}>
        <div className="modal csv-format-modal" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-file-description" style={{ fontSize: 18, color: "var(--color-primary)" }} />
              CSV Format Guide
            </h2>
            <button type="button" className="panel-close" onClick={closeCsvFormatInfo}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body csv-format-body">
            <p className="csv-format-intro">
              Use one row per invoice line item. Repeat the same <strong>client_key</strong> for every row that belongs to the same client, and repeat the same <strong>invoice_key</strong> for every row that belongs to the same invoice. Rows are read line-by-line (client_key, client_type, company_name, ...).
            </p>

            <div className="csv-format-grid">
              {CLIENT_IMPORT_COLUMNS.map((column) => (
                <div key={column.name} className="csv-format-field">
                  <div className="csv-format-field-head">
                    <span>{column.name}</span>
                    {column.required ? <span className="csv-required-pill">Required</span> : <span className="csv-optional-pill">Optional</span>}
                  </div>
                  <div className="csv-format-field-copy">{column.description}</div>
                </div>
              ))}
            </div>

            <div className="csv-format-sample-wrap">
              <div className="csv-format-sample-title">Sample CSV</div>
              <pre className="csv-format-sample">{CLIENT_IMPORT_SAMPLE}</pre>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-primary" onClick={closeCsvFormatInfo}>
              Close
            </button>
          </div>
        </div>
      </div>

      <div className={`modal-overlay${csvImportReviewOpen ? " open" : ""}`} onClick={(event) => {
        if (event.target === event.currentTarget) closeCsvImportReview();
      }}>
        <div className="modal csv-review-modal" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-shield-alert" style={{ fontSize: 18, color: "var(--color-primary)" }} />
              Review Duplicate Matches
            </h2>
            <button type="button" className="panel-close" onClick={closeCsvImportReview}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>

          <div className="modal-body csv-review-body">
            {csvDuplicateNotice ? (
              <div className="csv-review-banner">
                <i className="ti ti-info-circle" />
                <span>{csvDuplicateNotice}</span>
              </div>
            ) : null}

            <div className="csv-review-summary">
              <div className="csv-review-summary-card">
                <div className="csv-review-summary-label">Clients to review</div>
                <div className="csv-review-summary-value">{csvImportPlan?.clients.filter((plan) => plan.existingClient).length || 0}</div>
              </div>
              <div className="csv-review-summary-card">
                <div className="csv-review-summary-label">Invoices to review</div>
                <div className="csv-review-summary-value">{csvImportPlan?.invoices.filter((plan) => plan.existingInvoice).length || 0}</div>
              </div>
            </div>

            {csvImportPlan?.clients.filter((plan) => plan.existingClient).length > 0 ? (
              <div className="csv-review-section">
                <div className="csv-review-section-title">Client Conflicts</div>
                <div className="csv-review-list">
                  {csvImportPlan.clients
                    .filter((plan) => plan.existingClient)
                    .map((plan) => {
                      const details = buildClientCompareDetails(plan.payload, plan.existingClient);
                      return (
                        <div key={plan.clientKey} className="csv-review-card">
                          <div className="csv-review-card-head">
                            <div>
                              <div className="csv-review-card-title">{plan.payload.display_name || plan.clientKey}</div>
                              <div className="csv-review-card-subtitle">CSV client key: {plan.clientKey}</div>
                            </div>
                            <select
                              className="csv-review-select"
                              value={plan.action}
                              onChange={(event) => updateCsvClientAction(plan.clientKey, event.target.value)}
                            >
                              <option value="keep_existing">Keep existing</option>
                              <option value="replace_existing">Archive existing and import CSV</option>
                            </select>
                          </div>
                          <div className="csv-review-comparison-grid">
                            <div className="csv-review-side">
                              <div className="csv-review-side-label">Imported CSV</div>
                              {details.map((item) => (
                                <div key={`csv-${plan.clientKey}-${item.label}`} className="csv-review-row">
                                  <span>{item.label}</span>
                                  <strong>{item.imported}</strong>
                                </div>
                              ))}
                            </div>
                            <div className="csv-review-side">
                              <div className="csv-review-side-label">Existing record</div>
                              {details.map((item) => (
                                <div key={`existing-${plan.clientKey}-${item.label}`} className="csv-review-row">
                                  <span>{item.label}</span>
                                  <strong>{item.existing}</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : null}

            {csvImportPlan?.invoices.filter((plan) => plan.existingInvoice).length > 0 ? (
              <div className="csv-review-section">
                <div className="csv-review-section-title">Invoice Conflicts</div>
                <div className="csv-review-list">
                  {csvImportPlan.invoices
                    .filter((plan) => plan.existingInvoice)
                    .map((plan) => {
                      const details = buildInvoiceCompareDetails(plan.payload, plan.existingInvoice);
                      return (
                        <div key={plan.invoiceKey} className="csv-review-card">
                          <div className="csv-review-card-head">
                            <div>
                              <div className="csv-review-card-title">Invoice {plan.invoiceKey}</div>
                              <div className="csv-review-card-subtitle">Client key: {plan.clientKey}</div>
                            </div>
                            <select
                              className="csv-review-select"
                              value={plan.action}
                              onChange={(event) => updateCsvInvoiceAction(plan.invoiceKey, event.target.value)}
                            >
                              <option value="keep_existing">Keep existing</option>
                              <option value="replace_existing">Void existing and import CSV</option>
                            </select>
                          </div>
                          <div className="csv-review-comparison-grid">
                            <div className="csv-review-side">
                              <div className="csv-review-side-label">Imported CSV</div>
                              {details.map((item) => (
                                <div key={`csv-${plan.invoiceKey}-${item.label}`} className="csv-review-row">
                                  <span>{item.label}</span>
                                  <strong>{item.imported}</strong>
                                </div>
                              ))}
                            </div>
                            <div className="csv-review-side">
                              <div className="csv-review-side-label">Existing record</div>
                              {details.map((item) => (
                                <div key={`existing-${plan.invoiceKey}-${item.label}`} className="csv-review-row">
                                  <span>{item.label}</span>
                                  <strong>{item.existing}</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : null}

            {csvImportPlan && csvImportPlan.clients.filter((plan) => plan.existingClient).length === 0 && csvImportPlan.invoices.filter((plan) => plan.existingInvoice).length === 0 ? (
              <div className="csv-review-empty">No duplicate records were found. You can import now.</div>
            ) : null}
          </div>

          <div className="modal-footer modal-footer-split">
            <button type="button" className="btn btn-ghost" onClick={closeCsvImportReview} disabled={csvImporting}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => executeCsvImportPlan(csvImportPlan)}
              disabled={!csvImportPlan || csvImporting}
            >
              <i className="ti ti-upload" /> {csvImporting ? "Importing..." : "Apply Import"}
            </button>
          </div>
        </div>
      </div>

      {/* FILTER & SORT MODAL */}
      <div className={`modal-overlay${filterModalOpen ? " open" : ""}`} onClick={handleFilterOverlayClick}>
        <div className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-adjustments-horizontal" style={{ fontSize: 18, color: "var(--color-primary)" }} />
              Filter & Sort Clients
            </h2>
            <button type="button" className="icon-btn" onClick={closeFilterModal}>
              <i className="ti ti-x" />
            </button>
          </div>
          <div className="modal-body" style={{ padding: "20px 22px" }}>
            <div className="filter-modal-section">
              <div className="filter-modal-label">
                <i className="ti ti-sort-ascending" style={{ fontSize: 16 }} /> Sort By
              </div>
              <div className="filter-options-grid">
                <button
                  type="button"
                  className={`filter-option-card${draftSortBy === "created_at" ? " selected" : ""}`}
                  onClick={() => setDraftSortBy("created_at")}
                >
                  <i className="ti ti-calendar" /> Date Created
                </button>
                <button
                  type="button"
                  className={`filter-option-card${draftSortBy === "organization" ? " selected" : ""}`}
                  onClick={() => setDraftSortBy("organization")}
                >
                  <i className="ti ti-building" /> Organization
                </button>
                <button
                  type="button"
                  className={`filter-option-card${draftSortBy === "name" ? " selected" : ""}`}
                  onClick={() => setDraftSortBy("name")}
                >
                  <i className="ti ti-user" /> Name
                </button>
              </div>
            </div>

            <div className="filter-modal-section" style={{ marginBottom: 0 }}>
              <div className="filter-modal-label">
                <i className="ti ti-arrows-sort" style={{ fontSize: 16 }} /> Order
              </div>
              <div className="filter-options-grid-2">
                <button
                  type="button"
                  className={`filter-option-card${draftSortOrder === "asc" ? " selected" : ""}`}
                  onClick={() => setDraftSortOrder("asc")}
                >
                  <i className="ti ti-sort-ascending" /> Ascending (A-Z, Oldest)
                </button>
                <button
                  type="button"
                  className={`filter-option-card${draftSortOrder === "desc" ? " selected" : ""}`}
                  onClick={() => setDraftSortOrder("desc")}
                >
                  <i className="ti ti-sort-descending" /> Descending (Z-A, Newest)
                </button>
              </div>
            </div>
          </div>
          <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button type="button" className="btn btn-ghost" onClick={handleResetFilter}>
              Reset
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={closeFilterModal}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleApplyFilter}>
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ARCHIVE CLIENT MODAL */}
      <div className={`modal-overlay${deleteConfirmOpen ? " open" : ""}`} onClick={(e) => e.target === e.currentTarget && closeDeleteConfirm()}>
        <div className="modal" style={{ width: deleteModalStep === "select_template" ? 560 : 460 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-archive" style={{ fontSize: 20, color: "var(--color-primary)" }} />
              Archive Client
            </h2>
            <button type="button" className="icon-btn" onClick={closeDeleteConfirm}>
              <i className="ti ti-x" />
            </button>
          </div>

          <div className="modal-body" style={{ padding: "20px 22px" }}>
            {deleteTargetClient && (
              <>
                {deleteModalStep === "unpaid" && (
                  <div>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 16, background: "var(--color-warning-light, #fefce8)", padding: "12px 14px", borderRadius: 8, border: "1px solid #fef08a" }}>
                      <i className="ti ti-alert-triangle" style={{ fontSize: 22, color: "#ca8a04", marginTop: 2 }} />
                      <div>
                        <div style={{ fontWeight: 600, color: "#854d0e" }}>Incomplete / Unpaid Invoices Found</div>
                        <div style={{ fontSize: 13, color: "#a16207", marginTop: 4 }}>
                          <strong>{getDisplayName(deleteTargetClient)}</strong> has unpaid or pending invoices. Please choose an action before archiving.
                        </div>
                      </div>
                    </div>
                    <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 16 }}>
                      You can write off all unpaid invoices for this client, or send an email to their primary contact
                      notifying them that their data will be archived and any unpaid invoices will be written off if
                      payment is not made by the deadline.
                    </p>
                  </div>
                )}

                {deleteModalStep === "paid_default" && (
                  <div>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 16, background: "var(--color-success-light, #f0fdf4)", padding: "12px 14px", borderRadius: 8, border: "1px solid #bbf7d0" }}>
                      <i className="ti ti-circle-check" style={{ fontSize: 22, color: "#16a34a", marginTop: 2 }} />
                      <div>
                        <div style={{ fontWeight: 600, color: "#14532d" }}>All Invoices Settled</div>
                        <div style={{ fontSize: 13, color: "#166534", marginTop: 4 }}>
                          All invoices for <strong>{getDisplayName(deleteTargetClient)}</strong> are fully paid/settled.
                        </div>
                      </div>
                    </div>
                    <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 16 }}>
                      Would you like to save a PDF copy of all invoices using your company's default template (<strong>{defaultCompanyTemplate}</strong>) before archiving this client?
                    </p>
                  </div>
                )}

                {deleteModalStep === "select_template" && (
                  <div>
                    <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 14 }}>
                      All invoices for <strong>{getDisplayName(deleteTargetClient)}</strong> are settled. No company default template is set. Select a template to export PDF copies before archiving:
                    </p>
                    <div className="ib-template-grid branding-template-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16 }}>
                      {TEMPLATES.map((tmpl) => (
                        <TemplateCard
                          key={tmpl.id}
                          template={tmpl}
                          isSelected={selectedTemplateForExport === tmpl.id}
                          onSelect={(id) => setSelectedTemplateForExport(id)}
                          compact={true}
                          thumbHeight={75}
                          style={{ padding: 10, cursor: "pointer" }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {deleteModalStep === "confirm" && (
                  <div>
                    <p style={{ fontSize: 14, color: "var(--color-text)", marginBottom: 12 }}>
                      Are you sure you want to archive <strong>{getDisplayName(deleteTargetClient)}</strong>?
                    </p>
                    <p style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
                      This will set the client's status to <strong>Archived</strong>.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={closeDeleteConfirm}>
              Cancel
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              {deleteModalStep === "unpaid" && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={handleSendReminder} disabled={sendingReminder}>
                    <i className="ti ti-bell" /> {sendingReminder ? "Sending..." : "Send Reminder"}
                  </button>
                  <button type="button" className="btn btn-danger" onClick={handleWriteOffAndArchive} disabled={writingOff}>
                    <i className="ti ti-file-off" /> {writingOff ? "Processing..." : "Write off Invoice & Archive"}
                  </button>
                </>
              )}

              {deleteModalStep === "paid_default" && (
                <>
                  <button type="button" className="btn btn-secondary" onClick={handleArchiveOnly} disabled={isExportingPdf}>
                    Archive Without PDF
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => handleDownloadPdfAndArchive(defaultCompanyTemplate)} disabled={isExportingPdf}>
                    <i className="ti ti-download" /> {isExportingPdf ? "Generating PDF..." : "Save PDF & Archive"}
                  </button>
                </>
              )}

              {deleteModalStep === "select_template" && (
                <>
                  <button type="button" className="btn btn-secondary" onClick={handleArchiveOnly} disabled={isExportingPdf}>
                    Skip PDF & Archive
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => handleDownloadPdfAndArchive(selectedTemplateForExport)} disabled={isExportingPdf}>
                    <i className="ti ti-download" /> {isExportingPdf ? "Generating PDF..." : "Download PDF & Archive"}
                  </button>
                </>
              )}

              {deleteModalStep === "confirm" && (
                <button type="button" className="btn btn-danger" onClick={handleArchiveOnly}>
                  <i className="ti ti-archive" /> Archive Client
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
