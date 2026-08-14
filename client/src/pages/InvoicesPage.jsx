import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Show, useAuth } from "../auth";
import {
  fetchClients,
  fetchAllInvoices,
  createInvoice,
  updateInvoice,
  voidInvoice,
  updateInvoicePaymentStatus,
  fetchInvoiceReminders,
  createInvoiceReminder,
  fetchInvoiceNotifications,
  acknowledgeNotification,
  deleteReplyAttachment,
  fetchFinancialSettings,
} from "../api";
import AppShell from "../components/AppShell";
import {
  addDaysISO,
  formatCurrency,
  formatDisplayDate,
  formatInvoiceId,
  formatPaymentStatus,
  paymentStatusBadgeClass,
  getDisplayName,
  lineSubtotal,
  matchesInvoiceSearch,
  todayISO,
} from "../utils/formatters";

const REMINDER_ACTIONS = [
  {
    value: "send_now",
    label: "Send reminder now",
    description: "Logs and sends the reminder immediately.",
  },
];

const ITEM_TYPES = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
];

const SERVICE_FREQUENCIES = [
  { value: "per hour", label: "Per hour" },
  { value: "per day", label: "Per day" },
  { value: "per week", label: "Per week" },
  { value: "per month", label: "Per month" },
  { value: "fixed", label: "Fixed" },
];

const INVOICES_PER_PAGE = 7;
const STATUS_SORT_ORDER = {
  overdue: 0,
  "not sent": 1,
  unpaid: 2,
  paid: 3,
  voided: 4,
};

const INVOICE_STATUS_FILTER_OPTIONS = [
  { value: "not sent", label: "Not Sent" },
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
  { value: "voided", label: "Voided" },
  { value: "written off", label: "Written Off" },
];

function formatReminderLabel(reminderType) {
  if (reminderType === "invoice") {
    return "Invoice sent";
  }
  if (reminderType === "automatic_7_days_before_due_date") {
    return "Automatically send reminders 7 day before due date";
  }
  if (reminderType === "automatic_1_day_before_due_date") {
    return "Automatically send reminder 1 day before due date";
  }
  return "Send reminder now";
}

function formatReplySource(replyType) {
  return replyType === "invoice" ? "Re: Invoice" : "Re: Reminder";
}

function isValidEmail(value) {
  return Boolean(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());
}

function getReminderStatus(reminder) {
  if (reminder.status === "failed") return "FAILED";
  if (reminder.status === "sent" && !reminder.message_id) return "FAILED";
  if (reminder.status === "sent" && reminder.recipient_email && !isValidEmail(reminder.recipient_email)) return "FAILED";
  if (reminder.status === "pending") return "Pending";
  if (reminder.status === "sent") return "Sent";
  return reminder.status || "Unknown";
}

function getReminderErrorMessage(reminder) {
  if (reminder.error_message) return reminder.error_message;
  if (reminder.status === "failed") return "Delivery failed";
  if (reminder.status === "sent" && !reminder.message_id) return "Invalid email address";
  if (reminder.recipient_email && !isValidEmail(reminder.recipient_email)) return "Invalid email address";
  return "";
}

function formatReminderStatus(status) {
  if (status === "sent") return "Sent";
  if (status === "pending") return "Pending";
  if (status === "failed") return "FAILED";
  return status || "Unknown";
}

function formatReminderTimestamp(reminder) {
  const value = reminder.sent_at || reminder.created_at;
  if (!value) return "Just now";
  return formatDisplayDate(value);
}

