import React from "react";

export function fmt(n) {
  return "₱" + Number(n || 0).toLocaleString("en-PH");
}

export function getNormalizedInvoice(inv) {
  if (!inv) {
    throw new Error("Invoice data not found");
  }

  let idStr;
  let numericId;

  if (inv.invoice_id) {
    numericId = typeof inv.invoice_id === "string" && inv.invoice_id.startsWith("INV")
      ? Number(inv.invoice_id.replace(/^INV-?/, ""))
      : Number(inv.invoice_id);
    idStr = typeof inv.invoice_id === "string" && inv.invoice_id.startsWith("INV")
      ? inv.invoice_id
      : `INV-${String(inv.invoice_id).padStart(4, "0")}`;
  } else if (inv.id) {
    idStr = inv.id;
    numericId = Number(inv.id);
  } else {
    throw new Error("Invoice ID not found");
  }

  const rawItems = inv.items || inv.invoiceitems;
  if (!rawItems) {
    throw new Error("Invoice items not found");
  }

  const mappedItems = rawItems.map((item, idx) => {
    const qty = Number(item.quantity ?? item.qty ?? 1);
    const unitPrice = Number(item.unit_price ?? item.unitPrice ?? item.rate ?? 0);
    const total = Number(item.subtotal ?? item.total ?? qty * unitPrice);
    const type = item.item_type || item.type || "service";
    return {
      description: item.description || `Item ${idx + 1}`,
      type: type,
      detail: item.frequency
        ? `${item.frequency} · ${fmt(unitPrice)}`
        : type === "service"
          ? `Time-based · ${fmt(unitPrice)}`
          : `Fixed ${fmt(unitPrice)}`,
      qty,
      unitPrice,
      total,
    };
  });

  const subtotal = mappedItems.length > 0
    ? mappedItems.reduce((acc, item) => acc + item.total, 0)
    : Number(inv.total_amount);

  const vatPercentage = Number(inv.vat_percentage);
  const vatRaw = inv.vat_amount;
  const vat = vatRaw != null ? Number(vatRaw) : (vatPercentage > 0 ? (subtotal * vatPercentage) / 100 : 0);

  const grandTotal = Number(inv.total_amount);

  const client = inv.client || {};
  const billing = client.billinginformation?.[0] || {};
  const contact = client.contactpersons?.[0] || {};
  const company = inv.company || {};

  const status = inv.invoice_status;
  if (!status) {
    throw new Error("Invoice status not found");
  }

  const issueDate = inv.invoice_date || inv.issueDate;
  if (!issueDate) {
    throw new Error("Invoice date not found");
  }

  const dueDate = inv.due_date || inv.dueDate;
  if (!dueDate) {
    throw new Error("Invoice due date not found");
  }

  const creator = inv.creator || inv.users || {};
  const preparedBy = inv.prepared_by
    || inv.preparedBy
    || (creator.first_name || creator.last_name ? `${creator.first_name || ''} ${creator.last_name || ''}`.trim() : null);

  return {
    id: idStr,
    numericId,
    issueDate,
    dueDate,
    preparedBy,
    footer: "Thank you for your business. Please remit by due date.",
    status,
    company: {
      name: company.legal_name,
      tin: company.tin,
      logo: company.company_logo,
      address: company.address || company.billing_address,
      email: company.email,
      phone: company.phone,
    },
    client: {
      name: inv.client_name
        || (client.client_type === "corporate"
          ? client.display_name
          : `${contact.first_name} ${contact.last_name}`.trim()),
      email: contact.email,
      address: billing.billing_address,
      tin: billing.tin,
      phone: contact.phone,
    },
    items: mappedItems,
    subtotal,
    vat,
    vatPercentage,
    vat_percentage: vatPercentage,
    grandTotal,
  };
}

export function CompanyLogo({ logo, className = "ib-logo-icon-sm", size = 32 }) {
  if (!logo) return null;
  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        overflow: "visible",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: "transparent",
        borderRadius: 0,
        flexShrink: 0,
      }}
    >
      <img
        src={logo}
        alt=""
        className="ib-logo-image"
        style={{
          maxWidth: size,
          maxHeight: size,
          width: "auto",
          height: "auto",
          objectFit: "contain",
          objectPosition: "center",
          display: "block",
        }}
      />
    </div>
  );
}

