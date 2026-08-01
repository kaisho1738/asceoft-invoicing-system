import { useEffect, useRef, useState } from "react";
import html2pdf from "html2pdf.js";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { fetchInvoiceById, sendInvoiceEmail, fetchCompanyBranding } from "../api";

function fmt(n) {
  return "₱" + Number(n || 0).toLocaleString("en-PH");
}

function getNormalizedInvoice(inv) {
  if (!inv) return null;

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

  const rawItems = inv.items || inv.invoiceitems || [];
  const mappedItems = rawItems.map((item, idx) => {
    const qty = Number(item.quantity || item.qty || 1);
    const unitPrice = Number(item.unit_price || item.unitPrice || item.rate || 0);
    const total = Number(item.subtotal || item.total || qty * unitPrice);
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
    : Number(inv.subtotal || inv.total_amount || 0);

  const grandTotal = Number(inv.total_amount || inv.grandTotal || subtotal);
  const vat = inv.vat !== undefined ? Number(inv.vat) : 0;

  const client = inv.client || {};
  const billing = client.billinginformation?.[0] || {};
  const contact = client.contactpersons?.[0] || {};
  const company = inv.company || {};

  return {
    id: idStr, numericId,
    issueDate: inv.invoice_date || inv.issueDate || "N/A",
    dueDate: inv.due_date || inv.dueDate || "N/A",
    footer: "Thank you for your business. Please remit by due date.",
    status: inv.status || " ",
    company: {
      name: company.legal_name || "",
      tin: company.tin || "",
      logo: company.company_logo || "",
      address: company.address || company.billing_address || "",
      email: company.email || "",
      phone: company.phone || "",
    },
    client: {
      name: inv.client_name
        || (client.client_type === "corporate"
          ? client.display_name
          : `${contact.first_name || ""} ${contact.last_name || ""}`.trim())
        || "Client",
      email: billing.email || contact.email || inv.client_email || "",
      address: billing.billing_address || "",
      tin: billing.tin || "",
      phone: billing.phone || contact.phone || "",
    },
    items: mappedItems,
    subtotal,
    vat,
    grandTotal,
  };
}

/* ─────────────────────────────────────────────
   Toast helper
   ───────────────────────────────────────────── */
function useToast() {
  const [toast, setToast] = useState({ visible: false, msg: "" });
  const timerRef = useRef(null);

  function showToast(msg) {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ visible: true, msg });
    timerRef.current = setTimeout(() => setToast({ visible: false, msg: "" }), 2600);
  }

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  return { toast, showToast };
}

