import Papa from "papaparse";

const TRUE_VALUES = new Set(["true", "yes", "y", "1", "primary"]);

const CLIENT_FIELD_ALIASES = {
  client_key: ["client_key", "client id", "client_id", "external_client_id"],
  client_type: ["client_type", "type"],
  company_name: ["company_name", "display_name", "client_name", "organization_name"],
  contact_first_name: ["contact_first_name", "first_name", "first name"],
  contact_last_name: ["contact_last_name", "last_name", "last name"],
  contact_email: ["contact_email", "email", "contact email"],
  contact_phone: ["contact_phone", "phone", "phone_number", "phone number"],
  contact_is_primary: ["contact_is_primary", "is_primary", "primary_contact", "primary"],
  tin: ["tin", "billing_tin"],
  billing_address: ["billing_address", "address", "billing address"],
  billing_email: ["billing_email", "billing email"],
};

const INVOICE_FIELD_ALIASES = {
  invoice_key: ["invoice_key", "invoice id", "invoice_id", "invoice_number", "invoice number"],
  invoice_date: ["invoice_date", "date"],
  due_date: ["due_date", "due"],
  invoice_status: ["invoice_status", "status"],
  payment_status: ["payment_status", "payment"],
  invoice_total_amount: ["invoice_total_amount", "total_amount", "total amount"],
};

const LINE_ITEM_FIELD_ALIASES = {
  item_type: ["item_type", "line_item_type", "type"],
  item_description: ["item_description", "description", "item"],
  item_quantity: ["item_quantity", "quantity", "qty"],
  item_unit_price: ["item_unit_price", "unit_price", "price", "unit price"],
  item_frequency: ["item_frequency", "frequency"],
  item_rate: ["item_rate", "rate"],
  item_total_number: ["item_total_number", "total_number", "total number"],
  item_subtotal: ["item_subtotal", "subtotal"],
  additional_charges_json: ["additional_charges_json", "additional_charges", "service_charges"],
};

const CSV_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;

export const CLIENT_IMPORT_COLUMNS = [
  { name: "client_key", required: true, description: "Stable identifier for one client. Repeated rows with the same value are merged." },
  { name: "client_type", required: true, description: "Use corporate or individual." },
  { name: "company_name", required: false, description: "Company name for corporate clients. Optional for individuals." },
  { name: "contact_first_name", required: true, description: "Primary contact first name." },
  { name: "contact_last_name", required: true, description: "Primary contact last name." },
  { name: "contact_email", required: false, description: "Contact email." },
  { name: "contact_phone", required: false, description: "Contact phone number." },
  { name: "contact_is_primary", required: false, description: "true or false. At least one contact per client should be primary." },
  { name: "tin", required: true, description: "Billing TIN." },
  { name: "billing_address", required: true, description: "Billing address." },
  { name: "billing_email", required: false, description: "Billing email." },
  { name: "invoice_key", required: true, description: "Stable identifier for one invoice. Repeated rows with the same client_key + invoice_key are merged into one invoice." },
  { name: "invoice_date", required: true, description: "Invoice date in dd/mm/yyyy." },
  { name: "due_date", required: true, description: "Due date in dd/mm/yyyy." },
  { name: "invoice_status", required: false, description: "not sent, unpaid, paid, overdue, voided, or written off." },
  { name: "payment_status", required: false, description: "awaiting, pending, approved, or rejected." },
  { name: "item_type", required: true, description: "product or service." },
  { name: "item_description", required: true, description: "Invoice line item description." },
  { name: "item_quantity", required: false, description: "Required for product items." },
  { name: "item_unit_price", required: false, description: "Required for product items." },
  { name: "item_frequency", required: false, description: "Required for service items. Example: per hour, per day, fixed." },
  { name: "item_rate", required: false, description: "Required for service items." },
  { name: "item_total_number", required: false, description: "Required for non-fixed service items." },
  { name: "additional_charges_json", required: false, description: "Optional JSON array for service extras, such as [{\"name\":\"Rush fee\",\"quantity\":1,\"price\":250}]." },
  { name: "invoice_total_amount", required: false, description: "Optional. If blank, the importer calculates the invoice total from its line items." },
];