function formatOrganizationName(orgSlug) {
  if (!orgSlug) return "Asceoft";
  return orgSlug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function createAdditionalCharge() {
  return { name: "", quantity: 0, price: 0 };
}

function createLineItem(itemType = "product") {
  return {
    item_type: itemType,
    description: "",
    quantity: 1,
    unit_price: 0,
    frequency: "per hour",
    rate: 0,
    total_number: itemType === "service" ? 1 : null,
    additional_charges: itemType === "service" ? [createAdditionalCharge()] : [],
  };
}

function serviceFrequencyUnit(frequency) {
  if (frequency === "per hour") return "hours";
  if (frequency === "per day") return "days";
  if (frequency === "per week") return "weeks";
  if (frequency === "per month") return "months";
  return "";
}

function serviceTotalLabel(frequency) {
  const unit = serviceFrequencyUnit(frequency);
  return unit ? `Total number of ${unit}` : "Total number of";
}

function isServiceItem(item) {
  return item.item_type === "service";
}

function normalizeAdditionalCharge(charge) {
  return {
    name: String(charge.name || "").trim(),
    quantity: Number(charge.quantity || 0),
    price: Number(charge.price || 0),
  };
}

function getServiceAdditionalChargeSubtotal(charge) {
  return Number(charge.quantity || 0) * Number(charge.price || 0);
}

function clampNumber(value, min, max) {
  if (value === "") return "";
  const num = Number(value);
  if (Number.isNaN(num)) return "";
  return Math.min(max, Math.max(min, num));
}

function getLineItemSubtotal(item) {
  if (isServiceItem(item)) {
    const totalNumber = Number(item.total_number || 0);
    const baseTotal = item.frequency === "fixed" ? Number(item.rate || 0) : totalNumber * Number(item.rate || 0);
    return baseTotal + (item.additional_charges || []).reduce(
      (sum, charge) => sum + getServiceAdditionalChargeSubtotal(charge),
      0,
    );
  }

  return lineSubtotal(item.quantity, item.unit_price);
}

function normalizeLineItem(item) {
  if (isServiceItem(item)) {
    const additionalCharges = (item.additional_charges || [])
      .map(normalizeAdditionalCharge)
      .filter((charge) => charge.name && charge.quantity > 0 && charge.price > 0);
    const rate = Number(item.rate || 0);
    const totalNumber = item.frequency === "fixed" ? null : Number(item.total_number || 0);

    return {
      item_type: "service",
      description: String(item.description || "").trim(),
      quantity: totalNumber,
      unit_price: rate,
      frequency: item.frequency || "fixed",
      rate,
      total_number: totalNumber,
      additional_charges: additionalCharges,
      subtotal: (item.frequency === "fixed" ? rate : totalNumber * rate) + additionalCharges.reduce((sum, charge) => sum + getServiceAdditionalChargeSubtotal(charge), 0),
    };
  }

  return {
    item_type: "product",
    description: String(item.description || "").trim(),
    quantity: Number(item.quantity),
    unit_price: Number(item.unit_price),
    frequency: "",
    rate: 0,
    additional_charges: [],
    subtotal: lineSubtotal(item.quantity, item.unit_price),
  };
}

function cloneLineItemForEdit(item) {
  const itemType = item.item_type || (item.frequency || item.rate || (item.additional_charges || []).length ? "service" : "product");

  return {
    item_type: itemType,
    description: item.description || "",
    quantity: Number(item.quantity || 1),
    unit_price: Number(item.unit_price || 0),
    frequency: item.frequency || "per hour",
    rate: Number(item.rate || item.unit_price || 0),
    total_number: item.total_number === null || item.total_number === undefined ? 1 : Number(item.total_number || 0),
    additional_charges: Array.isArray(item.additional_charges)
      ? item.additional_charges.map((charge) => ({
        name: charge.name || "",
        quantity: Number(charge.quantity || 1),
        price: Number(charge.price || 0),
      }))
      : [],
  };
}

function serviceChargeLabel(frequency) {
  if (frequency === "fixed") return "Flat rate";
  return `Rate (${frequency})`;
}

function statusBadgeClass(status) {
  if (status === "paid") return "badge-paid";
  if (status === "overdue") return "badge-overdue";
  if (status === "unpaid") return "badge-unpaid";
  if (status === "not sent") return "badge-not-sent";
  if (status === "voided") return "badge-ind";
  if (status === "written off") return "badge-written-off";
  return "badge-ind";
}

function formatInvoiceStatus(status) {
  if (status === "paid") return "Paid";
  if (status === "overdue") return "Overdue";
  if (status === "unpaid") return "Unpaid";
  if (status === "not sent") return "Not Sent";
  if (status === "voided") return "Voided";
  if (status === "written off") return "Written Off";
  return status || "Not Sent";
}

function statusClassSuffix(status) {
  return String(status || "")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function getStatusSortRank(status) {
  return STATUS_SORT_ORDER[status] ?? Number.MAX_SAFE_INTEGER;
}

function compareInvoicesBySort(a, b, sortBy, sortOrder) {
  const orderMult = sortOrder === "asc" ? 1 : -1;

  if (sortBy === "organization") {
    const orgA = (a.client?.display_name || a.client_name || a.company?.legal_name || "").toLowerCase();
    const orgB = (b.client?.display_name || b.client_name || b.company?.legal_name || "").toLowerCase();
    if (orgA !== orgB) return orgA.localeCompare(orgB) * orderMult;
  } else if (sortBy === "name") {
    const nameA = (a.client_name || formatInvoiceId(a.invoice_id)).toLowerCase();
    const nameB = (b.client_name || formatInvoiceId(b.invoice_id)).toLowerCase();
    if (nameA !== nameB) return nameA.localeCompare(nameB) * orderMult;
  } else if (sortBy === "status") {
    const statusA = getStatusSortRank(getInvoiceStatus(a));
    const statusB = getStatusSortRank(getInvoiceStatus(b));
    if (statusA !== statusB) return (statusA - statusB) * orderMult;

    const labelA = formatInvoiceStatus(getInvoiceStatus(a)).toLowerCase();
    const labelB = formatInvoiceStatus(getInvoiceStatus(b)).toLowerCase();
    if (labelA !== labelB) return labelA.localeCompare(labelB) * orderMult;
  } else if (sortBy === "due_date") {
    const dateA = a.due_date ? new Date(a.due_date).getTime() : 0;
    const dateB = b.due_date ? new Date(b.due_date).getTime() : 0;
    if (dateA !== dateB) return (dateA - dateB) * orderMult;
  } else {
    const dateA = a.created_at ? new Date(a.created_at).getTime() : (a.invoice_date ? new Date(a.invoice_date).getTime() : (a.invoice_id || 0));
    const dateB = b.created_at ? new Date(b.created_at).getTime() : (b.invoice_date ? new Date(b.invoice_date).getTime() : (b.invoice_id || 0));
    if (dateA !== dateB) return (dateA - dateB) * orderMult;
  }

  return (a.invoice_id - b.invoice_id) * orderMult;
}

function getCalendarMonthLabel(date) {
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function getDateKey(dateValue) {
  return dateValue ? String(dateValue).slice(0, 10) : "";
}

function isSameCalendarMonth(dateValue, monthDate) {
  if (!dateValue) return false;
  const parsedDate = new Date(`${getDateKey(dateValue)}T00:00:00`);
  return !Number.isNaN(parsedDate.getTime())
    && parsedDate.getFullYear() === monthDate.getFullYear()
    && parsedDate.getMonth() === monthDate.getMonth();
}

function isSameCalendarDay(dateValue, dayDate) {
  if (!dateValue) return false;
  const parsedDate = new Date(`${getDateKey(dateValue)}T00:00:00`);
  return !Number.isNaN(parsedDate.getTime())
    && parsedDate.getFullYear() === dayDate.getFullYear()
    && parsedDate.getMonth() === dayDate.getMonth()
    && parsedDate.getDate() === dayDate.getDate();
}

function getInvoiceStatus(invoice) {
  if (!invoice?.invoice_status) {
    throw new Error(`Invoice status missing for invoice ${invoice?.invoice_id || "unknown"}`);
  }
  if (invoice.invoice_status === "unpaid" && invoice.due_date && getDateKey(invoice.due_date) < todayISO()) {
    return "overdue";
  }
  return invoice.invoice_status;
}

function canEditInvoice(invoice) {
  if (!invoice) return false;
  return getInvoiceStatus(invoice) === "not sent";
}

function canVoidInvoice(invoice) {
  if (!invoice) return false;
  return ["unpaid", "not sent"].includes(getInvoiceStatus(invoice));
}

function canSendReminder(invoice) {
  if (!invoice) return false;
  const status = getInvoiceStatus(invoice);
  return status !== "not sent" && status !== "voided" && status !== "written off" && status !== "paid";
}

export default function InvoicesPage() {
  const { isSignedIn, orgId, orgSlug, getToken, orgRole } = useAuth();
  const isAdminOrSuperAdmin = orgRole === "org:super_admin" || orgRole === "org:admin" || !orgRole;
  const navigate = useNavigate();
  const isPrintAction = useRef(false);
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [reminderMenuOpen, setReminderMenuOpen] = useState(false);
  const [reminderInvoice, setReminderInvoice] = useState(null);
  const [reminderMenuHistory, setReminderMenuHistory] = useState([]);
  const [reminderMenuLoading, setReminderMenuLoading] = useState(false);
  const [reminderActionLoading, setReminderActionLoading] = useState("");
  const [reminderMenuPosition, setReminderMenuPosition] = useState({ top: 0, left: 0 });
  const [reminderMenuTab, setReminderMenuTab] = useState("reminders");
  const [notificationsHistory, setNotificationsHistory] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [acknowledgingReplyId, setAcknowledgingReplyId] = useState("");
  const [deletingAttachmentId, setDeletingAttachmentId] = useState("");
  const [confirmDeleteAttachmentId, setConfirmDeleteAttachmentId] = useState(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [pdfPreviewInvoice, setPdfPreviewInvoice] = useState(null);
  const [pdfLoadingId, setPdfLoadingId] = useState(null);
  const [voidMenuOpen, setVoidMenuOpen] = useState(false);
  const [voidMenuInvoice, setVoidMenuInvoice] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(30));
  const [lineItems, setLineItems] = useState([createLineItem()]);
  const [voidReason, setVoidReason] = useState("");
  const [voidActionLoading, setVoidActionLoading] = useState(false);

  // Payment Verification Modal States
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyInvoice, setVerifyInvoice] = useState(null);
  const [verifyTargetStatus, setVerifyTargetStatus] = useState("");
  const [verifyMessage, setVerifyMessage] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyPaymentDate, setVerifyPaymentDate] = useState(todayISO());
  const [verifyPaymentMethod, setVerifyPaymentMethod] = useState("");
  const [verifyAmountPaid, setVerifyAmountPaid] = useState("");
  const [verifyReferenceNumber, setVerifyReferenceNumber] = useState("");
  const [verifyProofUrl, setVerifyProofUrl] = useState("");
  const [verifyReplyImages, setVerifyReplyImages] = useState([]);

  // Details Modal States
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState(null);
  const [invoiceStatus, setInvoiceStatus] = useState("not sent");
  const [companyVatPercentage, setCompanyVatPercentage] = useState(0);
  const [paymentStatusLoading, setPaymentStatusLoading] = useState(false);
  const refreshMessageTimer = useRef(null);

  async function handleUpdatePaymentStatus(invoiceId, targetPaymentStatus, message, paymentData) {
    if (!invoiceId || paymentStatusLoading) return false;
    try {
      setPaymentStatusLoading(true);
      setError("");
      const token = await getToken();
      const updatedInvoice = await updateInvoicePaymentStatus(token, orgId, invoiceId, targetPaymentStatus, message, paymentData);

      setInvoices((prev) =>
        prev.map((inv) => (inv.invoice_id === invoiceId ? updatedInvoice : inv))
      );
      if (selectedInvoice && selectedInvoice.invoice_id === invoiceId) {
        setSelectedInvoice(updatedInvoice);
      }
      setMessage(
        targetPaymentStatus === "approved"
          ? "Payment approved. Email sent to client"
          : targetPaymentStatus === "rejected"
            ? "Payment rejected. Email sent to client"
            : "Payment status updated"
      );
      return true;
    } catch (err) {
      console.error("Failed to update payment status:", err);
      setError(err.message || "Failed to update payment status");
      return false;
    } finally {
      setPaymentStatusLoading(false);
    }
  }

  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [sortBy, setSortBy] = useState("created_at");
  const [sortOrder, setSortOrder] = useState("desc");
  const [draftSortBy, setDraftSortBy] = useState("created_at");
  const [draftSortOrder, setDraftSortOrder] = useState("desc");
  const [expectedTimeframe, setExpectedTimeframe] = useState("7_days");
  const [customExpectedDate, setCustomExpectedDate] = useState("");
  const [viewMode, setViewMode] = useState("list");
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null);
  const [showWrittenOff, setShowWrittenOff] = useState(false);
  const [calendarStatusFilters, setCalendarStatusFilters] = useState(
    INVOICE_STATUS_FILTER_OPTIONS.map((option) => option.value),
  );
  const [draftCalendarStatusFilters, setDraftCalendarStatusFilters] = useState(
    INVOICE_STATUS_FILTER_OPTIONS.map((option) => option.value),
  );

  function openFilterModal() {
    setDraftSortBy(sortBy);
    setDraftSortOrder(sortOrder);
    setDraftCalendarStatusFilters(calendarStatusFilters);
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
    setCalendarStatusFilters(draftCalendarStatusFilters);
    setFilterModalOpen(false);
  }

  function handleResetFilter() {
    setDraftSortBy("created_at");
    setDraftSortOrder("desc");
    setDraftCalendarStatusFilters(INVOICE_STATUS_FILTER_OPTIONS.map((option) => option.value));
    setSortBy("created_at");
    setSortOrder("desc");
    setCalendarStatusFilters(INVOICE_STATUS_FILTER_OPTIONS.map((option) => option.value));
    setFilterModalOpen(false);
  }

  function toggleDraftCalendarStatus(status) {
    setDraftCalendarStatusFilters((prev) =>
      prev.includes(status)
        ? prev.filter((value) => value !== status)
        : [...prev, status],
    );
  }

  useEffect(() => {
    if (!isSignedIn || !orgId) {
      setClients([]);
      setInvoices([]);
      setCurrentPage(1);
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
    let list = [...invoices];
    if (!showWrittenOff) {
      list = list.filter((inv) => getInvoiceStatus(inv) !== "written off");
    }
    if (viewMode === "calendar" && sortBy === "status") {
      list = list.filter((inv) => calendarStatusFilters.includes(getInvoiceStatus(inv)));
    }
    if (searchQuery.trim()) {
      list = list.filter((inv) => matchesInvoiceSearch(inv, searchQuery));
    }

    list.sort((a, b) => compareInvoicesBySort(a, b, sortBy, sortOrder));

    return list;
  }, [invoices, searchQuery, sortBy, sortOrder, showWrittenOff, viewMode, calendarStatusFilters]);

  const totalInvoicePages = Math.max(1, Math.ceil(filteredInvoices.length / INVOICES_PER_PAGE));
  const activeInvoicePage = Math.min(currentPage, totalInvoicePages);
  const currentPageInvoices = useMemo(() => {
    const startIndex = (activeInvoicePage - 1) * INVOICES_PER_PAGE;
    return filteredInvoices.slice(startIndex, startIndex + INVOICES_PER_PAGE);
  }, [filteredInvoices, activeInvoicePage]);
  const visibleInvoiceStart = filteredInvoices.length === 0 ? 0 : (activeInvoicePage - 1) * INVOICES_PER_PAGE + 1;
  const visibleInvoiceEnd = Math.min(activeInvoicePage * INVOICES_PER_PAGE, filteredInvoices.length);

  const calendarMonthInvoices = useMemo(
    () => filteredInvoices.filter((invoice) => isSameCalendarMonth(invoice.due_date, calendarMonth)),
    [filteredInvoices, calendarMonth],
  );

  const monthTotalDue = useMemo(
    () => calendarMonthInvoices.reduce((sum, invoice) => sum + Number(invoice.total_amount || 0), 0),
    [calendarMonthInvoices],
  );

  const selectedDayInvoices = useMemo(() => {
    if (!selectedCalendarDay) return [];
    return calendarMonthInvoices.filter((invoice) => isSameCalendarDay(invoice.due_date, selectedCalendarDay));
  }, [calendarMonthInvoices, selectedCalendarDay]);

  const calendarWeeks = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingDays = firstDay.getDay();
    const cells = [];

    for (let index = 0; index < leadingDays; index += 1) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(year, month, day));
    }

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    const weeks = [];
    for (let index = 0; index < cells.length; index += 7) {
      weeks.push(cells.slice(index, index + 7));
    }

    return weeks;
  }, [calendarMonth]);

  const calendarDayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function moveCalendarMonth(offset) {
    setSelectedCalendarDay(null);
    setCalendarMonth((currentMonth) => new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1));
  }

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sortBy, sortOrder]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalInvoicePages));
  }, [totalInvoicePages]);

  const overdueTotal = useMemo(
    () =>
      invoices
        .filter((inv) => inv.invoice_status === "overdue")
        .reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0),
    [invoices],
  );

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

    return invoices
      .filter((invoice) => {
        const dueDate = invoice.due_date;
        return Boolean(dueDate)
          && dueDate >= today
          && dueDate <= cutoff
          && !["paid", "voided"].includes(invoice.invoice_status);
      })
      .reduce((sum, invoice) => sum + Number(invoice.total_amount || 0), 0);
  }, [invoices, expectedTimeframe, customExpectedDate]);

  const invoiceTotal = useMemo(
    () => lineItems.reduce((sum, item) => sum + getLineItemSubtotal(item), 0),
    [lineItems],
  );

  const companyDisplayName = useMemo(() => formatOrganizationName(orgSlug), [orgSlug]);

  const canEditSelectedInvoice = !editingInvoiceId || canEditInvoice(selectedInvoice);

  async function loadData() {
    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load your Clerk session");

      const [clientData, invoiceData, financialSettings] = await Promise.all([
        fetchClients(token, orgId),
        fetchAllInvoices(token, orgId),
        fetchFinancialSettings(token, orgId).catch(() => ({ vat_percentage: 0 })),
      ]);
      setClients(clientData);
      setInvoices(invoiceData);
      setCompanyVatPercentage(financialSettings?.vat_percentage ? Number(financialSettings.vat_percentage) : 0);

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
    setLineItems([createLineItem()]);
    setInvoiceStatus("not sent");
    setEditingInvoiceId(null);
    setVoidReason("");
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
      setReminderMenuOpen(false);
      setReminderInvoice(null);
      setReminderMenuHistory([]);
      setNotificationsHistory([]);
    }
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  function updateLineItem(index, field, value) {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;

        if (field === "item_type") {
          if (value === "service") {
            return {
              ...createLineItem("service"),
              description: item.description || "",
              frequency: item.frequency || "per hour",
              rate: Number(item.rate || item.unit_price || 0),
              total_number: item.total_number ?? 1,
              additional_charges: item.additional_charges?.length ? item.additional_charges : [createAdditionalCharge()],
            };
          }

          return {
            ...createLineItem("product"),
            description: item.description || "",
            quantity: Number(item.quantity || 1),
            unit_price: Number(item.unit_price || item.rate || 0),
          };
        }

        if (field === "frequency" && value === "fixed") {
          return { ...item, frequency: value, total_number: null };
        }

        if (field === "frequency" && value !== "fixed" && (item.total_number === null || item.total_number === undefined)) {
          return { ...item, frequency: value, total_number: 1 };
        }

        return { ...item, [field]: value };
      }),
    );
  }

  function addLineItem() {
    setLineItems((prev) => [...prev, createLineItem()]);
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
    if (baseStatus === "paid") return "paid";
    if (baseStatus === "not sent") return "not sent";
    return dueDate && dueDate < todayISO() ? "overdue" : baseStatus;
  }

  function updateAdditionalCharge(lineIndex, chargeIndex, field, value) {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== lineIndex) return item;
        const charges = [...(item.additional_charges || [])];
        charges[chargeIndex] = { ...charges[chargeIndex], [field]: value };
        return { ...item, additional_charges: charges };
      }),
    );
  }

  function addAdditionalCharge(lineIndex) {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== lineIndex) return item;
        return {
          ...item,
          additional_charges: [...(item.additional_charges || []), createAdditionalCharge()],
        };
      }),
    );
  }

  function removeAdditionalCharge(lineIndex, chargeIndex) {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== lineIndex) return item;
        return {
          ...item,
          additional_charges: (item.additional_charges || []).filter((_, idx) => idx !== chargeIndex),
        };
      }),
    );
  }

  async function handleCreateInvoice(event) {
    event.preventDefault();
    const client = clients.find((c) => String(c.customer_id) === selectedClientId);
    if (!client) {
      setError("Select a client");
      return;
    }

    if (!validateInvoiceDates()) return;

    const filledLineItems = lineItems.filter((item) => String(item.description || "").trim().length > 0);
    if (filledLineItems.length === 0) {
      setError("Add at least one item or service before creating an invoice");
      return;
    }

    const oversizedDescription = lineItems.find((item) => String(item.description || "").length > 255);
    if (oversizedDescription) {
      setError("Item description cannot exceed 255 characters");
      return;
    }

    const oversizedCharge = lineItems.find((item) =>
      isServiceItem(item) &&
      (item.additional_charges || []).some((charge) => String(charge.name || "").length > 255)
    );
    if (oversizedCharge) {
      setError("Additional charge name cannot exceed 255 characters");
      return;
    }

    const incompleteLineItem = lineItems.find((item) => {
      const hasDescription = String(item.description || "").trim().length > 0;
      const hasProductValues = !isServiceItem(item) && (Number(item.quantity || 0) > 0 || Number(item.unit_price || 0) > 0);
      const hasServiceValues = isServiceItem(item) && (
        Number(item.rate || 0) > 0 ||
        (item.frequency !== "fixed" && Number(item.total_number || 0) > 0) ||
        (item.additional_charges || []).some((charge) =>
          String(charge.name || "").trim() ||
          Number(charge.quantity || 0) > 0 ||
          Number(charge.price || 0) > 0
        )
      );
      return !hasDescription && (hasProductValues || hasServiceValues);
    });
    if (incompleteLineItem) {
      setError("Each item or service needs a description");
      return;
    }

    const invalidProduct = filledLineItems.find(
      (item) => !isServiceItem(item) && (Number(item.quantity || 0) <= 0 || Number(item.unit_price || 0) <= 0),
    );
    if (invalidProduct) {
      setError("Product items need a quantity and unit price greater than zero");
      return;
    }

    const invalidService = filledLineItems.find((item) => {
      if (!isServiceItem(item)) return false;
      if (!item.frequency || Number(item.rate || 0) <= 0) return true;
      return item.frequency !== "fixed" && Number(item.total_number || 0) <= 0;
    });
    if (invalidService) {
      setError("Service items need a quantity and price greater than zero");
      return;
    }

    const hasPartialServiceCharge = lineItems.some(
      (item) =>
        isServiceItem(item) &&
        (item.additional_charges || []).some((charge) => {
          const nameFilled = String(charge.name || "").trim().length > 0;
          const quantityValue = Number(charge.quantity || 0);
          const priceValue = Number(charge.price || 0);
          const fullyFilled = nameFilled && quantityValue > 0 && priceValue > 0;
          const isBlank = !nameFilled && quantityValue === 0 && priceValue === 0;
          return !isBlank && !fullyFilled;
        }),
    );

    if (hasPartialServiceCharge) {
      setError("Each additional charge needs a name, qty, and price");
      return;
    }

    const validItems = lineItems
      .map((item) => normalizeLineItem(item))
      .filter((item) => item.description);

    if (validItems.length === 0) {
      setError("Add at least one line item with a description");
      return;
    }

    const total = validItems.reduce((sum, item) => sum + item.subtotal, 0);

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const vatPercentage = editingInvoiceId ? Number(selectedInvoice?.vat_percentage ?? 0) : companyVatPercentage;
      const vatAmount = vatPercentage > 0 ? (total * vatPercentage) / 100 : 0;

      const payload = {
        customer_id: client.customer_id,
        invoice_date: invoiceDate,
        due_date: dueDate,
        total_amount: total + vatAmount,
        vat_amount: vatAmount,
        vat_percentage: vatPercentage,
        invoice_status: editingInvoiceId ? invoiceStatus : getEffectiveInvoiceStatus("not sent"),
        items: validItems,
      };

      let targetInvoice = null;
      if (editingInvoiceId) {
        const updated = await updateInvoice(token, orgId, editingInvoiceId, payload);
        setInvoices((prev) => prev.map(inv => inv.invoice_id === editingInvoiceId ? updated : inv));
        // If the details modal is showing the same invoice, update it as well
        if (selectedInvoice && selectedInvoice.invoice_id === editingInvoiceId) {
          setSelectedInvoice(updated);
        }
        targetInvoice = updated;
        setMessage("Invoice updated successfully");
      } else {
        const created = await createInvoice(token, orgId, payload);
        setInvoices((prev) => [created, ...prev]);
        targetInvoice = created;
        setMessage("Invoice created successfully");
      }

      setError("");
      closeModal();
      if (isPrintAction.current) {
        isPrintAction.current = false;
        const invId = targetInvoice?.invoice_id;
        navigate(invId ? `/invoice-builder?id=${invId}` : "/invoice-builder", { state: { invoice: targetInvoice } });
      }
    } catch (err) {
      setError(err.message);
    }
  }

  function openPdfPreviewMenu(invoice) {
    const invId = invoice?.invoice_id;
    navigate(invId ? `/invoice-builder?id=${invId}` : "/invoice-builder", { state: { invoice } });
  }

  function closePdfPreviewMenu() {
    setPdfPreviewOpen(false);
    setPdfPreviewInvoice(null);
  }

  async function handleGeneratePdf(invoice) {
    setPdfLoadingId(invoice.invoice_id);
    setError("");
    await new Promise((resolve) => setTimeout(resolve, 300));
    setPdfLoadingId(null);
    setMessage(`PDF generated for ${formatInvoiceId(invoice.invoice_id)}`);
    closePdfPreviewMenu();
  }

  function closeReminderMenu() {
    setReminderMenuOpen(false);
    setReminderInvoice(null);
    setReminderMenuHistory([]);
    setReminderMenuLoading(false);
    setReminderActionLoading("");
    setReminderMenuTab("reminders");
    setNotificationsHistory([]);
    setNotificationsLoading(false);
    setAcknowledgingReplyId("");
    setDeletingAttachmentId("");
    setConfirmDeleteAttachmentId(null);
  }

  async function openReminderMenu(invoice, event) {
    if (!invoice || !canSendReminder(invoice)) return;
    const triggerRect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 420;
    const menuMaxHeight = 520;
    const gap = 10;

    // Position to the left of the trigger if there's room, otherwise to the right
    const spaceLeft = triggerRect.left;
    const left = spaceLeft >= menuWidth
      ? Math.max(gap, triggerRect.left - menuWidth - gap)
      : triggerRect.right + gap;

    // Vertically align top with the trigger, clamped so the menu stays in viewport
    const top = Math.max(gap, Math.min(triggerRect.top, window.innerHeight - menuMaxHeight - gap));

    setReminderInvoice(invoice);
    setReminderMenuPosition({ top, left });
    setReminderMenuOpen(true);
    setReminderMenuLoading(true);
    setNotificationsLoading(true);
    setReminderMenuHistory([]);
    setNotificationsHistory([]);
    setReminderMenuTab("reminders");

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const [reminders, notifications] = await Promise.all([
        fetchInvoiceReminders(token, orgId, invoice.invoice_id),
        fetchInvoiceNotifications(token, orgId, invoice.invoice_id),
      ]);
      setReminderMenuHistory(reminders);
      setNotificationsHistory(notifications);

      if (notifications.length > 0 && (!invoice.payment_status || invoice.payment_status === 'awaiting')) {
        const updated = { ...invoice, payment_status: 'pending' };
        setInvoices((prev) =>
          prev.map((inv) => (inv.invoice_id === invoice.invoice_id ? updated : inv))
        );
        if (selectedInvoice && selectedInvoice.invoice_id === invoice.invoice_id) {
          setSelectedInvoice(updated);
        }
      }
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setReminderMenuLoading(false);
      setNotificationsLoading(false);
    }
  }

  async function handleReminderAction(reminderType) {
    if (!reminderInvoice) return;

    try {
      setReminderActionLoading(reminderType);
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const reminder = await createInvoiceReminder(token, orgId, reminderInvoice.invoice_id, {
        reminder_type: reminderType,
      });

      setReminderMenuHistory((prev) => [reminder, ...prev]);
      setMessage(
        reminderType === "send_now"
          ? `Reminder sent to ${reminderInvoice.client_email}`
          : `Reminder rule saved for ${reminderInvoice.client_email}`,
      );
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setReminderActionLoading("");
    }
  }

  async function handleAcknowledgeNotification(replyId) {
    if (!reminderInvoice) return;

    try {
      setAcknowledgingReplyId(replyId);
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      await acknowledgeNotification(token, orgId, reminderInvoice.invoice_id, replyId);

      setNotificationsHistory((prev) =>
        prev.map((n) => (n.reply_id === replyId ? { ...n, is_read: true } : n)),
      );
      setMessage("Notification acknowledged");
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setAcknowledgingReplyId("");
    }
  }

  async function handleDeleteAttachment(reply, attachment) {
    // First click arms the confirm state; a second click deletes.
    if (confirmDeleteAttachmentId !== attachment.attachment_id) {
      setConfirmDeleteAttachmentId(attachment.attachment_id);
      setTimeout(() => {
        setConfirmDeleteAttachmentId((current) =>
          current === attachment.attachment_id ? null : current,
        );
      }, 3000);
      return;
    }

    setConfirmDeleteAttachmentId(null);
    if (!reminderInvoice) return;

    try {
      setDeletingAttachmentId(attachment.attachment_id);
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      await deleteReplyAttachment(
        token,
        orgId,
        reply.invoice_id,
        reply.reply_id,
        attachment.attachment_id,
      );

      setNotificationsHistory((prev) =>
        prev.map((n) =>
          n.reply_id === reply.reply_id
            ? {
              ...n,
              attachments: n.attachments.filter(
                (a) => a.attachment_id !== attachment.attachment_id,
              ),
            }
            : n,
        ),
      );
      setMessage("Attachment deleted");
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingAttachmentId("");
    }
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

    setSelectedInvoice(invoice);
    setSelectedClientId(String(invoice.customer_id ?? invoice.client_id ?? ""));
    setInvoiceDate(invoice.invoice_date);
    setDueDate(invoice.due_date);
    setInvoiceStatus(invoice.invoice_status);
    setEditingInvoiceId(invoice.invoice_id);
    setVoidReason(invoice.void_reason || "");

    const itemsCopy = (invoice.items || []).map(cloneLineItemForEdit);
    setLineItems(itemsCopy.length > 0 ? itemsCopy : [createLineItem()]);

    setDetailsModalOpen(false);
    setModalOpen(true);
  }

  function handleEditClick() {
    if (!canEditInvoice(selectedInvoice)) {
      setError("Only not sent invoices can be edited");
      return;
    }
    openEditModal(selectedInvoice);
  }

  function openVoidMenu(invoice) {
    if (!canVoidInvoice(invoice)) {
      setError("Only unpaid invoices can be voided");
      return;
    }

    setVoidMenuInvoice(invoice);
    setVoidReason(invoice.void_reason || "");
    setVoidMenuOpen(true);
    setError("");
  }

  function closeVoidMenu() {
    setVoidMenuOpen(false);
    setVoidMenuInvoice(null);
    setVoidReason("");
    setVoidActionLoading(false);
  }

  async function handleVoidInvoice(invoice = voidMenuInvoice) {
    if (!invoice || !canVoidInvoice(invoice)) {
      setError("This invoice cannot be voided");
      return;
    }

    const trimmedReason = String(voidReason || "").trim();
    if (!trimmedReason) {
      setError("Add a note before voiding the invoice");
      return;
    }

    try {
      setVoidActionLoading(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const result = await voidInvoice(token, orgId, invoice.invoice_id, { void_reason: trimmedReason });
      setInvoices((prev) => [
        result.voided_invoice,
        ...prev.filter((inv) => inv.invoice_id !== invoice.invoice_id),
      ]);
      if (selectedInvoice?.invoice_id === invoice.invoice_id) {
        setSelectedInvoice(result.voided_invoice);
      }
      setMessage(`Invoice ${formatInvoiceId(invoice.invoice_id)} voided`);
      setError("");
      closeVoidMenu();
      if (selectedInvoice?.invoice_id === invoice.invoice_id) {
        closeDetailsModal();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setVoidActionLoading(false);
    }
  }

  async function loadVerifyReplyImages(invoiceId) {
    try {
      const token = await getToken();
      const notifications = await fetchInvoiceNotifications(token, orgId, invoiceId);
      const images = (notifications || [])
        .flatMap((n) => n.attachments || [])
        .filter((a) => String(a.mime_type || "").startsWith("image/"));
      setVerifyReplyImages(images);
    } catch (err) {
      console.error("Failed to load reply images for proof of payment:", err);
      setVerifyReplyImages([]);
    }
  }

  function openVerifyModal(invoice, targetStatus) {
    setVerifyInvoice(invoice);
    setVerifyTargetStatus(targetStatus);
    setVerifyMessage("");
    setVerifyPaymentDate(todayISO());
    setVerifyPaymentMethod("");
    setVerifyAmountPaid(invoice?.total_amount != null ? String(invoice.total_amount) : "");
    setVerifyReferenceNumber("");
    setVerifyProofUrl("");
    setVerifyReplyImages([]);
    setVerifyModalOpen(true);
    setError("");

    if (targetStatus === "approved") {
      loadVerifyReplyImages(invoice.invoice_id);
    }
  }

  function closeVerifyModal() {
    setVerifyModalOpen(false);
    setVerifyInvoice(null);
    setVerifyTargetStatus("");
    setVerifyMessage("");
    setVerifyPaymentDate(todayISO());
    setVerifyPaymentMethod("");
    setVerifyAmountPaid("");
    setVerifyReferenceNumber("");
    setVerifyProofUrl("");
    setVerifyReplyImages([]);
    setVerifyLoading(false);
  }

  async function handleVerifyConfirm() {
    if (!verifyInvoice || verifyLoading) return;
    if (verifyTargetStatus === "rejected" && !String(verifyMessage || "").trim()) {
      setError("Add a rejection message before sending");
      return;
    }
    if (verifyTargetStatus === "approved") {
      if (!String(verifyPaymentMethod || "").trim()) {
        setError("Select a payment method");
        return;
      }
      const amount = Number(verifyAmountPaid);
      if (!Number.isFinite(amount) || amount <= 0) {
        setError("Enter a valid amount paid");
        return;
      }
      if (!String(verifyReferenceNumber || "").trim()) {
        setError("Enter a reference number");
        return;
      }
    }
    setVerifyLoading(true);
    const paymentData =
      verifyTargetStatus === "approved"
        ? {
          payment_date: verifyPaymentDate,
          payment_method: verifyPaymentMethod,
          amount_paid: verifyAmountPaid,
          reference_number: String(verifyReferenceNumber || "").trim(),
          proof_of_payment_url: verifyProofUrl || null,
        }
        : null;
    const success = await handleUpdatePaymentStatus(verifyInvoice.invoice_id, verifyTargetStatus, verifyMessage, paymentData);
    setVerifyLoading(false);
    if (success) closeVerifyModal();
  }

  const topbarActions = (
    <div className="topbar-hint">Invoice records</div>
  );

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

        <div className={`table-card invoice-view-card${viewMode === "calendar" ? " calendar-active" : ""}`}>
          <div className="table-header invoice-view-header">
            <div className="table-title">{viewMode === "calendar" ? "Invoice Calendar" : "Recent Invoices"}</div>
            <div className="search-box">
              <i className="ti ti-search" />
              <input
                type="text"
                placeholder="Search invoice, client, status..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="view-toggle">
              <button
                type="button"
                className={`view-toggle-btn${viewMode === "list" ? " active" : ""}`}
                onClick={() => setViewMode("list")}
              >
                <i className="ti ti-list" /> List
              </button>
              <button
                type="button"
                className={`view-toggle-btn${viewMode === "calendar" ? " active" : ""}`}
                onClick={() => setViewMode("calendar")}
              >
                <i className="ti ti-calendar" /> Calendar
              </button>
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
                checked={showWrittenOff}
                onChange={(e) => setShowWrittenOff(e.target.checked)}
              />
              <span>Show written off invoices</span>
            </label>
            <div className="table-actions">
              <button type="button" className="btn btn-ghost" onClick={refreshInvoices}>
                <i className="ti ti-refresh" /> Refresh
              </button>
              <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                <i className="ti ti-plus" /> Create Invoice
              </button>
            </div>
          </div>

          {viewMode === "list" ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Client</th>
                      <th>Date</th>
                      <th>Due</th>
                      <th>Amount</th>
                      <th>Invoice Status</th>
                      <th>Payment Status</th>
                      <th style={{ width: 100 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.length === 0 ? (
                      <tr className="empty-row">
                        <td colSpan={8}>No invoices match your search.</td>
                      </tr>
                    ) : (
                      currentPageInvoices.map((invoice) => (
                        <tr key={invoice.invoice_id} onClick={() => openDetailsModal(invoice)}>
                          <td>
                            <div className="client-cell">
                              <div>
                                <div className="client-name">{formatInvoiceId(invoice.invoice_id)}</div>
                                <div className="client-id">{formatDisplayDate(invoice.invoice_date)}</div>
                              </div>
                            </div>
                          </td>
                          <td>{invoice.client_name}</td>
                          <td>{formatDisplayDate(invoice.invoice_date)}</td>
                          <td>{formatDisplayDate(invoice.due_date)}</td>
                          <td className="amount-cell">{formatCurrency(invoice.total_amount)}</td>
                          <td>
                            <span className={`badge ${statusBadgeClass(getInvoiceStatus(invoice))}`}>
                              {formatInvoiceStatus(getInvoiceStatus(invoice))}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${paymentStatusBadgeClass(invoice.payment_status)}`}>
                              {formatPaymentStatus(invoice.payment_status)}
                            </span>
                          </td>
                          <td>
                            <div className="action-dots">
                              <button
                                type="button"
                                className="action-btn"
                                title="Edit Invoice"
                                disabled={!canEditInvoice(invoice)}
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
                                title={isAdminOrSuperAdmin ? "Void Invoice" : "Only Admins can void invoices"}
                                disabled={!canVoidInvoice(invoice) || !isAdminOrSuperAdmin}
                                onClick={(e) => {
                                  stopPropagation(e);
                                  openVoidMenu(invoice);
                                }}
                              >
                                <i className="ti ti-trash" />
                              </button>
                              <button
                                type="button"
                                className="action-btn"
                                title="Generate PDF"
                                disabled={invoice.invoice_status === "voided" || pdfLoadingId === invoice.invoice_id}
                                onClick={(e) => {
                                  stopPropagation(e);
                                  openPdfPreviewMenu(invoice);
                                }}
                              >
                                <i className={pdfLoadingId === invoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} />
                              </button>
                              <button
                                type="button"
                                className="action-btn"
                                title={canSendReminder(invoice) ? "Send Manual Reminder" : "Send the invoice through the invoice builder first"}
                                disabled={!canSendReminder(invoice)}
                                onClick={(e) => {
                                  stopPropagation(e);
                                  openReminderMenu(invoice, e);
                                }}
                              >
                                <i className="ti ti-mail-forward" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span className="footer-meta">
                  Showing <b>{visibleInvoiceStart}-{visibleInvoiceEnd}</b> of {filteredInvoices.length} invoices
                </span>
                <div className="page-nav">
                  <button
                    type="button"
                    className="page-btn"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={activeInvoicePage === 1}
                    aria-label="Previous invoice page"
                  >
                    <i className="ti ti-chevron-left" style={{ fontSize: 13 }} />
                  </button>
                  {Array.from({ length: totalInvoicePages }, (_, index) => index + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      className={`page-btn${activeInvoicePage === page ? " active" : ""}`}
                      onClick={() => setCurrentPage(page)}
                      aria-current={activeInvoicePage === page ? "page" : undefined}
                    >
                      {page}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="page-btn"
                    onClick={() => setCurrentPage((page) => Math.min(totalInvoicePages, page + 1))}
                    disabled={activeInvoicePage === totalInvoicePages}
                    aria-label="Next invoice page"
                  >
                    <i className="ti ti-chevron-right" style={{ fontSize: 13 }} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="calendar-view">
              <div className="calendar-toolbar">
                <div>
                  <div className="calendar-title">{getCalendarMonthLabel(calendarMonth)}</div>
                  <div className="calendar-summary">
                    <span className="calendar-summary-item">
                      <span className="calendar-summary-label">Total Invoices</span>
                      <span className="calendar-summary-value">{calendarMonthInvoices.length}</span>
                    </span>
                    <span className="calendar-summary-item">
                      <span className="calendar-summary-label">Total Due</span>
                      <span className="calendar-summary-value">{formatCurrency(monthTotalDue)}</span>
                    </span>
                  </div>
                </div>
                <div className="calendar-nav">
                  <button type="button" className="calendar-nav-btn" onClick={() => moveCalendarMonth(-1)}>
                    <i className="ti ti-chevron-left" /> Prev
                  </button>
                  <button
                    type="button"
                    className="calendar-nav-btn"
                    onClick={() => {
                      setSelectedCalendarDay(null);
                      setCalendarMonth(new Date());
                    }}
                  >
                    Today
                  </button>
                  <button type="button" className="calendar-nav-btn" onClick={() => moveCalendarMonth(1)}>
                    Next <i className="ti ti-chevron-right" />
                  </button>
                </div>
              </div>

              <div className="calendar-body">
                <div className="calendar-scroll">
                  <div className="calendar-grid">
                    {calendarDayNames.map((dayName) => (
                      <div key={dayName} className="calendar-weekday">
                        {dayName}
                      </div>
                    ))}

                    {calendarWeeks.map((week, weekIndex) =>
                      week.map((day, dayIndex) => {
                        if (!day) {
                          return <div key={`empty-${weekIndex}-${dayIndex}`} className="calendar-day calendar-day-empty" />;
                        }

                        const dayInvoices = calendarMonthInvoices.filter((invoice) => isSameCalendarDay(invoice.due_date, day));
                        const dayKey = day.toDateString();
                        const now = new Date();
                        const isToday = day.getFullYear() === now.getFullYear()
                          && day.getMonth() === now.getMonth()
                          && day.getDate() === now.getDate();

                        const isSelectedDay = Boolean(
                          selectedCalendarDay
                          && selectedCalendarDay.getFullYear() === day.getFullYear()
                          && selectedCalendarDay.getMonth() === day.getMonth()
                          && selectedCalendarDay.getDate() === day.getDate(),
                        );

                        const dayStatusCounts = ["paid", "overdue", "unpaid", "not sent", "voided", "written off"]
                          .map((status) => ({
                            status,
                            count: dayInvoices.filter((invoice) => getInvoiceStatus(invoice) === status).length,
                          }))
                          .filter((entry) => entry.count > 0);
                        const hasOverdueInvoice = dayInvoices.some((invoice) => getInvoiceStatus(invoice) === "overdue");
                        const hasDueInvoice = dayInvoices.some((invoice) => ["not sent", "unpaid"].includes(getInvoiceStatus(invoice)));
                        const dayCountClass = hasOverdueInvoice
                          ? "has-overdue"
                          : hasDueInvoice
                            ? "has-due"
                            : "";

                        return (
                          <div
                            key={dayKey}
                            className={`calendar-day${isToday ? " today" : ""}${isSelectedDay ? " selected" : ""}`}
                            onClick={() => setSelectedCalendarDay(day)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedCalendarDay(day);
                              }
                            }}
                          >
                            <div className="calendar-day-head">
                              <span className="calendar-day-number">{day.getDate()}</span>
                              <span className={`calendar-day-count ${dayCountClass}`.trim()}>{dayInvoices.length}</span>
                            </div>

                            <div className="calendar-day-dots">
                              {dayStatusCounts.map(({ status, count }) => (
                                <span
                                  key={status}
                                  className={`calendar-dot dot-${statusClassSuffix(status)}`}
                                  title={`${formatInvoiceStatus(status)}: ${count}`}
                                >
                                  {count}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      }),
                    )}
                  </div>
                </div>
                <aside className="calendar-sidebar">
                  <div className="calendar-sidebar-header">
                    <div className="calendar-sidebar-title">
                      {selectedCalendarDay
                        ? selectedCalendarDay.toLocaleDateString("en-US", {
                          weekday: "long",
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })
                        : "Day Details"}
                    </div>
                    <div className="calendar-sidebar-subtitle">
                      {selectedCalendarDay
                        ? `${selectedDayInvoices.length} invoice${selectedDayInvoices.length === 1 ? "" : "s"} due`
                        : "Select a day on the calendar to view its invoices"}
                    </div>
                  </div>
                  <div className="calendar-sidebar-list">
                    {selectedCalendarDay && selectedDayInvoices.length > 0
                      ? selectedDayInvoices.map((invoice) => (
                        <button
                          key={invoice.invoice_id}
                          type="button"
                          className="calendar-invoice-chip"
                          onClick={() => openDetailsModal(invoice)}
                        >
                          <div className="calendar-invoice-chip-top">
                            <span className="calendar-invoice-id">{formatInvoiceId(invoice.invoice_id)}</span>
                            <span className={`badge ${statusBadgeClass(getInvoiceStatus(invoice))}`}>
                              {formatInvoiceStatus(getInvoiceStatus(invoice))}
                            </span>
                          </div>
                          <div className="calendar-invoice-chip-meta">
                            <span>{invoice.client_name}</span>
                            <span className="amount-cell">{formatCurrency(invoice.total_amount)}</span>
                          </div>
                        </button>
                      ))
                      : (
                        <div className="calendar-sidebar-empty">
                          {selectedCalendarDay ? "No invoices due on this day." : "Click any date to see its invoices here."}
                        </div>
                      )}
                  </div>
                </aside>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Invoice Details Modal Overlay */}
      <div
        className={`modal-overlay${detailsModalOpen && selectedInvoice ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeDetailsModal();
        }}
      >
        <div className="modal invoice-form-create-modal">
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
                      <div style={{ fontWeight: 500 }}>{formatDisplayDate(selectedInvoice.invoice_date)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Due Date
                      </div>
                      <div style={{ fontWeight: 500 }}>{formatDisplayDate(selectedInvoice.due_date)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Invoice Status
                      </div>
                      <div>
                        <span className={`badge ${statusBadgeClass(getInvoiceStatus(selectedInvoice))}`}>
                          {formatInvoiceStatus(getInvoiceStatus(selectedInvoice))}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Payment Status
                      </div>
                      <div>
                        <span className={`badge ${paymentStatusBadgeClass(selectedInvoice.payment_status)}`}>
                          {formatPaymentStatus(selectedInvoice.payment_status)}
                        </span>
                      </div>
                    </div>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                        Payment status verification
                      </div>
                      <div className="status-control-row">
                        {["awaiting", "pending", "approved", "rejected"].map((pStatus) => (
                          <button
                            key={pStatus}
                            type="button"
                            className={`status-choice${(selectedInvoice.payment_status || "awaiting") === pStatus ? " active" : ""}`}
                            onClick={() => {
                              if (pStatus === "approved" || pStatus === "rejected") {
                                openVerifyModal(selectedInvoice, pStatus);
                              } else {
                                handleUpdatePaymentStatus(selectedInvoice.invoice_id, pStatus);
                              }
                            }}
                            disabled={paymentStatusLoading || !isAdminOrSuperAdmin}
                            title={isAdminOrSuperAdmin ? "" : "Only Admins can verify payment status"}
                          >
                            {formatPaymentStatus(pStatus)}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedInvoice.invoice_status === "voided" && selectedInvoice.void_reason && (
                      <div style={{ gridColumn: "1 / -1" }}>
                        <div style={{ fontSize: "11px", color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                          Void note
                        </div>
                        <div style={{ color: "var(--color-text-secondary)", fontSize: "13px", lineHeight: 1.5 }}>
                          {selectedInvoice.void_reason}
                        </div>
                      </div>
                    )}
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
                        <th style={{ textAlign: "center", width: "110px" }}>Type</th>
                        <th style={{ textAlign: "center", width: "80px" }}>Qty</th>
                        <th style={{ textAlign: "right", width: "120px" }}>Unit Price</th>
                        <th style={{ textAlign: "right", width: "120px" }}>Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.items && selectedInvoice.items.length > 0 ? (
                        selectedInvoice.items.map((item, index) => (
                          <tr key={index} style={{ cursor: "default" }}>
                            <td style={{ textAlign: "left", padding: "10px" }}>
                              <div style={{ fontWeight: 600 }}>{item.description}</div>
                              {item.item_type === "service" && (
                                <div style={{ color: "var(--color-text-tertiary)", fontSize: "11px", marginTop: "3px" }}>
                                  {item.frequency || "Service"}
                                </div>
                              )}
                            </td>
                            <td style={{ textAlign: "center", padding: "10px" }}>
                              <span className={`badge ${item.item_type === "service" ? "badge-pending" : "badge-ind"}`}>
                                {(item.item_type || "product").toString()}
                              </span>
                            </td>
                            <td style={{ textAlign: "center", padding: "10px" }}>
                              {item.item_type === "service" ? "1" : item.quantity}
                            </td>
                            <td style={{ textAlign: "right", padding: "10px" }} className="amount-cell">
                              {formatCurrency(item.item_type === "service" ? item.rate || item.unit_price : item.unit_price)}
                            </td>
                            <td style={{ textAlign: "right", padding: "10px" }} className="amount-cell">
                              {formatCurrency(
                                item.item_type === "service"
                                  ? (item.rate || item.unit_price) +
                                  (item.additional_charges || []).reduce(
                                    (sum, charge) => sum + Number(charge.quantity || 0) * Number(charge.price || 0),
                                    0,
                                  )
                                  : lineSubtotal(item.quantity, item.unit_price),
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} style={{ textAlign: "center", color: "var(--color-text-tertiary)", padding: "16px" }}>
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
                    disabled={selectedInvoice.invoice_status === "voided" || pdfLoadingId === selectedInvoice.invoice_id}
                    onClick={() => {
                      openPdfPreviewMenu(selectedInvoice);
                    }}
                  >
                    <i className={pdfLoadingId === selectedInvoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} /> PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title={canSendReminder(selectedInvoice) ? "Open Reminder Menu" : "Send the invoice through the invoice builder first"}
                    disabled={!canSendReminder(selectedInvoice)}
                    onClick={(e) => {
                      openReminderMenu(selectedInvoice, e);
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
              <button type="button" className="btn btn-primary" onClick={handleEditClick} disabled={!canEditInvoice(selectedInvoice)}>
                <i className="ti ti-edit" /> Edit Invoice
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* PDF Preview Modal Overlay */}
      <div
        className={`modal-overlay${pdfPreviewOpen && pdfPreviewInvoice ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closePdfPreviewMenu();
        }}
      >
        <div className="modal pdf-preview-modal">
          <div className="modal-header">
            <h2>PDF Preview — {pdfPreviewInvoice && formatInvoiceId(pdfPreviewInvoice.invoice_id)}</h2>
            <button type="button" className="panel-close" onClick={closePdfPreviewMenu}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body pdf-preview-body">
            {pdfPreviewInvoice && (
              <div className="pdf-preview-layout">
                <div className="pdf-preview-sheet">
                  <div className="pdf-preview-sheet-top">
                    <div className="pdf-preview-brand">
                      <div className="pdf-preview-logo">
                        <i className="ti ti-receipt-2" />
                      </div>
                      <div>
                        <div className="pdf-preview-company">{companyDisplayName}</div>
                        <div className="pdf-preview-subtitle">Invoice document preview</div>
                      </div>
                    </div>
                    <div className="pdf-preview-title-block">
                      <div className="pdf-preview-document-title">Invoice</div>
                      <div className="pdf-preview-document-number">{formatInvoiceId(pdfPreviewInvoice.invoice_id)}</div>
                    </div>
                  </div>

                  <div className="pdf-preview-summary-grid">
                    <div className="pdf-preview-summary-card">
                      <div className="pdf-preview-summary-label">Billed to</div>
                      <div className="pdf-preview-summary-value">{pdfPreviewInvoice.client_name}</div>
                      <div className="pdf-preview-summary-meta">{pdfPreviewInvoice.client_email}</div>
                    </div>

                    <div className="pdf-preview-summary-card">
                      <div className="pdf-preview-summary-label">Invoice details</div>
                      <div className="pdf-preview-summary-meta">Invoice date: {formatDisplayDate(pdfPreviewInvoice.invoice_date)}</div>
                      <div className="pdf-preview-summary-meta">Due date: {formatDisplayDate(pdfPreviewInvoice.due_date)}</div>
                      <div className="pdf-preview-summary-meta">Status: {formatInvoiceStatus(pdfPreviewInvoice.invoice_status)}</div>
                    </div>
                  </div>

                  <div className="pdf-preview-items-header">
                    <span>Item details</span>
                    <strong className="amount-cell">{formatCurrency(pdfPreviewInvoice.total_amount)}</strong>
                  </div>

                  <table className="pdf-preview-table">
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th>Type</th>
                        <th style={{ textAlign: "center" }}>Qty</th>
                        <th style={{ textAlign: "right" }}>Rate</th>
                        <th style={{ textAlign: "right" }}>Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pdfPreviewInvoice.items && pdfPreviewInvoice.items.length > 0 ? (
                        pdfPreviewInvoice.items.map((item, index) => (
                          <tr key={index}>
                            <td>
                              <div className="pdf-preview-item-name">{item.description}</div>
                              {item.item_type === "service" && (
                                <div className="pdf-preview-item-meta">
                                  {item.frequency || "Service"}
                                  {item.frequency !== "fixed" && item.total_number ? ` · ${item.total_number} ${serviceFrequencyUnit(item.frequency)}` : ""}
                                </div>
                              )}
                            </td>
                            <td>{item.item_type || "product"}</td>
                            <td style={{ textAlign: "center" }}>{item.item_type === "service" ? "1" : item.quantity}</td>
                            <td style={{ textAlign: "right" }} className="amount-cell">
                              {formatCurrency(item.item_type === "service" ? item.rate || item.unit_price : item.unit_price)}
                            </td>
                            <td style={{ textAlign: "right" }} className="amount-cell">
                              {formatCurrency(
                                item.item_type === "service"
                                  ? (item.frequency === "fixed"
                                    ? (item.rate || item.unit_price)
                                    : Number(item.total_number || 0) * Number(item.rate || item.unit_price)) +
                                  (item.additional_charges || []).reduce(
                                    (sum, charge) => sum + Number(charge.quantity || 0) * Number(charge.price || 0),
                                    0,
                                  )
                                  : lineSubtotal(item.quantity, item.unit_price),
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="pdf-preview-empty-row">No items to preview.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="pdf-preview-sidepanel">
                  <div className="pdf-preview-sidecard">
                    <div className="plan-summary-label">Ready to generate</div>
                    <div className="pdf-preview-sidecopy">
                      Review the branded invoice layout, billed-to details, and line-item breakdown before generating the PDF.
                    </div>
                  </div>

                  <div className="pdf-preview-sidecard">
                    <div className="plan-summary-label">Total amount due</div>
                    <div className="pdf-preview-total amount-cell">{formatCurrency(pdfPreviewInvoice.total_amount)}</div>
                  </div>

                  <div className="modal-footer-actions pdf-preview-actions">
                    <button type="button" className="btn btn-ghost" onClick={closePdfPreviewMenu}>Cancel</button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={pdfLoadingId === pdfPreviewInvoice.invoice_id}
                      onClick={() => handleGeneratePdf(pdfPreviewInvoice)}
                    >
                      <i className={pdfLoadingId === pdfPreviewInvoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} />
                      Generate PDF
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Void Invoice Modal Overlay */}
      <div
        className={`modal-overlay${voidMenuOpen && voidMenuInvoice ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeVoidMenu();
        }}
      >
        <div className="modal invoice-form-create-modal">
          <div className="modal-header">
            <h2>Void Invoice{voidMenuInvoice ? ` — ${formatInvoiceId(voidMenuInvoice.invoice_id)}` : ""}</h2>
            <button type="button" className="panel-close" onClick={closeVoidMenu}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body">
            {voidMenuInvoice && (
              <>
                <div className="section-divider">Invoice Summary</div>
                <div style={{ display: "grid", gap: "8px", marginBottom: "18px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 600 }}>{voidMenuInvoice.client_name}</div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>{voidMenuInvoice.client_email}</div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>
                    Status: {formatInvoiceStatus(voidMenuInvoice.invoice_status)}
                  </div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>
                    Total: {formatCurrency(voidMenuInvoice.total_amount)}
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="void_reason_menu">Void note</label>
                  <textarea
                    id="void_reason_menu"
                    value={voidReason}
                    onChange={(e) => setVoidReason(e.target.value)}
                    placeholder="Add a short note explaining why this invoice is voided"
                    rows={4}
                    disabled={!canVoidInvoice(voidMenuInvoice)}
                  />
                </div>
                <div className="plan-hint">
                  Voiding preserves this invoice and creates a replacement copy with the same details.
                </div>
              </>
            )}
          </div>
          <div className="modal-footer modal-footer-split">
            <div className="invoice-total-row">
              <span>Void Action</span>
              <strong>Replacement invoice will be created</strong>
            </div>
            <div className="modal-footer-actions">
              <button type="button" className="btn btn-ghost" onClick={closeVoidMenu}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleVoidInvoice(voidMenuInvoice)}
                disabled={!voidMenuInvoice || !canVoidInvoice(voidMenuInvoice) || voidActionLoading || !String(voidReason || "").trim()}
              >
                {voidActionLoading ? "Voiding..." : "Void Invoice"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Payment Verification Modal Overlay */}
      <div
        className={`modal-overlay${verifyModalOpen && verifyInvoice ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeVerifyModal();
        }}
      >
        <div className="modal invoice-form-create-modal">
          <div className="modal-header">
            <h2>
              {verifyTargetStatus === "approved" ? "Approve Payment" : "Reject Payment"}
              {verifyInvoice ? ` — ${formatInvoiceId(verifyInvoice.invoice_id)}` : ""}
            </h2>
            <button type="button" className="panel-close" onClick={closeVerifyModal}>
              <i className="ti ti-x" style={{ fontSize: 15 }} />
            </button>
          </div>
          <div className="modal-body">
            {verifyInvoice && (
              <>
                <div className="section-divider">Invoice Summary</div>
                <div style={{ display: "grid", gap: "8px", marginBottom: "18px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 600 }}>{verifyInvoice.client_name}</div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>{verifyInvoice.client_email}</div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>
                    Payment Status: {formatPaymentStatus(verifyInvoice.payment_status)}
                  </div>
                  <div style={{ color: "var(--color-text-secondary)", fontSize: "13px" }}>
                    Total: {formatCurrency(verifyInvoice.total_amount)}
                  </div>
                </div>

                {verifyTargetStatus === "approved" ? (
                  <div style={{ display: "grid", gap: "14px" }}>
                    <div className="plan-hint" style={{ marginBottom: 0 }}>
                      Record the payment details below. An email confirming the payment will be sent to the client.
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="verify_payment_date">Payment date</label>
                        <input
                          id="verify_payment_date"
                          type="date"
                          value={verifyPaymentDate}
                          onChange={(e) => setVerifyPaymentDate(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="verify_payment_method">Payment method</label>
                        <select
                          id="verify_payment_method"
                          value={verifyPaymentMethod}
                          onChange={(e) => setVerifyPaymentMethod(e.target.value)}
                        >
                          <option value="">Select method</option>
                          <option value="cash">Cash</option>
                          <option value="gcash">GCash</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="card">Card</option>
                        </select>
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="verify_amount_paid">Amount paid</label>
                        <input
                          id="verify_amount_paid"
                          type="number"
                          min="0"
                          step="0.01"
                          value={verifyAmountPaid}
                          onChange={(e) => setVerifyAmountPaid(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="verify_reference_number">Reference number</label>
                        <input
                          id="verify_reference_number"
                          type="text"
                          value={verifyReferenceNumber}
                          onChange={(e) => setVerifyReferenceNumber(e.target.value)}
                          placeholder="e.g. OR-2026-0001"
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="verify_proof_of_payment">Proof of payment (optional)</label>
                      <select
                        id="verify_proof_of_payment"
                        value={verifyProofUrl}
                        onChange={(e) => setVerifyProofUrl(e.target.value)}
                      >
                        <option value="">None — no proof selected</option>
                        {verifyReplyImages.map((att, idx) => (
                          <option key={att.attachment_id || idx} value={att.file_url}>
                            {att.file_name || `Reply image ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                      {verifyReplyImages.length === 0 && (
                        <div style={{ fontSize: "12px", color: "var(--color-text-tertiary)", marginTop: "4px" }}>
                          No images from client replies available for this invoice.
                        </div>
                      )}
                      {verifyProofUrl && (
                        <div style={{ marginTop: "8px" }}>
                          <img
                            src={verifyProofUrl}
                            alt="Proof of payment preview"
                            style={{ maxWidth: "100%", maxHeight: "140px", borderRadius: "6px", border: "1px solid var(--color-border)" }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="form-group">
                    <label htmlFor="verify_reject_message">Rejection message</label>
                    <textarea
                      id="verify_reject_message"
                      value={verifyMessage}
                      onChange={(e) => setVerifyMessage(e.target.value)}
                      placeholder="Explain why the payment was rejected"
                      rows={4}
                    />
                  </div>
                )}
              </>
            )}
          </div>
          <div className="modal-footer modal-footer-split">
            <div className="invoice-total-row">
              <span>Verification Action</span>
              <strong>
                {verifyTargetStatus === "approved"
                  ? "Client will be notified by email"
                  : "Client will receive the message by email"}
              </strong>
            </div>
            <div className="modal-footer-actions">
              <button type="button" className="btn btn-ghost" onClick={closeVerifyModal}>Cancel</button>
              <button
                type="button"
                className={`btn ${verifyTargetStatus === "rejected" ? "btn-danger" : "btn-primary"}`}
                onClick={handleVerifyConfirm}
                disabled={!verifyInvoice || verifyLoading || (verifyTargetStatus === "rejected" && !String(verifyMessage || "").trim())}
              >
                {verifyLoading
                  ? "Sending..."
                  : verifyTargetStatus === "approved"
                    ? "Approve & Send"
                    : "Reject & Send"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Invoice Modal Overlay */}
      <div className={`modal-overlay${modalOpen ? " open" : ""}`} onClick={handleModalOverlayClick}>
        <div className="modal invoice-form-create-modal">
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
                    disabled={editingInvoiceId && !canEditSelectedInvoice}
                  >
                    <option value="">Select client...</option>
                    {clients.map((client) => {
                      const isArchived = Boolean(client.deleted_at);
                      return (
                        <option key={client.customer_id} value={client.customer_id} disabled={isArchived}>
                          {getDisplayName(client)}{isArchived ? " (Archived)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="invoice_date">Invoice Date</label>
                  <input
                    id="invoice_date"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    disabled={editingInvoiceId && !canEditSelectedInvoice}
                  />
                </div>
              </div>
              <div className="section-divider">Line Items</div>
              <div className="line-item-list">
                {lineItems.map((item, index) => (
                  <div key={index} className="line-item-card">
                    <div className="line-item-card-header">
                      <div>
                        <div className="line-item-card-title">Line item {index + 1}</div>
                        <div className="line-item-card-subtitle">
                          Add a product or a service with optional charge breakdowns.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="action-btn"
                        title="Remove row"
                        onClick={() => removeLineItem(index)}
                        disabled={editingInvoiceId && !canEditSelectedInvoice}
                      >
                        <i className="ti ti-trash" />
                      </button>
                    </div>

                    <div className="line-item-grid">
                      <div className="form-group">
                        <label htmlFor={`item_type_${index}`}>Item type</label>
                        <select
                          id={`item_type_${index}`}
                          value={item.item_type}
                          onChange={(e) => updateLineItem(index, "item_type", e.target.value)}
                          disabled={editingInvoiceId && !canEditSelectedInvoice}
                        >
                          {ITEM_TYPES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group line-item-description-group">
                        <label htmlFor={`item_description_${index}`}>Description</label>
                        <input
                          id={`item_description_${index}`}
                          type="text"
                          placeholder="Item description"
                          value={item.description}
                          maxLength={255}
                          onChange={(e) => updateLineItem(index, "description", e.target.value)}
                          disabled={editingInvoiceId && !canEditSelectedInvoice}
                        />
                      </div>

                      {isServiceItem(item) ? (
                        <>
                          <div className="form-group">
                            <label htmlFor={`item_frequency_${index}`}>Frequency</label>
                            <select
                              id={`item_frequency_${index}`}
                              value={item.frequency}
                              onChange={(e) => updateLineItem(index, "frequency", e.target.value)}
                              disabled={editingInvoiceId && !canEditSelectedInvoice}
                            >
                              {SERVICE_FREQUENCIES.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="form-group">
                            <label htmlFor={`item_rate_${index}`}>{serviceChargeLabel(item.frequency)}</label>
                            <input
                              id={`item_rate_${index}`}
                              type="number"
                              min="0"
                              max="999999999" //999k rate limit
                              step="0.01"
                              value={item.rate}
                              onChange={(e) => updateLineItem(index, "rate", clampNumber(e.target.value, 0, 999999999))}
                              disabled={editingInvoiceId && !canEditSelectedInvoice}
                            />
                          </div>

                          <div className="form-group">
                            <label htmlFor={`item_total_number_${index}`}>{serviceTotalLabel(item.frequency)}</label>
                            <input
                              id={`item_total_number_${index}`}
                              type="number"
                              min="0"
                              max="999"
                              step="1"
                              placeholder={item.frequency === "fixed" ? "N/A" : "0"}
                              value={item.frequency === "fixed" ? "" : item.total_number}
                              onChange={(e) => updateLineItem(index, "total_number", clampNumber(e.target.value, 0, 999))}
                              disabled={item.frequency === "fixed" || (editingInvoiceId && !canEditSelectedInvoice)}
                            />
                          </div>

                          <div className="service-charge-block">
                            <div className="service-charge-block-header">
                              <div>
                                <div className="service-charge-title">Additional charges</div>
                                <div className="service-charge-subtitle">
                                  Add extra billable items inside this service.
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost service-charge-add"
                                onClick={() => addAdditionalCharge(index)}
                                disabled={editingInvoiceId && !canEditSelectedInvoice}
                              >
                                <i className="ti ti-plus" /> Add charge
                              </button>
                            </div>

                            <div className="service-charge-list">
                              {(item.additional_charges || []).map((charge, chargeIndex) => (
                                <div key={chargeIndex} className="service-charge-row">
                                  <div className="form-group">
                                    <label>Name</label>
                                    <input
                                      type="text"
                                      placeholder="Charge name"
                                      value={charge.name}
                                      maxLength={255}
                                      onChange={(e) =>
                                        updateAdditionalCharge(index, chargeIndex, "name", e.target.value)
                                      }
                                      disabled={editingInvoiceId && !canEditSelectedInvoice}
                                    />
                                  </div>
                                  <div className="form-group">
                                    <label>Qty</label>
                                    <input
                                      type="number"
                                      min="0"
                                      max="999"
                                      step="1"
                                      value={charge.quantity}
                                      onChange={(e) =>
                                        updateAdditionalCharge(index, chargeIndex, "quantity", clampNumber(e.target.value, 0, 999))
                                      }
                                      disabled={editingInvoiceId && !canEditSelectedInvoice}
                                    />
                                  </div>
                                  <div className="form-group">
                                    <label>Price</label>
                                    <input
                                      type="number"
                                      min="0"
                                      max="999999999"
                                      step="0.01"
                                      value={charge.price}
                                      onChange={(e) =>
                                        updateAdditionalCharge(index, chargeIndex, "price", clampNumber(e.target.value, 0, 999999999))
                                      }
                                      disabled={editingInvoiceId && !canEditSelectedInvoice}
                                    />
                                  </div>
                                  <div className="service-charge-total amount-cell">
                                    {formatCurrency(getServiceAdditionalChargeSubtotal(charge))}
                                  </div>
                                  <button
                                    type="button"
                                    className="action-btn"
                                    title="Remove additional charge"
                                    onClick={() => removeAdditionalCharge(index, chargeIndex)}
                                    disabled={editingInvoiceId && !canEditSelectedInvoice}
                                  >
                                    <i className="ti ti-trash" />
                                  </button>
                                </div>
                              ))}
                              {(item.additional_charges || []).length === 0 && (
                                <div className="service-charge-empty">No additional charges yet.</div>
                              )}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="form-group">
                            <label htmlFor={`item_quantity_${index}`}>Qty</label>
                            <input
                              id={`item_quantity_${index}`}
                              type="number"
                              min="0"
                              max="999"
                              step="1"
                              value={item.quantity}
                              onChange={(e) => updateLineItem(index, "quantity", clampNumber(e.target.value, 0, 999))}
                              disabled={editingInvoiceId && !canEditSelectedInvoice}
                            />
                          </div>
                          <div className="form-group">
                            <label htmlFor={`item_unit_price_${index}`}>Unit Price</label>
                            <input
                              id={`item_unit_price_${index}`}
                              type="number"
                              min="0"
                              max="999999999"
                              step="0.01"
                              value={item.unit_price}
                              onChange={(e) => updateLineItem(index, "unit_price", clampNumber(e.target.value, 0, 999999999))}
                              disabled={editingInvoiceId && !canEditSelectedInvoice}
                            />
                          </div>
                        </>
                      )}

                      <div className="line-item-subtotal-panel">
                        <span>Subtotal</span>
                        <strong className="amount-cell">{formatCurrency(getLineItemSubtotal(item))}</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-ghost line-items-add" onClick={addLineItem} disabled={editingInvoiceId && !canEditSelectedInvoice}>
                <i className="ti ti-plus" /> Add line item
              </button>
              <div className="due-date-section">
                <div className="due-date-row-inline">
                  <div className="form-group" style={{ minWidth: 240 }}>
                    <label htmlFor="due_date">Due Date</label>
                    <input
                      id="due_date"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      disabled={editingInvoiceId && !canEditSelectedInvoice}
                    />
                  </div>

                  {editingInvoiceId && canEditSelectedInvoice && (
                    <div className="form-group">
                      <label htmlFor="invoice_status">Status</label>
                      <select
                        id="invoice_status"
                        value={invoiceStatus}
                        onChange={(e) => setInvoiceStatus(e.target.value)}
                      >
                        <option value="not sent">Not Sent</option>
                        <option value="unpaid">Unpaid</option>
                        <option value="paid">Paid</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer modal-footer-split">
              <div className="invoice-total-row" style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
                <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
                  Subtotal: {formatCurrency(invoiceTotal)}
                  {(() => {
                    const activeVatPercentage = editingInvoiceId ? Number(selectedInvoice?.vat_percentage ?? 0) : companyVatPercentage;
                    return activeVatPercentage > 0 ? (
                      <span style={{ marginLeft: 10 }}>
                        + VAT ({activeVatPercentage}%): {formatCurrency((invoiceTotal * activeVatPercentage) / 100)}
                      </span>
                    ) : null;
                  })()}
                </div>
                <div>
                  <span style={{ marginRight: 6 }}>Invoice Total</span>
                  <strong className="amount-cell">
                    {(() => {
                      const activeVatPercentage = editingInvoiceId ? Number(selectedInvoice?.vat_percentage ?? 0) : companyVatPercentage;
                      return formatCurrency(invoiceTotal + (activeVatPercentage > 0 ? (invoiceTotal * activeVatPercentage) / 100 : 0));
                    })()}
                  </strong>
                </div>
              </div>
              <div className="modal-footer-actions">
                <button type="button" className="btn btn-ghost" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={editingInvoiceId && !canEditSelectedInvoice}>
                  <i className="ti ti-check" /> Save Invoice
                </button>
                {!editingInvoiceId && (
                  <button type="submit" className="btn" onClick={() => { isPrintAction.current = true; }} style={{ background: "#EAF3DE", color: "#2A6E1A", border: "1px solid #C3E0BE" }}>
                    <i className="ti ti-printer" /> Save & Print
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Reminder Menu Overlay */}
      <div
        className={`reminder-menu-overlay${reminderMenuOpen ? " open" : ""}`}
        onClick={handleReminderOverlayClick}
      >
        {reminderMenuOpen && reminderInvoice && (
          <div
            className="reminder-menu"
            style={{ top: reminderMenuPosition.top, left: reminderMenuPosition.left }}
            onClick={stopPropagation}
          >
            <div className="reminder-menu-header">
              <div>
                <div className="reminder-menu-title">Reminder menu</div>
                <div className="reminder-menu-subtitle">
                  {formatInvoiceId(reminderInvoice.invoice_id)} · {reminderInvoice.client_email}
                </div>
              </div>
              <button type="button" className="panel-close" onClick={closeReminderMenu}>
                <i className="ti ti-x" style={{ fontSize: 15 }} />
              </button>
            </div>

            <div className="reminder-menu-tabs">
              <button
                type="button"
                className={`reminder-menu-tab${reminderMenuTab === "reminders" ? " active" : ""}`}
                onClick={() => setReminderMenuTab("reminders")}
              >
                <i className="ti ti-mail-forward" /> Reminders
              </button>
              <button
                type="button"
                className={`reminder-menu-tab${reminderMenuTab === "notifications" ? " active" : ""}`}
                onClick={() => setReminderMenuTab("notifications")}
              >
                <i className="ti ti-bell" /> Notifications
                {notificationsHistory.filter((n) => !n.is_read).length > 0 && (
                  <span className="reminder-menu-tab-badge">
                    {notificationsHistory.filter((n) => !n.is_read).length}
                  </span>
                )}
              </button>
            </div>

            <div className="reminder-menu-body">
              {reminderMenuTab === "reminders" ? (
                <>
                  <div className="reminder-menu-section">
                    <div className="reminder-menu-section-label">History</div>
                    {reminderMenuLoading ? (
                      <div className="reminder-menu-empty">Loading reminder history...</div>
                    ) : reminderMenuHistory.length > 0 ? (
                      <div className="reminder-history-list">
                        {reminderMenuHistory.map((reminder) => {
                          const displayStatus = getReminderStatus(reminder);
                          const errorMessage = getReminderErrorMessage(reminder);
                          const badgeClass = displayStatus === "FAILED" ? "failed" : reminder.status || "pending";

                          return (
                            <div key={reminder.reminder_id} className="reminder-history-item">
                              <div className="reminder-history-topline">
                                <strong>{formatReminderLabel(reminder.reminder_type)}</strong>
                                <span className={`reminder-status reminder-status-${badgeClass}`}>
                                  {displayStatus}
                                </span>
                              </div>
                              <div className="reminder-history-meta">
                                {formatReminderTimestamp(reminder)} · {reminder.recipient_email}
                              </div>
                              {errorMessage && (
                                <div className="reminder-history-error">{errorMessage}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="reminder-menu-empty">No reminders have been sent yet.</div>
                    )}
                  </div>

                  <div className="reminder-menu-section">
                    <div className="reminder-menu-section-label">Actions</div>
                    <div className="reminder-action-list">
                      {REMINDER_ACTIONS.map((action) => (
                        <button
                          key={action.value}
                          type="button"
                          className="reminder-action-card"
                          onClick={() => handleReminderAction(action.value)}
                          disabled={reminderActionLoading === action.value}
                        >
                          <div className="reminder-action-card-topline">
                            <span>{action.label}</span>
                            {reminderActionLoading === action.value && (
                              <i className="ti ti-loader reminder-spinner" />
                            )}
                          </div>
                          <div className="reminder-action-card-meta">{action.description}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="reminder-menu-section">
                  <div className="reminder-menu-section-label">Notifications</div>
                  {notificationsLoading ? (
                    <div className="reminder-menu-empty">Loading notifications...</div>
                  ) : notificationsHistory.length > 0 ? (
                    <div className="notification-list">
                      {notificationsHistory.map((reply) => (
                        <div
                          key={reply.reply_id}
                          className={`notification-item${reply.is_read ? " read" : ""}`}
                        >
                          <div className="notification-topline">
                            <strong>{reply.from_name || reply.from_email || "Client"}</strong>
                            {!reply.is_read && (
                              <span className="notification-unread-dot" title="Unread" />
                            )}
                          </div>
                          {reply.subject && (
                            <div className="notification-subject">{reply.subject}</div>
                          )}
                          {reply.snippet && (
                            <div className="notification-snippet">{reply.snippet}</div>
                          )}
                          {reply.attachments && reply.attachments.length > 0 && (
                            <div className="notification-attachments">
                              {reply.attachments.map((att) => (
                                <div key={att.attachment_id} className="notification-thumb-wrap">
                                  <a
                                    className="notification-thumb"
                                    href={att.file_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={att.file_name}
                                  >
                                    <img src={att.file_url} alt={att.file_name} loading="lazy" />
                                  </a>
                                  <Show when={(has) => has({ role: "org:admin" })}>
                                    <button
                                      type="button"
                                      className={`notification-thumb-delete${confirmDeleteAttachmentId === att.attachment_id ? " confirm" : ""
                                        }`}
                                      title={
                                        confirmDeleteAttachmentId === att.attachment_id
                                          ? "Click again to delete this attachment"
                                          : "Delete attachment"
                                      }
                                      disabled={deletingAttachmentId === att.attachment_id}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleDeleteAttachment(reply, att);
                                      }}
                                    >
                                      {deletingAttachmentId === att.attachment_id ? (
                                        <i className="ti ti-loader" />
                                      ) : (
                                        <i className="ti ti-trash" />
                                      )}
                                    </button>
                                  </Show>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="notification-meta">
                            {formatReplySource(reply.reply_type)} · {formatReminderTimestamp(reply)} · {reply.from_email}
                          </div>
                          {!reply.is_read && (
                            <button
                              type="button"
                              className="notification-ack-btn"
                              disabled={acknowledgingReplyId === reply.reply_id}
                              onClick={() => handleAcknowledgeNotification(reply.reply_id)}
                            >
                              {acknowledgingReplyId === reply.reply_id
                                ? "Acknowledging…"
                                : "Acknowledge"}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="reminder-menu-empty">
                      No notifications yet. Client replies to your invoice and reminder emails will appear here.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* FILTER & SORT MODAL */}
      <div className={`modal-overlay${filterModalOpen ? " open" : ""}`} onClick={handleFilterOverlayClick}>
        <div className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-adjustments-horizontal" style={{ fontSize: 18, color: "var(--color-primary)" }} />
              Filter & Sort Invoices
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
                <button
                  type="button"
                  className={`filter-option-card${draftSortBy === "status" ? " selected" : ""}`}
                  onClick={() => setDraftSortBy("status")}
                >
                  <i className="ti ti-badge" /> Status
                </button>
                <button
                  type="button"
                  className={`filter-option-card${draftSortBy === "due_date" ? " selected" : ""}`}
                  onClick={() => setDraftSortBy("due_date")}
                >
                  <i className="ti ti-clock" /> Due Date
                </button>
              </div>
            </div>

            {viewMode === "calendar" && draftSortBy === "status" ? (
              <div className="filter-modal-section">
                <div className="filter-modal-label">
                  <i className="ti ti-calendar-event" style={{ fontSize: 16 }} /> Calendar Status Visibility
                </div>
                <div className="status-filter-grid">
                  {INVOICE_STATUS_FILTER_OPTIONS.map((option) => {
                    const selected = draftCalendarStatusFilters.includes(option.value);
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={`filter-option-card${selected ? " selected" : ""}`}
                        onClick={() => toggleDraftCalendarStatus(option.value)}
                      >
                        <i className={`ti ${selected ? "ti-check" : "ti-square"}`} /> {option.label}
                      </button>
                    );
                  })}
                </div>
                <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setDraftCalendarStatusFilters(INVOICE_STATUS_FILTER_OPTIONS.map((option) => option.value))}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setDraftCalendarStatusFilters([])}
                  >
                    Clear all
                  </button>
                </div>
              </div>
            ) : null}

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
    </AppShell>
  );
}
