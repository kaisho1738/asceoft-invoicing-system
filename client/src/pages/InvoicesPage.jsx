import { useEffect, useMemo, useRef, useState } from "react";
import { Show, useAuth } from "../auth";
import {
  fetchClients,
  fetchAllInvoices,
  createInvoice,
  updateInvoice,
  voidInvoice,
  fetchInvoiceReminders,
  createInvoiceReminder,
} from "../api";
import AppShell from "../components/AppShell";
import { REMINDER_TEMPLATE, SEED_INVOICES } from "../data/mockInvoices";
import {
  addDaysISO,
  formatCurrency,
  formatDisplayDate,
  formatInvoiceId,
  getDisplayName,
  lineSubtotal,
  matchesInvoiceSearch,
  todayISO,
} from "../utils/formatters";

const REMINDER_ACTIONS = [
  {
    value: "automatic_7_days_before_due_date",
    label: "Automatically send reminder 7 days before due date",
    description: "Creates a pending reminder rule for seven days before the due date.",
  },
  {
    value: "automatic_1_day_before_due_date",
    label: "Automatically send reminder 1 day before due date",
    description: "Creates a pending reminder rule for one day before the due date.",
  },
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

function formatReminderLabel(reminderType) {
  if (reminderType === "automatic_7_days_before_due_date") {
    return "Automatically send reminders 7 day before due date";
  }
  if (reminderType === "automatic_1_day_before_due_date") {
    return "Automatically send reminder 1 day before due date";
  }
  return "Send reminder now";
}

function formatReminderStatus(status) {
  if (status === "sent") return "Sent";
  if (status === "pending") return "Pending";
  return status || "Unknown";
}

function formatReminderTimestamp(reminder) {
  const value = reminder.sent_at || reminder.created_at;
  if (!value) return "Just now";
  return new Intl.DateTimeFormat([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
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

//Updated to provide date exactly as inputted
function addToISODate(dateISO, { days = 0, months = 0, years = 0 } = {}) {
  const date = new Date(`${dateISO}T00:00:00`);
  date.setDate(date.getDate() + days);
  date.setMonth(date.getMonth() + months);
  date.setFullYear(date.getFullYear() + years);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getInstallmentUnit(paymentPlan) {
  if (paymentPlan === "weekly_installment") return "weeks";
  if (paymentPlan === "monthly_installment") return "months";
  if (paymentPlan === "annual_installment") return "years";
  return "";
}

function getPaymentPlanLabel(paymentPlan) {
  if (paymentPlan === "buy_now_pay_later") return "Buy now, pay later";
  if (paymentPlan === "pay_as_you_order") return "Pay-as-you-order";
  if (paymentPlan === "weekly_installment") return "Weekly installment";
  if (paymentPlan === "monthly_installment") return "Monthly installment";
  if (paymentPlan === "annual_installment") return "Annual installment";
  return "";
}

function isInstallmentPlan(paymentPlan) {
  return paymentPlan === "weekly_installment" || paymentPlan === "monthly_installment" || paymentPlan === "annual_installment";
}

function getPaymentPlanDueDate({ paymentPlan, invoiceDate, buyNowDueMode, buyNowDueOffset, installmentDuration }) {
  if (!invoiceDate) return "";

  if (paymentPlan === "pay_as_you_order") {
    return invoiceDate;
  }

  if (paymentPlan === "buy_now_pay_later") {
    if (buyNowDueMode === "automatic") {
      return buyNowDueOffset === "after 30 days"
        ? addToISODate(invoiceDate, { days: 30 })
        : addToISODate(invoiceDate, { days: 7 });
    }

    return null;
  }

  if (paymentPlan === "weekly_installment") {
    return addToISODate(invoiceDate, { days: Number(installmentDuration || 0) * 7 });
  }

  if (paymentPlan === "monthly_installment") {
    return addToISODate(invoiceDate, { months: Number(installmentDuration || 0) });
  }

  if (paymentPlan === "annual_installment") {
    return addToISODate(invoiceDate, { years: Number(installmentDuration || 0) });
  }

  return null;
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
  if (status === "partial") return "badge-pending";
  if (status === "not sent") return "badge-not-sent";
  if (status === "voided") return "badge-ind";
  return "badge-ind";
}

function formatInvoiceStatus(status) {
  if (status === "paid") return "Paid";
  if (status === "overdue") return "Overdue";
  if (status === "partial") return "Partial";
  if (status === "not sent") return "Not sent";
  if (status === "voided") return "Voided";
  if (status === "cancelled") return "Cancelled";
  return status || "Partial";
}

function canEditInvoice(invoice) {
  return invoice?.status === "not sent";
}

function canVoidInvoice(invoice) {
  return invoice?.status === "not sent";
}

export default function InvoicesPage() {
  const { isSignedIn, orgId, orgSlug, getToken } = useAuth();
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
  const [paymentPlan, setPaymentPlan] = useState("buy_now_pay_later");
  const [buyNowDueMode, setBuyNowDueMode] = useState("manual");
  const [buyNowDueOffset, setBuyNowDueOffset] = useState("after 7 days");
  const [installmentDownpaymentType, setInstallmentDownpaymentType] = useState("flat");
  const [installmentDownpaymentValue, setInstallmentDownpaymentValue] = useState("");
  const [installmentDuration, setInstallmentDuration] = useState(1);
  const [sendReminderImmediately, setSendReminderImmediately] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidActionLoading, setVoidActionLoading] = useState(false);

  // Details Modal States
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState(null);
  const [invoiceStatus, setInvoiceStatus] = useState("partial");
  const refreshMessageTimer = useRef(null);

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
    if (!searchQuery.trim()) return invoices;
    return invoices.filter((inv) => matchesInvoiceSearch(inv, searchQuery));
  }, [invoices, searchQuery]);

  const totalInvoicePages = Math.max(1, Math.ceil(filteredInvoices.length / INVOICES_PER_PAGE));
  const activeInvoicePage = Math.min(currentPage, totalInvoicePages);
  const currentPageInvoices = useMemo(() => {
    const startIndex = (activeInvoicePage - 1) * INVOICES_PER_PAGE;
    return filteredInvoices.slice(startIndex, startIndex + INVOICES_PER_PAGE);
  }, [filteredInvoices, activeInvoicePage]);
  const visibleInvoiceStart = filteredInvoices.length === 0 ? 0 : (activeInvoicePage - 1) * INVOICES_PER_PAGE + 1;
  const visibleInvoiceEnd = Math.min(activeInvoicePage * INVOICES_PER_PAGE, filteredInvoices.length);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalInvoicePages));
  }, [totalInvoicePages]);

  const partialCount = useMemo(
    () => invoices.filter((inv) => inv.status === "partial").length,
    [invoices],
  );

  const overdueTotal = useMemo(
    () =>
      invoices
        .filter((inv) => inv.status === "overdue")
        .reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0),
    [invoices],
  );

  const invoiceTotal = useMemo(
    () => lineItems.reduce((sum, item) => sum + getLineItemSubtotal(item), 0),
    [lineItems],
  );

  const companyDisplayName = useMemo(() => formatOrganizationName(orgSlug), [orgSlug]);

  const installmentDownpaymentAmount = useMemo(() => {
    if (!isInstallmentPlan(paymentPlan)) return 0;
    const rawValue = Number(installmentDownpaymentValue || 0);
    if (installmentDownpaymentType === "percentage") {
      return (invoiceTotal * rawValue) / 100;
    }
    return rawValue;
  }, [paymentPlan, installmentDownpaymentType, installmentDownpaymentValue, invoiceTotal]);

  const installmentRemainingAmount = useMemo(
    () => Math.max(invoiceTotal - installmentDownpaymentAmount, 0),
    [invoiceTotal, installmentDownpaymentAmount],
  );

  const installmentPerPaymentAmount = useMemo(() => {
    const duration = Number(installmentDuration || 0);
    if (!duration || !isInstallmentPlan(paymentPlan)) return 0;
    return installmentRemainingAmount / duration;
  }, [paymentPlan, installmentDuration, installmentRemainingAmount]);

  const canEditSelectedInvoice = !editingInvoiceId || canEditInvoice(selectedInvoice);

  const computedDueDate = useMemo(
    () => getPaymentPlanDueDate({
      paymentPlan,
      invoiceDate,
      buyNowDueMode,
      buyNowDueOffset,
      installmentDuration,
    }),
    [paymentPlan, invoiceDate, buyNowDueMode, buyNowDueOffset, installmentDuration],
  );

  const paymentPlanUnit = getInstallmentUnit(paymentPlan);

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

  useEffect(() => {
    if (paymentPlan === "buy_now_pay_later") {
      if (buyNowDueMode === "automatic") {
        setDueDate(computedDueDate || dueDate);
      }
      return;
    }

    if (paymentPlan === "pay_as_you_order") {
      setDueDate(invoiceDate);
      return;
    }

    if (isInstallmentPlan(paymentPlan)) {
      setDueDate(computedDueDate || dueDate);
    }
  }, [paymentPlan, buyNowDueMode, computedDueDate, invoiceDate]);

  function resetCreateForm() {
    setSelectedClientId("");
    setInvoiceDate(todayISO());
    setDueDate(addDaysISO(30));
    setLineItems([createLineItem()]);
    setPaymentPlan("buy_now_pay_later");
    setBuyNowDueMode("manual");
    setBuyNowDueOffset("after 7 days");
    setInstallmentDownpaymentType("flat");
    setInstallmentDownpaymentValue("");
    setInstallmentDuration(1);
    setInvoiceStatus("partial");
    setEditingInvoiceId(null);
    setSendReminderImmediately(false);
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
    return dueDate && dueDate < todayISO() ? "overdue" : baseStatus;
  }

  function handlePaymentPlanChange(value) {
    setPaymentPlan(value);

    if (value === "pay_as_you_order") {
      setDueDate(invoiceDate);
      return;
    }

    if (isInstallmentPlan(value)) {
      setDueDate(getPaymentPlanDueDate({
        paymentPlan: value,
        invoiceDate,
        buyNowDueMode,
        buyNowDueOffset,
        installmentDuration,
      }) || dueDate);
      return;
    }

    if (value === "buy_now_pay_later" && buyNowDueMode === "automatic") {
      setDueDate(getPaymentPlanDueDate({
        paymentPlan: value,
        invoiceDate,
        buyNowDueMode,
        buyNowDueOffset,
        installmentDuration,
      }) || dueDate);
    }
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

    if (paymentPlan === "buy_now_pay_later" && buyNowDueMode === "manual" && !dueDate) {
      setError("Set a due date for buy now, pay later invoices");
      return;
    }

    if (isInstallmentPlan(paymentPlan)) {
      const duration = Number(installmentDuration || 0);
      if (duration <= 0) {
        setError("Set an installment duration greater than zero");
        return;
      }

      if (installmentDownpaymentType === "percentage") {
        const percentage = Number(installmentDownpaymentValue || 0);
        if (percentage < 0 || percentage > 100) {
          setError("Percentage downpayment must be between 0 and 100");
          return;
        }
      } else if (Number(installmentDownpaymentValue || 0) < 0) {
        setError("Flat downpayment cannot be negative");
        return;
      }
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
        status: editingInvoiceId ? invoiceStatus : getEffectiveInvoiceStatus("partial"),
        items: validItems,
        send_reminder_immediately: !editingInvoiceId && sendReminderImmediately,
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

  function openPdfPreviewMenu(invoice) {
    setPdfPreviewInvoice(invoice);
    setPdfPreviewOpen(true);
    setError("");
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
  }

  async function openReminderMenu(invoice, event) {
    const triggerRect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 420;
    const left = Math.min(
      Math.max(triggerRect.right - menuWidth, 12),
      window.innerWidth - menuWidth - 12,
    );
    const top = Math.min(triggerRect.bottom + 10, window.innerHeight - 24);

    setReminderInvoice(invoice);
    setReminderMenuPosition({ top, left });
    setReminderMenuOpen(true);
    setReminderMenuLoading(true);
    setReminderMenuHistory([]);

    try {
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const reminders = await fetchInvoiceReminders(token, invoice.invoice_id);
      setReminderMenuHistory(reminders);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setReminderMenuLoading(false);
    }
  }

  async function handleReminderAction(reminderType) {
    if (!reminderInvoice) return;

    try {
      setReminderActionLoading(reminderType);
      const token = await getToken();
      if (!token) throw new Error("Unable to load Clerk token");

      const reminder = await createInvoiceReminder(token, reminderInvoice.invoice_id, {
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
    setInvoiceStatus(invoice.status === "not sent" ? "partial" : invoice.status);
    setEditingInvoiceId(invoice.invoice_id);
    setPaymentPlan("buy_now_pay_later");
    setBuyNowDueMode("manual");
    setBuyNowDueOffset("after 7 days");
    setInstallmentDownpaymentType("flat");
    setInstallmentDownpaymentValue("");
    setInstallmentDuration(1);
    setSendReminderImmediately(false);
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
      setError("Only not sent invoices can be voided");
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

      const result = await voidInvoice(token, invoice.invoice_id, { void_reason: trimmedReason });
      setInvoices((prev) => [
        result.replacement_invoice,
        result.voided_invoice,
        ...prev.filter((inv) => inv.invoice_id !== invoice.invoice_id),
      ]);
      if (selectedInvoice?.invoice_id === invoice.invoice_id) {
        setSelectedInvoice(result.voided_invoice);
      }
      setMessage(`Invoice ${formatInvoiceId(invoice.invoice_id)} voided and replacement created`);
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
            <div className="stat-label">Partial</div>
            <div className="stat-value">{partialCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Overdue</div>
            <div className="stat-value">{formatCurrency(overdueTotal)}</div>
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
                        <span className={`badge ${statusBadgeClass(invoice.status)}`}>
                          {formatInvoiceStatus(invoice.status)}
                        </span>
                      </td>
                      <td>
                        <Show when={(has) => has({ role: "org:admin" })}>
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
                              title="Void Invoice"
                              disabled={!canVoidInvoice(invoice)}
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
                              disabled={invoice.status === "voided" || pdfLoadingId === invoice.invoice_id}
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
                              title="Send Manual Reminder"
                              disabled={invoice.status === "voided"}
                              onClick={(e) => {
                                stopPropagation(e);
                                openReminderMenu(invoice, e);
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
                        Status
                      </div>
                      <div>
                        <span className={`badge ${statusBadgeClass(selectedInvoice.status)}`}>
                          {formatInvoiceStatus(selectedInvoice.status)}
                        </span>
                      </div>
                    </div>
                    {selectedInvoice.status === "voided" && selectedInvoice.void_reason && (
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
                    disabled={selectedInvoice.status === "voided" || pdfLoadingId === selectedInvoice.invoice_id}
                    onClick={() => {
                      openPdfPreviewMenu(selectedInvoice);
                    }}
                  >
                    <i className={pdfLoadingId === selectedInvoice.invoice_id ? "ti ti-loader" : "ti ti-file-type-pdf"} /> PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title="Open Reminder Menu"
                    disabled={selectedInvoice.status === "voided"}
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
              <Show when={(has) => has({ role: "org:admin" })}>
                <button type="button" className="btn btn-primary" onClick={handleEditClick} disabled={!canEditInvoice(selectedInvoice)}>
                  <i className="ti ti-edit" /> Edit Invoice
                </button>
              </Show>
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
                      <div className="pdf-preview-summary-meta">Status: {formatInvoiceStatus(pdfPreviewInvoice.status)}</div>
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
                    Status: {formatInvoiceStatus(voidMenuInvoice.status)}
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
              <div className="plan-card">
                <div className="form-group plan-select-group">
                  <label htmlFor="payment_plan">Payment Plan</label>
                  <select
                    id="payment_plan"
                    value={paymentPlan}
                    onChange={(e) => handlePaymentPlanChange(e.target.value)}
                    disabled={editingInvoiceId && !canEditSelectedInvoice}
                  >
                    <option value="buy_now_pay_later">Buy now, pay later</option>
                    <option value="pay_as_you_order">Pay-as-you-order</option>
                    <option value="weekly_installment">Weekly installment</option>
                    <option value="monthly_installment">Monthly installment</option>
                    <option value="annual_installment">Annual installment</option>
                  </select>
                </div>
                {paymentPlan === "buy_now_pay_later" && (
                  <div className="plan-subgrid">
                    <div className="form-group">
                      <label>Due Date Mode</label>
                      <div className="segmented-control">
                        <button
                          type="button"
                          className={`segmented-option${buyNowDueMode === "manual" ? " active" : ""}`}
                          onClick={() => setBuyNowDueMode("manual")}
                            disabled={editingInvoiceId && !canEditSelectedInvoice}
                        >
                          Manual
                        </button>
                        <button
                          type="button"
                          className={`segmented-option${buyNowDueMode === "automatic" ? " active" : ""}`}
                          onClick={() => {
                            setBuyNowDueMode("automatic");
                            setDueDate(getPaymentPlanDueDate({
                              paymentPlan,
                              invoiceDate,
                              buyNowDueMode: "automatic",
                              buyNowDueOffset,
                              installmentDuration,
                            }) || dueDate);
                          }}
                            disabled={editingInvoiceId && !canEditSelectedInvoice}
                        >
                          Automatic
                        </button>
                      </div>
                    </div>

                    {buyNowDueMode === "automatic" && (
                      <div className="form-group">
                        <label htmlFor="buy_now_due_offset">Automatic Due Date</label>
                        <select
                          id="buy_now_due_offset"
                          value={buyNowDueOffset}
                          onChange={(e) => {
                            setBuyNowDueOffset(e.target.value);
                            setDueDate(getPaymentPlanDueDate({
                              paymentPlan,
                              invoiceDate,
                              buyNowDueMode: "automatic",
                              buyNowDueOffset: e.target.value,
                              installmentDuration,
                            }) || dueDate);
                          }}
                          disabled={editingInvoiceId && !canEditSelectedInvoice}
                        >
                          <option value="after 7 days">After 7 days</option>
                          <option value="after 30 days">After 30 days</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {paymentPlan === "pay_as_you_order" && (
                  <div className="plan-hint">Due date is locked to the invoice date.</div>
                )}

                {isInstallmentPlan(paymentPlan) && (
                  <div className="plan-subgrid plan-installment-grid">
                    <div className="form-group">
                      <label htmlFor="installment_downpayment_type">Downpayment Type</label>
                      <select
                        id="installment_downpayment_type"
                        value={installmentDownpaymentType}
                        onChange={(e) => setInstallmentDownpaymentType(e.target.value)}
                        disabled={editingInvoiceId && !canEditSelectedInvoice}
                      >
                        <option value="flat">Flat amount</option>
                        <option value="percentage">Percentage</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label htmlFor="installment_downpayment_value">Downpayment</label>
                      <input
                        id="installment_downpayment_value"
                        type="number"
                        min="0"
                        max={installmentDownpaymentType === "percentage" ? 100 : 999999999}
                        step="0.01"
                        placeholder={installmentDownpaymentType === "percentage" ? "% of total" : "₱0.00"}
                        value={installmentDownpaymentValue}
                        onChange={(e) => {
                          const max = installmentDownpaymentType === "percentage" ? 100 : 999999999;
                          setInstallmentDownpaymentValue(clampNumber(e.target.value, 0, max));
                        }}
                        disabled={editingInvoiceId && !canEditSelectedInvoice}
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="installment_duration">Installment Duration ({paymentPlanUnit})</label>
                      <input
                        id="installment_duration"
                        type="number"
                        min="1"
                        step="1"
                        value={installmentDuration}
                        onChange={(e) => {
                          const nextDuration = clampNumber(e.target.value, 1, 999)
                          setInstallmentDuration(nextDuration);
                          setDueDate(getPaymentPlanDueDate({
                            paymentPlan,
                            invoiceDate,
                            buyNowDueMode,
                            buyNowDueOffset,
                            installmentDuration: nextDuration,
                          }) || dueDate);
                        }}
                        disabled={editingInvoiceId && !canEditSelectedInvoice}
                      />
                    </div>

                    <div className="plan-summary-card">
                      <div className="plan-summary-label">Total installment duration</div>
                      <strong>{installmentDuration || 0} {paymentPlanUnit || ""}</strong>
                    </div>

                    <div className="plan-summary-card">
                      <div className="plan-summary-label">Total due per installment</div>
                      <strong className="amount-cell">{formatCurrency(installmentPerPaymentAmount)}</strong>
                    </div>

                    <div className="plan-summary-card">
                      <div className="plan-summary-label">Estimated final due date</div>
                      <strong>{computedDueDate ? formatDisplayDate(computedDueDate) : "N/A"}</strong>
                    </div>
                  </div>
                )}

                <div className="plan-subgrid plan-due-row">
                  <div className="form-group">
                    <label htmlFor="due_date">Due Date</label>
                    <input
                      id="due_date"
                      type="date"
                      value={paymentPlan === "buy_now_pay_later" && buyNowDueMode === "manual" ? dueDate : (computedDueDate || dueDate)}
                      onChange={(e) => setDueDate(e.target.value)}
                      disabled={(editingInvoiceId && !canEditSelectedInvoice) || paymentPlan === "pay_as_you_order" || isInstallmentPlan(paymentPlan) || (paymentPlan === "buy_now_pay_later" && buyNowDueMode === "automatic")}
                    />
                  </div>

                  {!editingInvoiceId && (
                    <div className="form-group" style={{ display: "flex", alignItems: "end" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: 0 }}>
                        <input
                          type="checkbox"
                          checked={sendReminderImmediately}
                          onChange={(e) => setSendReminderImmediately(e.target.checked)}
                        />
                        <span>Send reminder immediately</span>
                      </label>
                    </div>
                  )}

                  {editingInvoiceId && canEditSelectedInvoice && (
                    <div className="form-group">
                      <label htmlFor="invoice_status">Status</label>
                      <select
                        id="invoice_status"
                        value={invoiceStatus}
                        onChange={(e) => setInvoiceStatus(e.target.value)}
                      >
                        <option value="partial">Partial</option>
                        <option value="paid">Paid</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer modal-footer-split">
              <div className="invoice-total-row">
                <span>Invoice Total</span>
                <strong className="amount-cell">{formatCurrency(invoiceTotal)}</strong>
              </div>
              <div className="modal-footer-actions">
                <button type="button" className="btn btn-ghost" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={editingInvoiceId && !canEditSelectedInvoice}>
                  <i className="ti ti-check" /> Save Invoice
                </button>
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

            <div className="reminder-menu-body">
              <div className="reminder-menu-section">
                <div className="reminder-menu-section-label">History</div>
                {reminderMenuLoading ? (
                  <div className="reminder-menu-empty">Loading reminder history...</div>
                ) : reminderMenuHistory.length > 0 ? (
                  <div className="reminder-history-list">
                    {reminderMenuHistory.map((reminder) => (
                      <div key={reminder.reminder_id} className="reminder-history-item">
                        <div className="reminder-history-topline">
                          <strong>{formatReminderLabel(reminder.reminder_type)}</strong>
                          <span className={`reminder-status reminder-status-${reminder.status}`}>
                            {formatReminderStatus(reminder.status)}
                          </span>
                        </div>
                        <div className="reminder-history-meta">
                          {formatReminderTimestamp(reminder)} · {reminder.recipient_email}
                        </div>
                      </div>
                    ))}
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

              <div className="reminder-menu-preview">
                <div className="reminder-menu-section-label">Reminder preview</div>
                <div className="reminder-preview">{reminderText}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