export const CLIENT_IMPORT_SAMPLE = `client_key,client_type,company_name,contact_first_name,contact_last_name,contact_email,contact_phone,contact_is_primary,tin,billing_address,billing_email,invoice_key,invoice_date,due_date,invoice_status,payment_status,item_type,item_description,item_quantity,item_unit_price,item_frequency,item_rate,item_total_number,additional_charges_json,invoice_total_amount
C-001,corporate,San Miguel Office Supplies,Ana,Reyes,ana.reyes@sanmigueloffice.com,09171234567,true,123-456-789,"123 Makati Ave, Makati City",billing@sanmigueloffice.com,INV-001,01/07/2026,31/07/2026,not sent,awaiting,product,Bond paper ream,20,85,,,,,1700
C-001,corporate,San Miguel Office Supplies,Ana,Reyes,ana.reyes@sanmigueloffice.com,09171234567,true,123-456-789,"123 Makati Ave, Makati City",billing@sanmigueloffice.com,INV-002,15/07/2026,30/07/2026,not sent,awaiting,product,Printer ink,4,280,,,,,1120
C-002,corporate,Luzon Fresh Mart,Mark,De Leon,mark.deleon@luzonfreshmart.com,09178889999,true,987-654-321,"45 Quezon Blvd, Quezon City",accounts@luzonfreshmart.com,INV-010,05/07/2026,20/07/2026,unpaid,awaiting,product,Cold storage labels,500,6,,,,,3000
C-003,corporate,Kapwa Builders Corp.,Jessa,Santos,jessa.santos@kapwabuilders.com,09176667777,true,456-789-123,"88 Bonifacio St, Pasig City",finance@kapwabuilders.com,INV-020,15/08/2026,30/08/2026,not sent,awaiting,product,Construction tools set,3,4500,,,,,13500`;

function parseCsvDate(value, rowNumber, fieldName, errors) {
  const normalized = normalizeCell(value);
  if (!normalized) return "";

  const match = normalized.match(CSV_DATE_PATTERN);
  if (!match) {
    errors.push(`Row ${rowNumber}: ${fieldName} must use dd/mm/yyyy`);
    return "";
  }

  const [, day, month, year] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    errors.push(`Row ${rowNumber}: ${fieldName} is not a valid date`);
    return "";
  }

  return `${year}-${month}-${day}`;
}

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function normalizeCell(value) {
  return String(value ?? "").trim();
}

function pickValue(row, aliases) {
  for (const alias of aliases) {
    const key = Object.keys(row).find((candidate) => normalizeHeader(candidate) === normalizeHeader(alias));
    if (key && normalizeCell(row[key]) !== "") {
      return row[key];
    }
  }
  return "";
}

function parseBoolean(value) {
  return TRUE_VALUES.has(normalizeCell(value).toLowerCase());
}

function parseNumber(value) {
  const normalized = normalizeCell(value).replace(/,/g, "");
  if (normalized === "") return null;
  const parsed = Number(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseAdditionalCharges(rawValue, rowNumber, errors) {
  const value = normalizeCell(rawValue);
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) {
      errors.push(`Row ${rowNumber}: additional_charges_json must be a JSON array`);
      return [];
    }

    return parsed.map((charge, index) => {
      const name = normalizeCell(charge?.name);
      const quantity = parseNumber(charge?.quantity);
      const price = parseNumber(charge?.price);

      if (!name || quantity == null || price == null) {
        errors.push(`Row ${rowNumber}: additional charge ${index + 1} needs name, quantity, and price`);
      }

      return {
        name,
        quantity: quantity ?? 0,
        price: price ?? 0,
      };
    }).filter((charge) => charge.name);
  } catch (error) {
    errors.push(`Row ${rowNumber}: additional_charges_json must be valid JSON`);
    return [];
  }
}