function CompanyLogo({ logo, className = "ib-logo-icon-sm", size = 32 }) {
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

/* ─────────────────────────────────────────────
   Invoice Paper — Minimal template
   ───────────────────────────────────────────── */
function MinimalPaper({ invoice, footerNote }) {
  return (
    <div className="ib-invoice-paper ib-tmpl-minimal">
      {/* Header */}
      <div className="ib-inv-top">
        <div className="ib-inv-logo-area">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <CompanyLogo logo={invoice.company.logo} />
            <div className="ib-inv-company-name">{invoice.company.name}</div>
          </div>
          <div className="ib-inv-company-sub">
            TIN: {invoice.company.tin}
          </div>
        </div>
        <div className="ib-inv-meta-right">
          <div className="ib-inv-label">INVOICE</div>
          <div className="ib-inv-num">{invoice.id}</div>
          <div className="ib-inv-dates">
            <span>Issued: {invoice.issueDate}</span>
            <span>Due: {invoice.dueDate}</span>
          </div>
        </div>
      </div>

      <div className="ib-inv-divider" />

      {/* Bill from / to */}
      <div className="ib-inv-parties">
        <div>
          <div className="ib-party-label">Bill From</div>
          <div className="ib-party-name">{invoice.company.name}</div>
          <div className="ib-party-detail">TIN: {invoice.company.tin}</div>
        </div>
        <div>
          <div className="ib-party-label">Bill To</div>
          <div className="ib-party-name">{invoice.client.name}</div>
          <div className="ib-party-detail">
            {invoice.client.address && <>{invoice.client.address}<br /></>}
            {invoice.client.email} · TIN: {invoice.client.tin}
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
          {invoice.items.map((item, i) => (
            <tr key={i}>
              <td>
                {item.description}{" "}
                <span className={`ib-item-tag ib-tag-${item.type}`}>
                  {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                </span>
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

      {/* Totals */}
      <div className="ib-inv-totals-block">
        <div className="ib-inv-totals-inner">
          <div className="ib-tot-row"><span className="ib-tot-label">Subtotal</span><span className="ib-tot-val">{fmt(invoice.subtotal)}</span></div>
          {invoice.vat > 0 && (
            <div className="ib-tot-row"><span className="ib-tot-label">VAT (12%)</span><span className="ib-tot-val">{fmt(invoice.vat)}</span></div>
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
          <div className="ib-inv-pmt-item">
          </div>
        </div>
      </div>

      <div className="ib-inv-footer-note">{footerNote}</div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Invoice Paper — Classic template
   ───────────────────────────────────────────── */
function ClassicPaper({ invoice, footerNote }) {
  return (
    <div className="ib-invoice-paper ib-tmpl-classic">
      <div className="ib-inv-top-bar">
        <div>
          <div className="ib-inv-company-name-classic">{invoice.company.name}</div>
          <div style={{ fontSize: "11.5px", color: "#888", marginTop: 2 }}>
            TIN: {invoice.company.tin}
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
          <div className="ib-party-name">{invoice.client.name}</div>
          <div className="ib-party-detail">
            {invoice.client.address && <>{invoice.client.address} · </>}
            {invoice.client.email} · TIN: {invoice.client.tin}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ib-party-label">Details</div>
          <div className="ib-party-detail">Issued: {invoice.issueDate}</div>
          <div className="ib-party-detail">Due: <strong>{invoice.dueDate}</strong></div>
          <div className="ib-party-detail">Terms: {invoice.paymentTerms}</div>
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
          {invoice.items.map((item, i) => (
            <tr key={i}>
              <td>
                {item.description}{" "}
                <span className={`ib-item-tag ib-tag-${item.type}`}>
                  {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                </span>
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
            <div className="ib-tot-row"><span className="ib-tot-label">VAT (12%)</span><span className="ib-tot-val">{fmt(invoice.vat)}</span></div>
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

/* ─────────────────────────────────────────────
   Invoice Paper — Formal template
   ───────────────────────────────────────────── */
function FormalPaper({ invoice = {}, footerNote = '' }) {
  const {
    id,
    company = {},
    client = {},
    items = [],
    issueDate = new Date().toLocaleDateString(),
    dueDate = new Date().toLocaleDateString(),
    subtotal = 0,
    vat = 0,
    grandTotal = 0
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
      </div>

      {/* ─── PARTIES ─── */}
      <div className="ib-inv-formal-parties">
        <div className="ib-inv-formal-party-block">
          <label className="ib-formal-party-label">FROM</label>
          <div className="ib-formal-party-name">{company.name || 'Company Name'}</div>
          <div className="ib-formal-party-info">
            {company.address && <div>{company.address}</div>}
            {company.email && <div>{company.email}</div>}
            {company.phone && <div>{company.phone}</div>}
            {company.tin && <div>Tax ID: {company.tin}</div>}
          </div>
        </div>

        <div className="ib-inv-formal-party-block">
          <label className="ib-formal-party-label">BILL TO</label>
          <div className="ib-formal-party-name">{client.name || 'Client Name'}</div>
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
                  <div className="ib-formal-item-desc">{item.description || 'Item'}</div>
                  {item.type && (
                    <div style={{ fontSize: 10, color: "#888", marginTop: 2, textTransform: 'uppercase', fontWeight: 500 }}>
                      {item.type}
                    </div>
                  )}
                  {item.detail && (
                    <div style={{ fontSize: 10, color: "#999", marginTop: 2, fontStyle: 'italic' }}>{item.detail}</div>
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
              <span className="ib-formal-tot-label">VAT (12%)</span>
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
          {footerNote || 'Thank you for your business'}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main Page Component
   ───────────────────────────────────────────── */
export default function InvoiceBuilderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { getToken } = useAuth();
  const { toast, showToast } = useToast();

  const invoiceIdParam = searchParams.get("id");
  const stateInvoice = location.state?.invoice;

  const [rawInvoice, setRawInvoice] = useState(stateInvoice || null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!stateInvoice && !!invoiceIdParam);
  const [invoice, setInvoice] = useState(null);
  const [activeTab, setActiveTab] = useState("template");
  const [activeTemplate, setActiveTemplate] = useState("minimal");
  const [defaultTemplate, setDefaultTemplate] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [footerNote, setFooterNote] = useState("");
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const paperRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    async function loadCompanyBranding() {
      try {
        const token = await getToken();
        const branding = await fetchCompanyBranding(token);
        if (isMounted && branding?.default_template) {
          setDefaultTemplate(branding.default_template);
          setActiveTemplate(branding.default_template);
        }
      } catch (err) {
        console.error("Failed to load company branding in builder:", err);
      }
    }
    loadCompanyBranding();
    return () => { isMounted = false; };
  }, [getToken]);

  async function handleSendInvoice() {
    if (!paperRef.current) return;
    showToast("Sending invoice…");
    try {
      const pdfBase64 = await generatePdfBase64(paperRef.current);
      const token = await getToken();
      await sendInvoiceEmail(token, invoice.numericId, {
        clientEmail: invoice.client.email,
        clientName: invoice.client.name,
        attachment: buildAttachment(invoice, pdfBase64),
      });
      showToast(`Invoice sent to ${invoice.client.email}`);
    } catch (err) {
      console.error("Failed to send invoice:", err);
      showToast("Failed to send invoice.");
    }
  }

  async function generatePdfBase64(element) {
    const opt = {
      margin: 0,
      image: { type: "png", quality: 1 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    };
    // returns a full data URI
    const dataUri = await html2pdf().set(opt).from(element).outputPdf("datauristring");
    return dataUri.split(",")[1]; // strip the prefix, keep raw base64
  }

  function buildAttachment(invoice, pdfBase64) {
    const filename = `${invoice.id.replace(/\//g, "-")}_${invoice.client.name.replace(/\s+/g, "_")}.pdf`;
    return { filename, content: pdfBase64, contentType: "application/pdf" };
  }

  useEffect(() => {
    // derive normalized invoice and validate presence of id
    setError(null);
    if (!rawInvoice) {
      setInvoice(null);
      return;
    }
    try {
      const inv = getNormalizedInvoice(rawInvoice);
      if (!inv || !inv.id) throw new Error("Invoice ID not found");
      setInvoice(inv);
      setError(null);
    } catch (err) {
      console.error("Invoice normalization error:", err);
      setInvoice(null);
      setError(err.message || "Invalid invoice data: missing ID.");
    }
  }, [rawInvoice]);

  useEffect(() => {
    setError(null);

    if (stateInvoice) {
      setRawInvoice(stateInvoice);
      setFooterNote(stateInvoice.footer || stateInvoice.notes || "Thank you for your business.");
      setLoading(false);
      return;
    }

    if (!invoiceIdParam) {
      setError("No invoice selected. Please select or create an invoice from the Invoices page.");
      setLoading(false);
      return;
    }

    let isMounted = true;
    async function loadInvoice() {
      try {
        setLoading(true);
        const token = await getToken();
        const data = await fetchInvoiceById(token, invoiceIdParam);
        if (isMounted && data) {
          setRawInvoice(data);
          setFooterNote(data.footer || data.notes || "Thank you for your business.");
        }
      } catch (err) {
        console.error("Failed to load invoice:", err);
        if (isMounted) {
          setError(err.message || "Failed to load invoice details from the backend.");
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadInvoice();

    return () => {
      isMounted = false;
    };
  }, [invoiceIdParam, stateInvoice, getToken]);



  function adjustZoom(delta) {
    setZoom((z) => Math.min(150, Math.max(50, z + delta)));
  }

  async function handleGeneratePdf() {
    if (!paperRef.current || pdfGenerating) return;
    setPdfGenerating(true);
    showToast("Generating PDF…");
    try {
      const element = paperRef.current;
      const filename = `${invoice.id.replace(/\//g, "-")}_${invoice.client.name.replace(/\s+/g, "_")}.pdf`;
      const opt = {
        margin: 0,
        filename,
        image: { type: "png", quality: 1 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          allowTaint: true,
          backgroundColor: "#ffffff",
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      };
      await html2pdf().set(opt).from(element).save();
      showToast("PDF downloaded!");
    } catch (err) {
      console.error("PDF generation failed:", err);
      showToast("PDF generation failed.");
    } finally {
      setPdfGenerating(false);
    }
  }

  const TABS = ["template", "branding", "items", "payment"];

  if (loading) {
    return (
      <div className="ib-root" style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "var(--color-text-secondary)", fontSize: 14 }}>Loading Invoice...</div>
      </div>
    );
  }

  if (error || (!loading && !invoice)) {
    return (
      <div className="ib-root" style={{ alignItems: "center", justifyContent: "center", padding: "40px", textAlign: "center" }}>
        <div style={{ background: "#fff", padding: "32px 40px", borderRadius: "12px", border: "1px solid var(--color-border)", maxWidth: "420px", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: "16px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ width: "48px", height: "48px", borderRadius: "50%", background: "#FDE8E8", color: "#E02424", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "24px" }}>
            <i className="ti ti-alert-circle" />
          </div>
          <div>
            <div style={{ fontSize: "16px", fontWeight: "600", color: "var(--color-text-primary)", marginBottom: "6px" }}>
              Unable to Display Invoice
            </div>
            <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", lineHeight: "1.5" }}>
              {error || "Invoice not found or invalid invoice ID."}
            </div>
          </div>
          <button
            className="ib-btn ib-btn-primary"
            onClick={() => navigate("/invoices")}
            style={{ marginTop: "8px" }}
          >
            <i className="ti ti-arrow-left" aria-hidden="true" />
            Back to Invoices
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ib-root">
      {/* ── TOP BAR ── */}
      <div className="ib-topbar">
        <button
          className="ib-topbar-back"
          onClick={() => navigate("/invoices")}
          aria-label="Back to Invoices"
        >
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back to Invoices
        </button>
        <div className="ib-topbar-divider" />
        <div>
          <div className="ib-topbar-title">Invoice Builder</div>
          <div className="ib-topbar-inv-num">{invoice.id} · {invoice.client.name}</div>
        </div>
        <div className="ib-topbar-actions">
          <button
            className="ib-btn ib-btn-ghost"
            onClick={() => setPreviewOnly((v) => !v)}
          >
            <i className={`ti ${previewOnly ? "ti-layout-sidebar" : "ti-eye"}`} aria-hidden="true" />
            {previewOnly ? "Show Panel" : "Preview Mode"}
          </button>
          <button
            className="ib-btn ib-btn-success"
            onClick={handleGeneratePdf}
            disabled={pdfGenerating}
            aria-label="Generate and download PDF"
          >
            <i className={`ti ${pdfGenerating ? "ti-loader-2" : "ti-file-type-pdf"}`} aria-hidden="true"
              style={pdfGenerating ? { animation: "spin 1s linear infinite" } : {}} />
            {pdfGenerating ? "Generating…" : "Generate PDF"}
          </button>
          <button
            className="ib-btn ib-btn-primary"
            onClick={() => handleSendInvoice()}
          >
            <i className="ti ti-send" aria-hidden="true" /> Send Invoice
          </button>
        </div>
      </div>

      {/* ── BUILDER BODY ── */}
      <div className="ib-builder-body">

        {/* ── LEFT PANEL ── */}
        {!previewOnly && (
          <div className="ib-left-panel">
            <div className="ib-panel-tabs">
              {TABS.map((tab) => (
                <button
                  key={tab}
                  className={`ib-ptab${activeTab === tab ? " active" : ""}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>

            {/* TAB: TEMPLATE */}
            {activeTab === "template" && (
              <div className="ib-panel-scroll">
                <div className="ib-section">
                  <div className="ib-section-label">Choose Template</div>
                  <div className="ib-template-grid">
                    {[
                      {
                        id: "minimal",
                        name: "Minimal",
                        desc: "Clean, modern, no-frills layout",
                        headerBg: "#1a1a1a",
                        borderBottom: "none",
                        bodyLines: [
                          { type: "line" },
                          { type: "line", short: true },
                          { type: "space" },
                          { type: "line" },
                          { type: "line" },
                          { type: "line", xshort: true },
                        ]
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
                        ]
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
                        ]
                      }
                    ].map((tmpl) => {
                      const isSelected = activeTemplate === tmpl.id;
                      const isLockedOut = Boolean(defaultTemplate && defaultTemplate !== tmpl.id);

                      const cardContent = (
                        <div
                          className={`ib-template-card${isSelected ? " selected" : ""}${isLockedOut ? " locked-disabled" : ""}`}
                          onClick={() => {
                            if (!defaultTemplate) {
                              setActiveTemplate(tmpl.id);
                            }
                          }}
                          role="button"
                          tabIndex={isLockedOut ? -1 : 0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !defaultTemplate) {
                              setActiveTemplate(tmpl.id);
                            }
                          }}
                        >
                          <div className="ib-template-thumb">
                            <div className="ib-tthumb-header" style={{ background: tmpl.headerBg, borderBottom: tmpl.borderBottom }} />
                            <div className="ib-tthumb-body">
                              {tmpl.bodyLines.map((line, idx) => (
                                line.type === "space" ? (
                                  <div key={idx} style={{ height: 6 }} />
                                ) : (
                                  <div
                                    key={idx}
                                    className={`ib-tthumb-line${line.short ? " short" : ""}${line.xshort ? " xshort" : ""}`}
                                  />
                                )
                              ))}
                            </div>
                          </div>
                          <div className="ib-template-info">
                            <div className="ib-template-name">{tmpl.name}</div>
                            <div className="ib-template-desc">{tmpl.desc}</div>
                          </div>
                          {isSelected && (
                            <div className="ib-template-badge"><i className="ti ti-check" /></div>
                          )}
                        </div>
                      );

                      if (isLockedOut) {
                        return (
                          <div key={tmpl.id} className="ib-template-card-wrapper">
                            {cardContent}
                            <div className="ib-template-locked-tooltip">
                              <i className="ti ti-lock" style={{ marginRight: 4 }} />
                              Contact Super Admin to Change
                            </div>
                          </div>
                        );
                      }

                      return <div key={tmpl.id}>{cardContent}</div>;
                    })}
                  </div>
                </div>

                <div className="ib-section">
                  <div className="ib-section-label">Invoice Settings</div>
                  <div className="ib-form-group">
                    <label>Invoice Number</label>
                    <input type="text" value={invoice.id} readOnly />
                  </div>
                  <div className="ib-form-group">
                    <label>Footer / Notes</label>
                    <input
                      type="text"
                      value={footerNote}
                      onChange={(e) => setFooterNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB: BRANDING */}
            {activeTab === "branding" && (
              <div className="ib-panel-scroll">
                {invoice.company.logo && (
                  <div className="ib-section">
                    <div className="ib-section-label">
                      Company Logo{" "}
                      <span style={{ fontSize: 10, color: "var(--color-text-tertiary)", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
                        (Read-only)
                      </span>
                    </div>
                    <div className="ib-locked-notice">
                      <i className="ti ti-lock" aria-hidden="true" />
                      <span>Logo configuration is managed in Settings.</span>
                    </div>
                    <div className="ib-logo-preview-box">
                      <CompanyLogo logo={invoice.company.logo} />
                      <span className="ib-logo-name">{invoice.company.name} Logo</span>
                      <i className="ti ti-lock" style={{ fontSize: 14, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
                    </div>
                  </div>
                )}

                <div className="ib-section">
                  <div className="ib-section-label">Company Details (Read-only)</div>
                  {[
                    { label: "Company Name", value: invoice.company.name },
                    { label: "TIN", value: invoice.company.tin },
                  ].map(({ label, value }) => (
                    <div key={label} className="ib-form-group">
                      <label>
                        {label} <i className="ti ti-lock" style={{ fontSize: 12, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
                      </label>
                      <input type="text" value={value} readOnly />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: ITEMS */}
            {activeTab === "items" && (
              <div className="ib-panel-scroll">
                <div className="ib-section">
                  <div className="ib-section-label">
                    Invoice Items{" "}
                    <span style={{ fontSize: 10, color: "var(--color-text-tertiary)", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
                      (Read-only)
                    </span>
                  </div>
                  <div className="ib-locked-notice" style={{ marginBottom: 4 }}>
                    <i className="ti ti-info-circle" aria-hidden="true" />
                    <span>Items are sourced from invoice creation.</span>
                  </div>
                  <div className="ib-items-readonly">
                    <div className="ib-ir-row header">
                      <span className="ib-ir-desc">Item</span>
                      <span className="ib-ir-qty">Qty</span>
                      <span className="ib-ir-price">Unit</span>
                      <span className="ib-ir-total">Total</span>
                    </div>
                    {invoice.items.map((item, idx) => (
                      <div key={idx} className="ib-ir-row">
                        <span className="ib-ir-desc">
                          {item.description}
                          <span className={`ib-ir-type-badge${item.type === "service" ? " service" : ""}`}>
                            {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                          </span>
                        </span>
                        <span className="ib-ir-qty">{item.qty}</span>
                        <span className="ib-ir-price">{fmt(item.unitPrice)}</span>
                        <span className="ib-ir-total">{fmt(item.total)}</span>
                      </div>
                    ))}
                    <div className="ib-ir-row" style={{ background: "#FAFAF8", justifyContent: "flex-end", gap: 12, fontSize: 12 }}>
                      <span style={{ color: "var(--color-text-tertiary)" }}>Subtotal</span>
                      <span style={{ fontFamily: "'DM Mono', monospace", fontWeight: 600 }}>{fmt(invoice.subtotal)}</span>
                    </div>
                    {invoice.vat > 0 && (
                      <div className="ib-ir-row" style={{ background: "#FAFAF8", justifyContent: "flex-end", gap: 12, fontSize: 12, borderTop: "1px solid var(--color-border)" }}>
                        <span style={{ color: "var(--color-text-tertiary)" }}>VAT (12%)</span>
                        <span style={{ fontFamily: "'DM Mono', monospace" }}>{fmt(invoice.vat)}</span>
                      </div>
                    )}
                    <div className="ib-ir-row" style={{ background: "#F4F4F2", justifyContent: "flex-end", gap: 12, borderTop: "1px solid var(--color-border)" }}>
                      <span style={{ fontWeight: 600, fontSize: "12.5px" }}>Total Due</span>
                      <span style={{ fontFamily: "'DM Mono', monospace", fontWeight: 700, fontSize: 13 }}>{fmt(invoice.grandTotal)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: PAYMENT */}
            {activeTab === "payment" && (
              <div className="ib-panel-scroll">
                <div className="ib-section">
                  <div className="ib-section-label">
                    Payment Plan{" "}
                    <span style={{ fontSize: 10, color: "var(--color-text-tertiary)", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
                      (Read-only)
                    </span>
                  </div>
                  <div className="ib-locked-notice" style={{ marginBottom: 4 }}>
                    <i className="ti ti-info-circle" aria-hidden="true" />
                    <span>Payment plan set during invoice creation.</span>
                  </div>
                  <div className="ib-payment-plan-block">
                    <div className="ib-ppb-row">
                      <span className="ib-ppb-label">Total Amount</span>
                      <span className="ib-ppb-val">{fmt(invoice.grandTotal)}</span>
                    </div>
                    <div className="ib-ppb-row">
                      <span className="ib-ppb-label">Due Date</span>
                      <span className="ib-ppb-val ib-ppb-val-due">{invoice.dueDate}</span>
                    </div>
                  </div>
                </div>

                <div className="ib-section">
                  <div className="ib-section-label">Client Details</div>
                  <div className="ib-items-readonly">
                    {[
                      { label: "Name", value: invoice.client.name },
                      { label: "Email", value: invoice.client.email },
                      { label: "Address", value: invoice.client.address },
                      { label: "TIN", value: invoice.client.tin },
                    ].map(({ label, value }) => (
                      <div key={label} className="ib-ppb-row">
                        <span className="ib-ppb-label">{label}</span>
                        <span className="ib-ppb-val">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── RIGHT PREVIEW ── */}
        <div className="ib-right-preview">
          <div className="ib-preview-toolbar">
            <span className="ib-preview-toolbar-label">
              <i className="ti ti-eye" style={{ fontSize: 14, marginRight: 5 }} aria-hidden="true" />
              Live Preview —{" "}
              <strong>
                {activeTemplate.charAt(0).toUpperCase() + activeTemplate.slice(1)}
              </strong>{" "}
              Template
            </span>
            <div className="ib-zoom-controls">
              <button className="ib-zoom-btn" onClick={() => adjustZoom(-10)} aria-label="Zoom out">
                <i className="ti ti-minus" style={{ fontSize: 13 }} />
              </button>
              <span className="ib-zoom-val">{zoom}%</span>
              <button className="ib-zoom-btn" onClick={() => adjustZoom(10)} aria-label="Zoom in">
                <i className="ti ti-plus" style={{ fontSize: 13 }} />
              </button>
            </div>
          </div>

          <div
            className="ib-paper-wrap"
            style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}
          >
            <div ref={paperRef}>
              {activeTemplate === "classic" ? (
                <ClassicPaper invoice={invoice} footerNote={footerNote} />
              ) : activeTemplate === "formal" ? (
                <FormalPaper invoice={invoice} footerNote={footerNote} />
              ) : (
                <MinimalPaper invoice={invoice} footerNote={footerNote} />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── TOAST ── */}
      <div className={`ib-toast${toast.visible ? " show" : ""}`} role="status" aria-live="polite">
        <i className="ti ti-circle-check" aria-hidden="true" />
        <span>{toast.msg}</span>
      </div>
    </div>
  );
}
