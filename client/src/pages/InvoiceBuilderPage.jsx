import { useEffect, useRef, useState } from "react";
import html2pdf from "html2pdf.js";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { fetchInvoiceById, sendInvoiceEmail, fetchCompanyBranding, getInvoiceUploadUrl } from "../api";
import {
  TEMPLATES,
  TemplateCard,
  InvoicePaper,
  CompanyLogo,
  getNormalizedInvoice,
  fmt,
} from "../components/templates/InvoiceTemplates";

/* ─────────────────────────────────────────────
   Toast helper
   ───────────────────────────────────────────── */
function useToast() {
  const [toast, setToast] = useState({ visible: false, msg: "", type: "success" });
  const timerRef = useRef(null);

  const showToast = (msg, { duration = 3000, type = "success" } = {}) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ visible: true, msg, type });
    if (duration > 0) {
      timerRef.current = setTimeout(() => {
        setToast({ visible: false, msg: "", type: "success" });
      }, duration);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { toast, showToast };
}

/* ─────────────────────────────────────────────
   Main Page Component
   ───────────────────────────────────────────── */
export default function InvoiceBuilderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { getToken, orgId } = useAuth();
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
        const branding = await fetchCompanyBranding(token, orgId);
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
  }, [getToken, orgId]);

  async function handleSendInvoice() {
    if (!paperRef.current) return;
    showToast("Generating invoice PDF…", { duration: 0, type: "loading" });
    try {
      const pdfBlob = await generatePdfBlob(paperRef.current);
      const token = await getToken();

      showToast("Uploading attachment…", { duration: 0, type: "loading" });
      const { signedUrl, storagePath } = await getInvoiceUploadUrl(token, orgId, invoice.numericId);

      const uploadRes = await fetch(signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "application/pdf",
        },
        body: pdfBlob,
      });

      if (!uploadRes.ok) {
        throw new Error("Failed to upload invoice attachment.");
      }

      showToast("Sending invoice email…", { duration: 0, type: "loading" });
      const filename = `${invoice.id.replace(/\//g, "-")}_${invoice.client.name.replace(/\s+/g, "_")}.pdf`;
      await sendInvoiceEmail(token, orgId, invoice.numericId, {
        clientEmail: invoice.client.email,
        clientName: invoice.client.name,
        attachmentPath: storagePath,
        filename,
      });
      showToast(`Invoice sent to ${invoice.client.email}`, { type: "success", duration: 3000 });
    } catch (err) {
      console.error("Failed to send invoice:", err);
      showToast(err?.message || "Failed to send invoice.", { type: "error", duration: 5000 });
    }
  }

  async function generatePdfBlob(element) {
    const opt = {
      margin: 0,
      image: { type: "png", quality: 1 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    };
    return await html2pdf().set(opt).from(element).outputPdf("blob");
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
        const data = await fetchInvoiceById(token, orgId, invoiceIdParam);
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
  }, [invoiceIdParam, stateInvoice, getToken, orgId]);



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
            disabled={invoice.status === "paid"}
            title={invoice.status === "paid" ? "Cannot send a paid invoice" : undefined}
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
                    {TEMPLATES.map((tmpl) => {
                      const isSelected = activeTemplate === tmpl.id;
                      const isLockedOut = Boolean(defaultTemplate && defaultTemplate !== tmpl.id);
                      return (
                        <TemplateCard
                          key={tmpl.id}
                          template={tmpl}
                          isSelected={isSelected}
                          isLockedOut={isLockedOut}
                          isDisabled={Boolean(defaultTemplate)}
                          onSelect={(id) => setActiveTemplate(id)}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="ib-section">
                  <div className="ib-section-label">Invoice Settings</div>
                  <div className="ib-form-group">
                    <label>Invoice Number</label>
                    <input type="text" value={invoice.id} readOnly />
                  </div>
                  {invoice.preparedBy && (
                    <div className="ib-form-group">
                      <label>Prepared By</label>
                      <input type="text" value={invoice.preparedBy} readOnly />
                    </div>
                  )}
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
                      <span>Logo configuration is managed in Company Management.</span>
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
              <InvoicePaper templateId={activeTemplate} invoice={invoice} footerNote={footerNote} />
            </div>
          </div>
        </div>
      </div>

      {/* ── TOAST ── */}
      <div className={`ib-toast${toast.visible ? " show" : ""} ib-toast-${toast.type}`} role="status" aria-live="polite">
        <i
          className={`ti ${toast.type === "loading" ? "ti-loader-2" : toast.type === "error" ? "ti-x-circle" : "ti-circle-check"}`}
          aria-hidden="true"
          style={toast.type === "loading" ? { animation: "spin 1s linear infinite" } : {}}
        />
        <span>{toast.msg}</span>
      </div>
    </div>
  );
}
