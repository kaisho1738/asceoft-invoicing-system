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
  return `₱${amount.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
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

export function matchesInvoiceSearch(invoice, query) {
  const q = query.toLowerCase();
  const haystack = [
    formatInvoiceId(invoice.invoice_id),
    String(invoice.invoice_id),
    invoice.client_name,
    invoice.status,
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