export const TEMPLATES = [
  {
    id: "minimal",
    name: "Minimal",
    desc: "Clean, modern, no-frills layout",
    headerBg: "#1a1a1a",
    bodyLines: [
      { type: "line" },
      { type: "line", short: true },
      { type: "space" },
      { type: "line" },
      { type: "line" },
      { type: "line", xshort: true },
    ],
  },
  {
    id: "classic",
    name: "Classic",
    desc: "Traditional structure, no logo layout",
    headerBg: "#555",
    borderBottom: "3px solid #1a1a1a",
    bodyLines: [
      { type: "line" },
      { type: "line", short: true },
      { type: "space" },
      { type: "line" },
      { type: "line" },
    ],
  },
  {
    id: "formal",
    name: "Formal",
    desc: "Corporate letterhead, official invoice layout",
    headerBg: "#1f2937",
    borderBottom: "2px solid #e5e7eb",
    bodyLines: [
      { type: "line" },
      { type: "line", short: true },
      { type: "space" },
      { type: "line" },
      { type: "line", xshort: true },
    ],
  },
];

export function TemplateCard({
  template,
  isSelected = false,
  isDisabled = false,
  isLockedOut = false,
  onSelect,
  style = {},
  thumbHeight,
  compact = false,
}) {
  const cardContent = (
    <div
      className={`ib-template-card${isSelected ? " selected" : ""}${isLockedOut ? " locked-disabled" : ""}`}
      onClick={() => {
        if (!isDisabled && !isLockedOut && onSelect) {
          onSelect(template.id);
        }
      }}
      role="button"
      tabIndex={isLockedOut || isDisabled ? -1 : 0}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !isDisabled && !isLockedOut && onSelect) {
          onSelect(template.id);
        }
      }}
      style={style}
    >
      <div className="ib-template-thumb" style={thumbHeight ? { height: thumbHeight } : undefined}>
        <div
          className="ib-tthumb-header"
          style={{
            background: template.headerBg,
            borderBottom: template.borderBottom || "none",
            ...(compact ? { height: 16 } : {}),
          }}
        />
        <div className="ib-tthumb-body" style={compact ? { padding: 6 } : undefined}>
          {template.bodyLines.map((line, idx) =>
            line.type === "space" ? (
              <div key={idx} style={{ height: compact ? 4 : 6 }} />
            ) : (
              <div
                key={idx}
                className={`ib-tthumb-line${line.short ? " short" : ""}${line.xshort ? " xshort" : ""}`}
                style={compact ? { height: 4 } : undefined}
              />
            )
          )}
        </div>
      </div>
      <div className="ib-template-info" style={compact ? { marginTop: 6 } : undefined}>
        <div className="ib-template-name" style={compact ? { fontSize: 12 } : undefined}>
          {template.name}
        </div>
        <div className="ib-template-desc" style={compact ? { fontSize: 10 } : undefined}>
          {template.desc}
        </div>
      </div>
      {isSelected && (
        <div
          className="ib-template-badge"
          style={compact ? { width: 18, height: 18, fontSize: 11 } : undefined}
        >
          <i className="ti ti-check" />
        </div>
      )}
    </div>
  );

  if (isLockedOut) {
    return (
      <div className="ib-template-card-wrapper">
        {cardContent}
        <div className="ib-template-locked-tooltip">
          <i className="ti ti-lock" style={{ marginRight: 4 }} />
          Contact Super Admin to Change
        </div>
      </div>
    );
  }

  return cardContent;
}