function setConsistentValue(record, key, value, rowNumber, label, errors) {
  const normalizedValue = normalizeCell(value);
  if (!normalizedValue) return;

  if (!record[key]) {
    record[key] = normalizedValue;
    return;
  }

  if (record[key] !== normalizedValue) {
    errors.push(`Row ${rowNumber}: ${label} does not match earlier rows for the same group`);
  }
}

function parseCsvRows(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (header) => normalizeHeader(header),
      complete: (results) => resolve(results),
      error: (error) => reject(error),
    });
  });
}

function buildClientType(rawValue) {
  const normalized = normalizeCell(rawValue).toLowerCase();
  if (normalized === "corporate" || normalized === "company") return "corporate";
  if (normalized === "individual" || normalized === "person") return "individual";
  return "";
}

function getLineSubtotal(item) {
  if (item.item_type === "service") {
    const baseTotal = item.frequency === "fixed"
      ? Number(item.rate || 0)
      : Number(item.total_number || 0) * Number(item.rate || 0);
    const chargeTotal = (item.additional_charges || []).reduce((sum, charge) => sum + Number(charge.quantity || 0) * Number(charge.price || 0), 0);
    return baseTotal + chargeTotal;
  }

  return Number(item.quantity || 0) * Number(item.unit_price || 0);
}

function buildLineItem(row, rowNumber, errors) {
  const itemType = normalizeCell(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_type)).toLowerCase() || "product";
  const description = normalizeCell(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_description));
  const quantity = parseNumber(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_quantity));
  const unitPrice = parseNumber(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_unit_price));
  const frequency = normalizeCell(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_frequency)).toLowerCase();
  const rate = parseNumber(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_rate));
  const totalNumber = parseNumber(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_total_number));
  const additionalCharges = parseAdditionalCharges(
    pickValue(row, LINE_ITEM_FIELD_ALIASES.additional_charges_json),
    rowNumber,
    errors,
  );
  const explicitSubtotal = parseNumber(pickValue(row, LINE_ITEM_FIELD_ALIASES.item_subtotal));

  if (!description) {
    errors.push(`Row ${rowNumber}: item_description is required`);
  }

  if (itemType !== "product" && itemType !== "service") {
    errors.push(`Row ${rowNumber}: item_type must be product or service`);
  }

  if (itemType === "product") {
    if (quantity == null || unitPrice == null) {
      errors.push(`Row ${rowNumber}: product items need item_quantity and item_unit_price`);
    }
  } else {
    if (!frequency) {
      errors.push(`Row ${rowNumber}: service items need item_frequency`);
    }
    if (rate == null) {
      errors.push(`Row ${rowNumber}: service items need item_rate`);
    }
    if (frequency !== "fixed" && totalNumber == null) {
      errors.push(`Row ${rowNumber}: non-fixed service items need item_total_number`);
    }
  }

  const normalizedItem = {
    item_type: itemType,
    description,
    quantity: itemType === "service" ? (frequency === "fixed" ? null : totalNumber) : quantity,
    unit_price: itemType === "service" ? rate : unitPrice,
    frequency: itemType === "service" ? frequency : "",
    rate: itemType === "service" ? rate : 0,
    total_number: itemType === "service" && frequency === "fixed" ? null : (itemType === "service" ? totalNumber : null),
    additional_charges: itemType === "service" ? additionalCharges : [],
    subtotal: explicitSubtotal != null ? explicitSubtotal : 0,
  };

  const subtotal = getLineSubtotal(normalizedItem);
  if (explicitSubtotal != null && Math.abs(explicitSubtotal - subtotal) > 0.01) {
    errors.push(`Row ${rowNumber}: item_subtotal does not match the calculated subtotal`);
  }

  return {
    ...normalizedItem,
    subtotal,
  };
}

