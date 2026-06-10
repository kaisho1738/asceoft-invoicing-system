export const SEED_INVOICES = [
  {
    invoice_id: 2004,
    customer_id: 103,
    client_name: "Dela Cruz Crafts",
    client_email: "ella@delacruzcrafts.ph",
    invoice_date: "2026-05-20",
    due_date: "2026-06-19",
    total_amount: 780.25,
    status: "Paid",
    items: [
      { description: "Handcrafted goods batch", quantity: 5, unit_price: 120.05, subtotal: 600.25 },
      { description: "Packaging materials", quantity: 2, unit_price: 90, subtotal: 180 },
    ],
  },
  {
    invoice_id: 2003,
    customer_id: 102,
    client_name: "Reyes Logistics",
    client_email: "liza@reyeslogistics.ph",
    invoice_date: "2026-05-15",
    due_date: "2026-06-14",
    total_amount: 1200,
    status: "Overdue",
    items: [
      { description: "Freight coordination", quantity: 4, unit_price: 200, subtotal: 800 },
      { description: "Warehouse handling", quantity: 8, unit_price: 50, subtotal: 400 },
    ],
  },
  {
    invoice_id: 2002,
    customer_id: 101,
    client_name: "Santos Trading",
    client_email: "miguel@santostrading.ph",
    invoice_date: "2026-06-01",
    due_date: "2026-06-30",
    total_amount: 450.5,
    status: "Pending",
    items: [
      { description: "Office supplies", quantity: 10, unit_price: 25.5, subtotal: 255 },
      { description: "Delivery fee", quantity: 1, unit_price: 195.5, subtotal: 195.5 },
    ],
  },
  {
    invoice_id: 2001,
    customer_id: 101,
    client_name: "Santos Trading",
    client_email: "miguel@santostrading.ph",
    invoice_date: "2026-05-01",
    due_date: "2026-05-31",
    total_amount: 1080,
    status: "Paid",
    items: [
      { description: "Bulk inventory order", quantity: 6, unit_price: 150, subtotal: 900 },
      { description: "Logistics surcharge", quantity: 1, unit_price: 180, subtotal: 180 },
    ],
  },
];

export const REMINDER_TEMPLATE = (invoice) =>
  `Dear client, this is a friendly reminder that invoice ${invoice.invoiceLabel} for ${invoice.amountLabel} is due on ${invoice.due_date}.`;