export function MinimalPaper({ invoice, footerNote }) {
  if (!invoice) throw new Error("Invoice data not found");
  const company = invoice.company || {};
  const client = invoice.client || {};
  const items = invoice.items || [];

  return (
    <div className="ib-invoice-paper ib-tmpl-minimal">
      {/* Header */}
      <div className="ib-inv-top">
        <div className="ib-inv-logo-area">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <CompanyLogo logo={company.logo} />
            <div className="ib-inv-company-name">{company.name}</div>
          </div>
          <div className="ib-inv-company-sub">
            TIN: {company.tin}
          </div>
        </div>
        <div className="ib-inv-meta-right">
          <div className="ib-inv-label">INVOICE</div>
          <div className="ib-inv-num">{invoice.id}</div>
          <div className="ib-inv-dates">
            <span>Issued: {invoice.issueDate}</span>
            <span>Due: {invoice.dueDate}</span>
            {invoice.preparedBy && <span>Prepared By: {invoice.preparedBy}</span>}
          </div>
        </div>
      </div>

      <div className="ib-inv-divider" />

      {/* Bill from / to */}
      <div className="ib-inv-parties">
        <div>
          <div className="ib-party-label">Bill From</div>
          <div className="ib-party-name">{company.name}</div>
          <div className="ib-party-detail">TIN: {company.tin}</div>
        </div>
        <div>
          <div className="ib-party-label">Bill To</div>
          <div className="ib-party-name">{client.name}</div>
          <div className="ib-party-detail">
            {client.address && <>{client.address}<br /></>}
            {client.email} · TIN: {client.tin}
          </div>
        </div>
      </div>

      {/* Items table */}
      <table className="ib-inv-table">
        <thead>
          <tr>
            <th>Description</th>
            <th className="right" style={{ width: 50 }}>Qty</th>
            <th className="right" style={{ width: 90 }}>Unit Price</th>
            <th className="right" style={{ width: 90 }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i}>
              <td>
                {item.description}{" "}
                {item.type && (
                  <span className={`ib-item-tag ib-tag-${item.type}`}>
                    {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                  </span>
                )}
                <br />
                <span style={{ fontSize: 11, color: "#999" }}>{item.detail}</span>
              </td>
              <td className="right">{item.qty || "-"}</td>
              <td className="right">{fmt(item.unitPrice)}</td>
              <td className="right">{fmt(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div className="ib-inv-totals-block">
        <div className="ib-inv-totals-inner">
          <div className="ib-tot-row"><span className="ib-tot-label">Subtotal</span><span className="ib-tot-val">{fmt(invoice.subtotal)}</span></div>
          {invoice.vat > 0 && (
            <div className="ib-tot-row"><span className="ib-tot-label">VAT ({invoice.vat_percentage}%)</span><span className="ib-tot-val">{fmt(invoice.vat)}</span></div>
          )}
          <div className="ib-tot-divider" />
          <div className="ib-tot-row grand"><span className="ib-tot-label">Total Due</span><span className="ib-tot-val">{fmt(invoice.grandTotal)}</span></div>
        </div>
      </div>

      {/* Payment section */}
      <div className="ib-inv-payment-section">
        <div className="ib-inv-payment-grid">
          <div className="ib-inv-pmt-item">
            <div className="ib-inv-pmt-label">Amount Due</div>
            <div className="ib-inv-pmt-val">{fmt(invoice.grandTotal)}</div>
            <div style={{ fontSize: 11, color: "#999" }}>Due {invoice.dueDate}</div>
          </div>
        </div>
      </div>

      <div className="ib-inv-footer-note">{footerNote}</div>
    </div>
  );
}

export function ClassicPaper({ invoice, footerNote }) {
  if (!invoice) throw new Error("Invoice data not found");
  const company = invoice.company || {};
  const client = invoice.client || {};
  const items = invoice.items || [];

  return (
    <div className="ib-invoice-paper ib-tmpl-classic">
      <div className="ib-inv-top-bar">
        <div>
          <div className="ib-inv-company-name-classic">{company.name}</div>
          <div style={{ fontSize: "11.5px", color: "#888", marginTop: 2 }}>
            TIN: {company.tin}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ib-inv-label-classic">INVOICE</div>
          <div className="ib-inv-num-classic">{invoice.id}</div>
        </div>
      </div>
      <div className="ib-accent-bar" />

      <div className="ib-inv-parties" style={{ marginBottom: 24 }}>
        <div>
          <div className="ib-party-label">Billed To</div>
          <div className="ib-party-name">{client.name}</div>
          <div className="ib-party-detail">
            {client.address && <>{client.address} · </>}
            {client.email} · TIN: {client.tin}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ib-party-label">Details</div>
          <div className="ib-party-detail">Issued: {invoice.issueDate}</div>
          <div className="ib-party-detail">Due: <strong>{invoice.dueDate}</strong></div>
          {invoice.paymentTerms && <div className="ib-party-detail">Terms: {invoice.paymentTerms}</div>}
          {invoice.preparedBy && <div className="ib-party-detail">Prepared By: {invoice.preparedBy}</div>}
        </div>
      </div>

      <table className="ib-inv-table" style={{ marginTop: 16 }}>
        <thead>
          <tr>
            <th>Description</th>
            <th className="right" style={{ width: 50 }}>Qty</th>
            <th className="right" style={{ width: 90 }}>Unit Price</th>
            <th className="right" style={{ width: 90 }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i}>
              <td>
                {item.description}{" "}
                {item.type && (
                  <span className={`ib-item-tag ib-tag-${item.type}`}>
                    {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                  </span>
                )}
                <br />
                <span style={{ fontSize: 11, color: "#999" }}>{item.detail}</span>
              </td>
              <td className="right">{item.qty}</td>
              <td className="right">{fmt(item.unitPrice)}</td>
              <td className="right">{fmt(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ib-inv-totals-block">
        <div className="ib-inv-totals-inner">
          <div className="ib-tot-row"><span className="ib-tot-label">Subtotal</span><span className="ib-tot-val">{fmt(invoice.subtotal)}</span></div>
          {invoice.vat > 0 && (
            <div className="ib-tot-row"><span className="ib-tot-label">VAT ({invoice.vat_percentage}%)</span><span className="ib-tot-val">{fmt(invoice.vat)}</span></div>
          )}
          <div className="ib-tot-divider" />
          <div className="ib-tot-row grand"><span className="ib-tot-label">Total Due</span><span className="ib-tot-val">{fmt(invoice.grandTotal)}</span></div>
        </div>
      </div>

      <div className="ib-inv-payment-section">
        <div className="ib-inv-payment-grid">
          <div className="ib-inv-pmt-item">
            <div className="ib-inv-pmt-label">Amount Due</div>
            <div className="ib-inv-pmt-val">{fmt(invoice.grandTotal)}</div>
            <div style={{ fontSize: 11, color: "#999" }}>Due {invoice.dueDate}</div>
          </div>
        </div>
      </div>

      <div className="ib-inv-footer-note">{footerNote}</div>
    </div>
  );
}

export function FormalPaper({ invoice, footerNote = "" }) {
  if (!invoice) throw new Error("Invoice data not found");
  const {
    id,
    company = {},
    client = {},
    items = [],
    issueDate,
    dueDate,
    subtotal = 0,
    vat = 0,
    grandTotal = 0,
  } = invoice;

  return (
    <div className="ib-invoice-paper ib-tmpl-formal">
      {/* ─── FORMAL HEADER LOGO SLOT ─── */}
      <div className="ib-inv-formal-title-section">
        <div className="ib-inv-formal-title-spacer" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h1 className="ib-inv-formal-title">INVOICE</h1>
          {company.logo ? <CompanyLogo logo={company.logo} size={56} /> : null}
        </div>
      </div>

      {/* ─── INVOICE META ─── */}
      <div className="ib-inv-formal-meta-grid">
        <div className="ib-inv-formal-meta-row">
          <div className="ib-formal-meta-item">
            <label className="ib-formal-meta-label">Invoice Number</label>
            <div className="ib-formal-meta-value">{id}</div>
          </div>
          <div className="ib-formal-meta-item">
            <label className="ib-formal-meta-label">Amount Due</label>
            <div className="ib-formal-meta-value">{fmt(grandTotal)}</div>
          </div>
        </div>

        <div className="ib-inv-formal-meta-row">
          <div className="ib-formal-meta-item">
            <label className="ib-formal-meta-label">Issue Date</label>
            <div className="ib-formal-meta-value">{issueDate}</div>
          </div>
          <div className="ib-formal-meta-item">
            <label className="ib-formal-meta-label">Due Date</label>
            <div className="ib-formal-meta-value">{dueDate}</div>
          </div>
        </div>

        {invoice.preparedBy && (
          <div className="ib-inv-formal-meta-row" style={{ marginTop: 8 }}>
            <div className="ib-formal-meta-item">
              <label className="ib-formal-meta-label">Prepared By</label>
              <div className="ib-formal-meta-value">{invoice.preparedBy}</div>
            </div>
          </div>
        )}
      </div>

      {/* ─── PARTIES ─── */}
      <div className="ib-inv-formal-parties">
        <div className="ib-inv-formal-party-block">
          <label className="ib-formal-party-label">FROM</label>
          <div className="ib-formal-party-name">{company.name}</div>
          <div className="ib-formal-party-info">
            {company.address && <div>{company.address}</div>}
            {company.email && <div>{company.email}</div>}
            {company.phone && <div>{company.phone}</div>}
            {company.tin && <div>Tax ID: {company.tin}</div>}
          </div>
        </div>

        <div className="ib-inv-formal-party-block">
          <label className="ib-formal-party-label">BILL TO</label>
          <div className="ib-formal-party-name">{client.name}</div>
          <div className="ib-formal-party-info">
            {client.address && <div>{client.address}</div>}
            {client.email && <div>{client.email}</div>}
            {client.phone && <div>{client.phone}</div>}
            {client.tin && <div>Tax ID: {client.tin}</div>}
          </div>
        </div>
      </div>

      {/* ─── ITEMS TABLE ─── */}
      <table className="ib-inv-formal-table">
        <thead>
          <tr>
            <th className="ib-formal-col-desc">Description</th>
            <th className="ib-formal-col-qty">Qty</th>
            <th className="ib-formal-col-price">Unit Price</th>
            <th className="ib-formal-col-amount">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.length > 0 ? (
            items.map((item, i) => (
              <tr key={i}>
                <td>
                  <div className="ib-formal-item-desc">{item.description}</div>
                  {item.type && (
                    <div style={{ fontSize: 10, color: "#888", marginTop: 2, textTransform: "uppercase", fontWeight: 500 }}>
                      {item.type}
                    </div>
                  )}
                  {item.detail && (
                    <div style={{ fontSize: 10, color: "#999", marginTop: 2, fontStyle: "italic" }}>{item.detail}</div>
                  )}
                </td>
                <td className="ib-formal-col-qty">{item.qty || 0}</td>
                <td className="ib-formal-col-price">{fmt(item.unitPrice || 0)}</td>
                <td className="ib-formal-col-amount">{fmt((item.qty || 0) * (item.unitPrice || 0))}</td>
              </tr>
            ))
          ) : (
            <>
              <tr><td colSpan="4" style={{ height: 44 }}></td></tr>
              <tr><td colSpan="4" style={{ height: 44 }}></td></tr>
              <tr><td colSpan="4" style={{ height: 44 }}></td></tr>
            </>
          )}
        </tbody>
      </table>

      {/* ─── TOTALS ─── */}
      <div className="ib-inv-formal-totals-section">
        <div className="ib-formal-totals-spacer" />
        <div className="ib-inv-formal-totals-block">
          <div className="ib-formal-tot-row">
            <span className="ib-formal-tot-label">Subtotal</span>
            <span className="ib-formal-tot-value">{fmt(subtotal)}</span>
          </div>

          {vat > 0 && (
            <div className="ib-formal-tot-row">
              <span className="ib-formal-tot-label">VAT ({invoice.vat_percentage}%)</span>
              <span className="ib-formal-tot-value">{fmt(vat)}</span>
            </div>
          )}

          <div className="ib-formal-tot-divider" />

          <div className="ib-formal-tot-row grand">
            <span className="ib-formal-tot-label">TOTAL AMOUNT DUE</span>
            <span className="ib-formal-tot-value">{fmt(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* ─── FOOTER DIVIDER ─── */}
      <div className="ib-inv-formal-footer-divider" />

      {/* ─── FOOTER ─── */}
      <div className="ib-inv-formal-footer">
        <div className="ib-formal-footer-text">
          {footerNote || "Thank you for your business"}
        </div>
      </div>
    </div>
  );
}

export function InvoicePaper({ templateId = "minimal", invoice, footerNote }) {
  if (!invoice) throw new Error("Invoice data not found");
  if (templateId === "classic") {
    return <ClassicPaper invoice={invoice} footerNote={footerNote} />;
  }
  if (templateId === "formal") {
    return <FormalPaper invoice={invoice} footerNote={footerNote} />;
  }
  return <MinimalPaper invoice={invoice} footerNote={footerNote} />;
}