export async function parseClientInvoiceCsv(file) {
  const results = await parseCsvRows(file);
  const errors = [...(results.errors || []).map((error) => `CSV parse error: ${error.message}`)];
  const rows = Array.isArray(results.data) ? results.data : [];

  if (rows.length === 0) {
    throw new Error("The CSV file is empty");
  }

  const clientGroups = new Map();
  const invoiceGroups = new Map();

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const clientKey = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.client_key));
    const clientType = buildClientType(pickValue(row, CLIENT_FIELD_ALIASES.client_type));
    const companyName = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.company_name));
    const contactFirstName = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.contact_first_name));
    const contactLastName = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.contact_last_name));
    const contactEmail = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.contact_email));
    const contactPhone = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.contact_phone));
    const contactIsPrimary = parseBoolean(pickValue(row, CLIENT_FIELD_ALIASES.contact_is_primary));
    const tin = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.tin));
    const billingAddress = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.billing_address));
    const billingEmail = normalizeCell(pickValue(row, CLIENT_FIELD_ALIASES.billing_email));
    const invoiceKey = normalizeCell(pickValue(row, INVOICE_FIELD_ALIASES.invoice_key));
    const invoiceDate = parseCsvDate(pickValue(row, INVOICE_FIELD_ALIASES.invoice_date), rowNumber, "invoice_date", errors);
    const dueDate = parseCsvDate(pickValue(row, INVOICE_FIELD_ALIASES.due_date), rowNumber, "due_date", errors);
    const invoiceStatus = normalizeCell(pickValue(row, INVOICE_FIELD_ALIASES.invoice_status)).toLowerCase();
    const paymentStatus = normalizeCell(pickValue(row, INVOICE_FIELD_ALIASES.payment_status)).toLowerCase();
    const invoiceTotalAmount = parseNumber(pickValue(row, INVOICE_FIELD_ALIASES.invoice_total_amount));

    if (!clientKey) errors.push(`Row ${rowNumber}: client_key is required`);
    if (!clientType) errors.push(`Row ${rowNumber}: client_type must be corporate or individual`);
    if (!invoiceKey) errors.push(`Row ${rowNumber}: invoice_key is required`);
    if (!invoiceDate) errors.push(`Row ${rowNumber}: invoice_date is required`);
    if (!dueDate) errors.push(`Row ${rowNumber}: due_date is required`);
    if (!tin) errors.push(`Row ${rowNumber}: tin is required`);
    if (!billingAddress) errors.push(`Row ${rowNumber}: billing_address is required`);

    const clientGroup = clientGroups.get(clientKey) || {
      client_key: clientKey,
      client_type: clientType,
      company_name: companyName,
      contact_persons: [],
      billing_info: {},
    };

    setConsistentValue(clientGroup, "client_type", clientType, rowNumber, "client_type", errors);
    setConsistentValue(clientGroup, "company_name", companyName, rowNumber, "company_name", errors);
    clientGroup.billing_info = clientGroup.billing_info || {};
    setConsistentValue(clientGroup.billing_info, "tin", tin, rowNumber, "tin", errors);
    setConsistentValue(clientGroup.billing_info, "billing_address", billingAddress, rowNumber, "billing_address", errors);
    setConsistentValue(clientGroup.billing_info, "email", billingEmail, rowNumber, "billing_email", errors);

    if (contactFirstName || contactLastName || contactEmail || contactPhone) {
      const contactKey = [contactFirstName, contactLastName, contactEmail, contactPhone].join("|");
      const existingContact = clientGroup.contact_persons.find((contact) => contact._key === contactKey);
      if (existingContact) {
        if (contactIsPrimary) existingContact.is_primary = true;
      } else {
        clientGroup.contact_persons.push({
          _key: contactKey,
          first_name: contactFirstName,
          last_name: contactLastName,
          phone_number: contactPhone,
          email: contactEmail,
          is_primary: contactIsPrimary,
        });
      }
    }

    clientGroups.set(clientKey, clientGroup);

    const invoiceGroupKey = `${clientKey}::${invoiceKey}`;
    const invoiceGroup = invoiceGroups.get(invoiceGroupKey) || {
      client_key: clientKey,
      invoice_key: invoiceKey,
      invoice_date: invoiceDate,
      due_date: dueDate,
      invoice_status: invoiceStatus,
      payment_status: paymentStatus,
      invoice_total_amount: invoiceTotalAmount,
      items: [],
    };

    setConsistentValue(invoiceGroup, "invoice_date", invoiceDate, rowNumber, "invoice_date", errors);
    setConsistentValue(invoiceGroup, "due_date", dueDate, rowNumber, "due_date", errors);
    setConsistentValue(invoiceGroup, "invoice_status", invoiceStatus, rowNumber, "invoice_status", errors);
    setConsistentValue(invoiceGroup, "payment_status", paymentStatus, rowNumber, "payment_status", errors);

    if (invoiceTotalAmount != null) {
      if (invoiceGroup.invoice_total_amount == null) {
        invoiceGroup.invoice_total_amount = invoiceTotalAmount;
      } else if (Math.abs(invoiceGroup.invoice_total_amount - invoiceTotalAmount) > 0.01) {
        errors.push(`Row ${rowNumber}: invoice_total_amount does not match earlier rows for the same invoice`);
      }
    }

    invoiceGroup.items.push(buildLineItem(row, rowNumber, errors));
    invoiceGroups.set(invoiceGroupKey, invoiceGroup);
  });

  const clientPayloads = [];
  const clientKeyToPayloadIndex = new Map();

  for (const clientGroup of clientGroups.values()) {
    const contacts = clientGroup.contact_persons.map(({ _key, ...contact }) => contact).filter((contact) => contact.first_name || contact.last_name || contact.email || contact.phone_number);
    if (contacts.length === 0) {
      errors.push(`Client ${clientGroup.client_key}: at least one contact person is required`);
      continue;
    }

    if (!contacts.some((contact) => contact.is_primary)) {
      contacts[0].is_primary = true;
    }

    const primaryContact = contacts.find((contact) => contact.is_primary) || contacts[0];
    const displayName = clientGroup.client_type === "corporate"
      ? normalizeCell(clientGroup.company_name)
      : `${primaryContact.first_name || ""} ${primaryContact.last_name || ""}`.trim();

    if (clientGroup.client_type === "corporate" && !displayName) {
      errors.push(`Client ${clientGroup.client_key}: company_name is required for corporate clients`);
      continue;
    }

    clientKeyToPayloadIndex.set(clientGroup.client_key, clientPayloads.length);
    clientPayloads.push({
      clientKey: clientGroup.client_key,
      payload: {
        client_type: clientGroup.client_type,
        display_name: displayName,
        contact_persons: contacts,
        billing_info: {
          tin: normalizeCell(clientGroup.billing_info.tin),
          billing_address: normalizeCell(clientGroup.billing_info.billing_address),
          email: normalizeCell(clientGroup.billing_info.email),
        },
      },
    });
  }

  const invoicePayloads = [];
  for (const invoiceGroup of invoiceGroups.values()) {
    if (!clientKeyToPayloadIndex.has(invoiceGroup.client_key)) {
      continue;
    }

    const totalAmount = invoiceGroup.invoice_total_amount != null
      ? invoiceGroup.invoice_total_amount
      : invoiceGroup.items.reduce((sum, item) => sum + getLineSubtotal(item), 0);

    invoicePayloads.push({
      clientKey: invoiceGroup.client_key,
      invoiceKey: invoiceGroup.invoice_key,
      payload: {
        invoice_date: invoiceGroup.invoice_date,
        due_date: invoiceGroup.due_date,
        invoice_status: invoiceGroup.invoice_status || "not sent",
        payment_status: invoiceGroup.payment_status || "awaiting",
        total_amount: totalAmount,
        items: invoiceGroup.items,
      },
    });
  }

  if (errors.length > 0) {
    throw new Error(errors[0]);
  }

  return {
    clients: clientPayloads,
    invoices: invoicePayloads,
    rowCount: rows.length,
    clientCount: clientPayloads.length,
    invoiceCount: invoicePayloads.length,
    lineItemCount: invoicePayloads.reduce((sum, invoice) => sum + invoice.payload.items.length, 0),
  };
}