export const AVATAR_CLASSES = [
  "av-blue",
  "av-teal",
  "av-amber",
  "av-coral",
  "av-purple",
];

export function getDisplayName(client) {
  return client.company_name || `${client.first_name} ${client.last_name}`;
}

export function getInitials(client) {
  const name = getDisplayName(client);
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function getAvatarClass(customerId) {
  return AVATAR_CLASSES[customerId % AVATAR_CLASSES.length];
}

export function formatClientId(customerId) {
  return `CLT-${String(customerId).padStart(4, "0")}`;
}

export function formatInvoiceId(invoiceId) {
  return `INV-${String(invoiceId).padStart(4, "0")}`;
}

export function formatCurrency(amount) {
  const numericAmount = Number(amount) || 0;
  return `₱${numericAmount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDisplayDate(dateISO) {
  if (!dateISO) return "";
  const datePart = String(dateISO).slice(0, 10);
  const date = new Date(`${datePart}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateISO;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function matchesClientSearch(client, query) {
  const q = query.toLowerCase();
  const haystack = [
    getDisplayName(client),
    client.email,
    client.tin,
    String(client.customer_id),
    client.company_name,
    client.first_name,
    client.last_name,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function formatPaymentStatus(status) {
  if (status === "approved") return "Approved";
  if (status === "pending") return "Pending Review";
  if (status === "rejected") return "Rejected";
  if (status === "awaiting") return "Awaiting Payment";
  return status || "Awaiting Payment";
}

export function paymentStatusBadgeClass(status) {
  if (status === "approved") return "badge-active";
  if (status === "pending") return "badge-pending";
  if (status === "rejected") return "badge-rejected";
  if (status === "awaiting") return "badge-awaiting";
  return "badge-awaiting";
}

export function matchesInvoiceSearch(invoice, query) {
  const q = query.toLowerCase();
  const haystack = [
    formatInvoiceId(invoice.invoice_id),
    String(invoice.invoice_id),
    invoice.client_name,
    invoice.invoice_status,
    invoice.payment_status,
    invoice.invoice_date,
    invoice.due_date,
    invoice.client_email,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function lineSubtotal(quantity, unitPrice) {
  const qty = Number(quantity) || 0;
  const price = Number(unitPrice) || 0;
  return qty * price;
}

export function emptyLineItem() {
  return {
    item_type: "product",
    description: "",
    quantity: 1,
    unit_price: 0,
    frequency: "per hour",
    rate: 0,
    additional_charges: [],
  };
}
