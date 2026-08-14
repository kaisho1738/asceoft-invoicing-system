import { useState, useEffect, useRef } from "react";
import AppShell from "../components/AppShell";
import { useAuth } from "../auth";
import {
    fetchCompanyBranding,
    uploadCompanyLogo,
    removeCompanyLogo,
    updateDefaultTemplate,
    fetchCompanyProfile,
    updateCompanyProfile,
    fetchFinancialSettings,
    updateFinancialSettings,
    fetchClients,
    fetchAllInvoices,
    inviteMember,
} from "../api";
import { TEMPLATES, TemplateCard } from "../components/templates/InvoiceTemplates";

function escapeCsvCell(value) {
    const raw = value === null || value === undefined ? "" : String(value);
    if (/[",\n]/.test(raw)) {
        return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
}

function downloadCsv(filename, rows) {
    const csvContent = rows
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
        .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function buildClientExportRows(clients) {
    const header = [
        "Customer ID",
        "Display Name",
        "Client Type",
        "Status",
        "TIN",
        "Email",
        "Address",
        "Primary Contact",
        "Primary Contact Email",
        "Created At",
        "Updated At",
    ];

    const rows = (Array.isArray(clients) ? clients : []).map((client) => {
        const primaryContact = client.contact_persons?.find((person) => person.is_primary) || client.contact_persons?.[0] || {};
        const displayName = client.display_name || client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") || "";
        const clientType = client.client_type || (client.company_name ? "corporate" : "individual");
        const status = client.deleted_at ? "Archived" : client.status || "Active";

        return [
            client.customer_id ?? "",
            displayName,
            clientType,
            status,
            client.tin || client.billing_info?.tin || "",
            client.email || client.billing_info?.email || "",
            client.address || client.billing_address || client.billing_info?.billing_address || "",
            `${primaryContact.first_name || ""} ${primaryContact.last_name || ""}`.trim(),
            primaryContact.email || "",
            client.created_at || "",
            client.updated_at || "",
        ];
    });

    return [header, ...rows];
}

function buildInvoiceExportRows(invoices) {
    const header = [
        "Invoice ID",
        "Invoice Number",
        "Client ID",
        "Client Name",
        "Invoice Date",
        "Due Date",
        "Status",
        "Payment Status",
        "Total Amount",
        "Currency",
        "Created At",
        "Updated At",
    ];

    const rows = (Array.isArray(invoices) ? invoices : []).map((invoice) => {
        const displayName = invoice.client?.display_name || invoice.customer_name || invoice.client_name || "";
        const invoiceId = invoice.invoice_id ?? invoice.id ?? "";
        const invoiceNumber = invoice.invoice_number || invoice.number || (invoiceId ? `INV-${String(invoiceId).padStart(4, "0")}` : "");

        if (!invoice.invoice_status) {
            throw new Error(`Invoice status missing for invoice ${invoiceId || "unknown"}`);
        }

        return [
            invoiceId,
            invoiceNumber,
            invoice.client_id ?? invoice.customer_id ?? "",
            displayName,
            invoice.invoice_date || invoice.date || "",
            invoice.due_date || "",
            invoice.invoice_status,
            invoice.payment_status || "",
            Number(invoice.total_amount ?? 0).toFixed(2),
            "PHP",
            invoice.created_at || "",
            invoice.updated_at || "",
        ];
    });

    return [header, ...rows];
}

const MANAGEMENT_TABS = [
    { id: "branding", label: "Branding", icon: "ti-palette" },
    { id: "company", label: "Company", icon: "ti-building" },
    { id: "user-management", label: "User Management", icon: "ti-users" },
    { id: "financial", label: "Financial Settings", icon: "ti-currency-dollar" },
];

const TAB_CONTENT = {
    branding: {
        title: "Branding",
        subtitle: "Customize your organization's invoice template, logo, and company details.",
    },
    company: {
        title: "Company",
        subtitle: "Manage your company information and business details.",
    },
    "user-management": {
        title: "User Management",
        subtitle: "Manage team members, roles, and permissions.",
    },
    financial: {
        title: "Financial Settings",
        subtitle: "Configure billing, tax rules, and payment preferences.",
    },
};

function BrandingTab() {
    const { getToken, orgId, orgRole } = useAuth();
    const isSuperAdmin = orgRole === "org:super_admin" || !orgRole;
    const [logo, setLogo] = useState(null);
    const [defaultTemplate, setDefaultTemplate] = useState(null);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [savingTemplate, setSavingTemplate] = useState(false);
    const [feedback, setFeedback] = useState({ error: "", message: "" });
    const fileInputRef = useRef(null);

    useEffect(() => {
        let isMounted = true;
        async function loadBranding() {
            try {
                setLoading(true);
                const token = await getToken();
                const data = await fetchCompanyBranding(token, orgId);
                if (!data) {
                    throw new Error("Company branding details not found.");
                }
                if (isMounted) {
                    setLogo(data.company_logo);
                    setDefaultTemplate(data.default_template);
                }
            } catch (err) {
                console.error("Failed to load company branding:", err);
                if (isMounted) {
                    setFeedback({ error: err.message, message: "" });
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        }
        loadBranding();
        return () => { isMounted = false; };
    }, [getToken, orgId]);

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            setFeedback({ error: "Please select an image file.", message: "" });
            return;
        }

        try {
            setUploading(true);
            setFeedback({ error: "", message: "" });
            const token = await getToken();
            const formData = new FormData();
            formData.append("file", file);

            const res = await uploadCompanyLogo(token, orgId, formData);
            setLogo(res.company_logo);
            setFeedback({ error: "", message: "Company logo updated successfully!" });
        } catch (err) {
            console.error("Failed to upload logo:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleRemoveLogo = async () => {
        try {
            setUploading(true);
            setFeedback({ error: "", message: "" });
            const token = await getToken();
            await removeCompanyLogo(token, orgId);
            setLogo(null);
            setFeedback({ error: "", message: "Company logo removed." });
        } catch (err) {
            console.error("Failed to remove logo:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setUploading(false);
        }
    };

    const handleSelectTemplate = async (templateId) => {
        try {
            setSavingTemplate(true);
            setFeedback({ error: "", message: "" });
            const token = await getToken();
            const res = await updateDefaultTemplate(token, orgId, templateId);
            setDefaultTemplate(res.default_template);
            setFeedback({ error: "", message: `Default template set to ${templateId.charAt(0).toUpperCase() + templateId.slice(1)}.` });
        } catch (err) {
            console.error("Failed to update default template:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setSavingTemplate(false);
        }
    };

    const handleRemoveDefaultTemplate = async () => {
        try {
            setSavingTemplate(true);
            setFeedback({ error: "", message: "" });
            const token = await getToken();
            await updateDefaultTemplate(token, orgId, null);
            setDefaultTemplate(null);
            setFeedback({ error: "", message: "Default template removed. All templates are now freely selectable." });
        } catch (err) {
            console.error("Failed to remove default template:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setSavingTemplate(false);
        }
    };

    if (loading) {
        return (
            <div className="branding-loading">
                <i className="ti ti-loader-2 spin" /> Loading branding settings...
            </div>
        );
    }

    return (
        <div className="branding-tab-container">
            {!isSuperAdmin && (
                <div className="branding-alert" style={{ backgroundColor: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e" }}>
                    <i className="ti ti-lock" />
                    <span>Read-only view: Only Super Admins can update branding and template settings.</span>
                </div>
            )}

            {feedback.error && (
                <div className="branding-alert branding-alert-error">
                    <i className="ti ti-alert-circle" />
                    <span>{feedback.error}</span>
                </div>
            )}

            {feedback.message && (
                <div className="branding-alert branding-alert-success">
                    <i className="ti ti-circle-check" />
                    <span>{feedback.message}</span>
                </div>
            )}

            {/* Logo Section */}
            <div className="branding-section">
                <div className="branding-section-header">
                    <div>
                        <div className="branding-section-title">Company Logo</div>
                        <div className="branding-section-desc">
                            Upload your company logo to be used across all invoice templates.
                        </div>
                    </div>
                </div>

                <div className="branding-logo-row">
                    <div className="branding-logo-box">
                        {logo ? (
                            <img src={logo} alt="Company Logo" className="branding-logo-img" />
                        ) : (
                            <div className="branding-logo-placeholder">
                                <i className="ti ti-photo" />
                                <span>No logo</span>
                            </div>
                        )}
                    </div>

                    <div className="branding-logo-actions">
                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleFileChange}
                            accept="image/*"
                            style={{ display: "none" }}
                        />
                        <button
                            type="button"
                            className="ib-btn ib-btn-primary"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading || !isSuperAdmin}
                        >
                            <i className={`ti ${uploading ? "ti-loader-2 spin" : "ti-upload"}`} />
                            {uploading ? "Uploading..." : logo ? "Replace Logo" : "Upload Logo"}
                        </button>

                        {logo && (
                            <button
                                type="button"
                                className="ib-btn ib-btn-ghost"
                                onClick={handleRemoveLogo}
                                disabled={uploading || !isSuperAdmin}
                            >
                                <i className="ti ti-trash" /> Remove Logo
                            </button>
                        )}
                        <span className="branding-hint">Recommended format: PNG or SVG with transparent background.</span>
                    </div>
                </div>
            </div>

            {/* Default Template Section */}
            <div className="branding-section">
                <div className="branding-section-header">
                    <div>
                        <div className="branding-section-title">Default Invoice Template</div>
                        <div className="branding-section-desc">
                            Select a default template for new invoices. If set, this template will be enforced in the Invoice Builder.
                        </div>
                    </div>
                </div>

                <div className="ib-template-grid branding-template-grid">
                    {TEMPLATES.map((tmpl) => (
                        <TemplateCard
                            key={tmpl.id}
                            template={tmpl}
                            isSelected={defaultTemplate === tmpl.id}
                            isDisabled={savingTemplate || !isSuperAdmin}
                            onSelect={(id) => handleSelectTemplate(id)}
                        />
                    ))}
                </div>

                {defaultTemplate && (
                    <div className="branding-remove-default-wrap">
                        <button
                            type="button"
                            className="ib-btn ib-btn-ghost branding-remove-default-btn"
                            onClick={handleRemoveDefaultTemplate}
                            disabled={savingTemplate || !isSuperAdmin}
                        >
                            <i className="ti ti-x" /> Remove Default Template (Allow Free Choice)
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function CompanyDetailsTab() {
    const { getToken, orgId, orgRole } = useAuth();
    const isSuperAdmin = orgRole === "org:super_admin" || !orgRole;
    const [legalName, setLegalName] = useState("");
    const [tin, setTin] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [exporting, setExporting] = useState(null);
    const [feedback, setFeedback] = useState({ error: "", message: "" });

    useEffect(() => {
        let isMounted = true;
        async function loadProfile() {
            try {
                setLoading(true);
                const token = await getToken();
                const data = await fetchCompanyProfile(token, orgId);
                if (!data) {
                    throw new Error("Company profile details not found.");
                }
                if (isMounted) {
                    setLegalName(data.legal_name);
                    setTin(data.tin);
                }
            } catch (err) {
                console.error("Failed to load company profile:", err);
                if (isMounted) {
                    setFeedback({ error: err.message, message: "" });
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        }
        loadProfile();
        return () => { isMounted = false; };
    }, [getToken, orgId]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!legalName.trim()) {
            setFeedback({ error: "Legal business name is required.", message: "" });
            return;
        }
        if (!tin.trim()) {
            setFeedback({ error: "Tax Identification Number (TIN) is required.", message: "" });
            return;
        }

        try {
            setSaving(true);
            setFeedback({ error: "", message: "" });
            const token = await getToken();
            await updateCompanyProfile(token, orgId, {
                legal_name: legalName.trim(),
                tin: tin.trim(),
            });
            setFeedback({ error: "", message: "Company profile updated successfully!" });
        } catch (err) {
            console.error("Failed to update company profile:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setSaving(false);
        }
    };

    const handleExport = async (type) => {
        try {
            setExporting(type);
            setFeedback({ error: "", message: "" });
            const token = await getToken();

            const data = type === "clients"
                ? await fetchClients(token, orgId)
                : await fetchAllInvoices(token, orgId);

            const rows = type === "clients" ? buildClientExportRows(data) : buildInvoiceExportRows(data);
            const fileName = `${type}-${new Date().toISOString().slice(0, 10)}.csv`;

            downloadCsv(fileName, rows);
            setFeedback({
                error: "",
                message: `${type === "clients" ? "Clients" : "Invoices"} CSV exported successfully.`
            });
        } catch (err) {
            console.error(`Failed to export ${type}:`, err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setExporting(null);
        }
    };

    if (loading) {
        return (
            <div className="branding-loading">
                <i className="ti ti-loader-2 spin" /> Loading company details...
            </div>
        );
    }

    return (
        <div className="branding-tab-container" style={{ maxWidth: 640 }}>
            {!isSuperAdmin && (
                <div className="branding-alert" style={{ backgroundColor: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e" }}>
                    <i className="ti ti-lock" />
                    <span>Read-only view: Only Super Admins can edit company profile or export CSV data.</span>
                </div>
            )}

            {feedback.error && (
                <div className="branding-alert branding-alert-error">
                    <i className="ti ti-alert-circle" />
                    <span>{feedback.error}</span>
                </div>
            )}

            {feedback.message && (
                <div className="branding-alert branding-alert-success">
                    <i className="ti ti-circle-check" />
                    <span>{feedback.message}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="branding-section" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div className="branding-section-header">
                    <div>
                        <div className="branding-section-title">Business Metadata</div>
                        <div className="branding-section-desc">
                            Update your organization's legal name and Tax Identification Number (TIN).
                        </div>
                    </div>
                </div>

                <div className="form-group">
                    <label htmlFor="company-legal-name" style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "#374151" }}>
                        Legal Business Name <span style={{ color: "#ef4444" }}>*</span>
                    </label>
                    <input
                        id="company-legal-name"
                        type="text"
                        className="form-input"
                        placeholder="e.g. Acme Corporation Inc."
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        required
                        disabled={saving || !isSuperAdmin}
                    />
                </div>

                <div className="form-group">
                    <label htmlFor="company-tin" style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "#374151" }}>
                        Tax Identification Number (TIN) <span style={{ color: "#ef4444" }}>*</span>
                    </label>
                    <input
                        id="company-tin"
                        type="text"
                        className="form-input"
                        placeholder="e.g. 123-456-789-000"
                        value={tin}
                        onChange={(e) => setTin(e.target.value)}
                        required
                        disabled={saving || !isSuperAdmin}
                    />
                </div>

                <div style={{ paddingTop: 8 }}>
                    <button
                        type="submit"
                        className="ib-btn ib-btn-primary"
                        disabled={saving || !isSuperAdmin}
                    >
                        <i className={`ti ${saving ? "ti-loader-2 spin" : "ti-device-floppy"}`} />
                        {saving ? "Saving Changes..." : "Save Changes"}
                    </button>
                </div>

                <div className="branding-section" style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 16 }}>
                    <div className="branding-section-header">
                        <div>
                            <div className="branding-section-title">Data Export</div>
                            <div className="branding-section-desc">
                                Download your current clients or invoices as a CSV file for reporting or backup.
                            </div>
                        </div>
                    </div>

                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <button
                            type="button"
                            className="ib-btn ib-btn-primary"
                            onClick={() => handleExport("clients")}
                            disabled={exporting !== null || !isSuperAdmin}
                        >
                            <i className={`ti ${exporting === "clients" ? "ti-loader-2 spin" : "ti-file-export"}`} />
                            {exporting === "clients" ? "Exporting clients..." : "Export Clients CSV"}
                        </button>

                        <button
                            type="button"
                            className="ib-btn ib-btn-ghost"
                            onClick={() => handleExport("invoices")}
                            disabled={exporting !== null || !isSuperAdmin}
                        >
                            <i className={`ti ${exporting === "invoices" ? "ti-loader-2 spin" : "ti-file-export"}`} />
                            {exporting === "invoices" ? "Exporting invoices..." : "Export Invoices CSV"}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
}

function UserManagementTab() {
    const { getToken, orgId, orgRole, has } = useAuth();
    const canInvite = orgRole === "org:super_admin" || orgRole === "org:admin" || (has && has({ permission: "org:invite_member:invite_member" })) || !orgRole;
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState({ error: "", message: "" });

    const validateEmail = (email) => {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(String(email).toLowerCase());
    };

    const handleInvite = async (e) => {
        e.preventDefault();
        setFeedback({ error: "", message: "" });

        const trimmedEmail = email.trim();
        if (!trimmedEmail) {
            setFeedback({ error: "Email address is required.", message: "" });
            return;
        }

        if (!validateEmail(trimmedEmail)) {
            setFeedback({ error: "Please enter a valid email address.", message: "" });
            return;
        }

        try {
            setLoading(true);
            const token = await getToken();
            await inviteMember(token, orgId, trimmedEmail);
            setFeedback({ error: "", message: `Invitation sent successfully to ${trimmedEmail}!` });
            setEmail("");
        } catch (err) {
            console.error("Failed to invite member:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="branding-tab-container" style={{ maxWidth: 640 }}>
            {!canInvite && (
                <div className="branding-alert" style={{ backgroundColor: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e" }}>
                    <i className="ti ti-lock" />
                    <span>Read-only view: Only Admins and Super Admins can invite team members.</span>
                </div>
            )}

            {feedback.error && (
                <div className="branding-alert branding-alert-error">
                    <i className="ti ti-alert-circle" />
                    <span>{feedback.error}</span>
                </div>
            )}

            {feedback.message && (
                <div className="branding-alert branding-alert-success">
                    <i className="ti ti-circle-check" />
                    <span>{feedback.message}</span>
                </div>
            )}

            <form onSubmit={handleInvite} className="branding-section" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div className="branding-section-header">
                    <div>
                        <div className="branding-section-title">Invite Team Member</div>
                        <div className="branding-section-desc">
                            Invite a new user to join your organization as a member. They will receive an email with instructions.
                        </div>
                    </div>
                </div>

                <div className="form-group">
                    <label htmlFor="invite-email" style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "#374151" }}>
                        Email Address <span style={{ color: "#ef4444" }}>*</span>
                    </label>
                    <input
                        id="invite-email"
                        type="email"
                        className="form-input"
                        placeholder="e.g. jane@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={loading || !canInvite}
                        required
                    />
                </div>

                <div style={{ paddingTop: 8 }}>
                    <button
                        type="submit"
                        className="ib-btn ib-btn-primary"
                        disabled={loading || !canInvite}
                    >
                        <i className={`ti ${loading ? "ti-loader-2 spin" : "ti-mail-forward"}`} />
                        {loading ? "Sending Invitation..." : "Send Invitation"}
                    </button>
                </div>
            </form>
        </div>
    );
}

function FinancialTab() {
    const { getToken, orgId, orgRole } = useAuth();
    const isSuperAdmin = orgRole === "org:super_admin" || !orgRole;
    const [vatPercentage, setVatPercentage] = useState("0");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState({ error: "", message: "" });

    useEffect(() => {
        let isMounted = true;
        async function loadSettings() {
            try {
                setLoading(true);
                const token = await getToken();
                const data = await fetchFinancialSettings(token, orgId);
                if (isMounted && data) {
                    setVatPercentage(String(data.vat_percentage ?? 0));
                }
            } catch (err) {
                console.error("Failed to load financial settings:", err);
                if (isMounted) {
                    setFeedback({ error: err.message, message: "" });
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        }
        loadSettings();
        return () => { isMounted = false; };
    }, [getToken, orgId]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setFeedback({ error: "", message: "" });

        const parsedVat = parseFloat(vatPercentage);
        if (isNaN(parsedVat) || parsedVat < 0 || parsedVat > 100) {
            setFeedback({ error: "VAT percentage must be a valid number between 0 and 100.", message: "" });
            return;
        }

        try {
            setSaving(true);
            const token = await getToken();
            const res = await updateFinancialSettings(token, orgId, { vat_percentage: parsedVat });
            setVatPercentage(String(res.vat_percentage ?? parsedVat));
            setFeedback({ error: "", message: "Financial settings saved successfully!" });
        } catch (err) {
            console.error("Failed to update financial settings:", err);
            setFeedback({ error: err.message, message: "" });
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="branding-tab-container" style={{ textAlign: "center", padding: "40px 0" }}>
                <i className="ti ti-loader-2 spin" style={{ fontSize: 24, color: "#6b7280" }} />
                <p style={{ marginTop: 8, color: "#6b7280" }}>Loading financial settings...</p>
            </div>
        );
    }

    return (
        <div className="branding-tab-container" style={{ maxWidth: 640 }}>
            {!isSuperAdmin && (
                <div className="branding-alert" style={{ backgroundColor: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e" }}>
                    <i className="ti ti-lock" />
                    <span>Read-only view: Only Super Admins can update financial settings.</span>
                </div>
            )}

            {feedback.error && (
                <div className="branding-alert branding-alert-error">
                    <i className="ti ti-alert-circle" />
                    <span>{feedback.error}</span>
                </div>
            )}

            {feedback.message && (
                <div className="branding-alert branding-alert-success">
                    <i className="ti ti-circle-check" />
                    <span>{feedback.message}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="branding-section" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div className="branding-section-header">
                    <div>
                        <div className="branding-section-title">VAT Configuration</div>
                        <div className="branding-section-desc">
                            Set the default Value Added Tax (VAT) percentage applied to your invoices.
                        </div>
                    </div>
                </div>

                <div className="form-group">
                    <label htmlFor="vat-percentage" style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6, color: "#374151" }}>
                        Value Added Tax (VAT) %
                    </label>
                    <div style={{ position: "relative", maxWidth: 240 }}>
                        <input
                            id="vat-percentage"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            className="form-input"
                            placeholder="e.g. 12"
                            value={vatPercentage}
                            onChange={(e) => setVatPercentage(e.target.value)}
                            disabled={saving || !isSuperAdmin}
                            required
                        />
                    </div>
                </div>

                <div style={{ paddingTop: 8 }}>
                    <button
                        type="submit"
                        className="ib-btn ib-btn-primary"
                        disabled={saving || !isSuperAdmin}
                    >
                        <i className={`ti ${saving ? "ti-loader-2 spin" : "ti-device-floppy"}`} />
                        {saving ? "Saving Changes..." : "Save Changes"}
                    </button>
                </div>
            </form>
        </div>
    );
}

export default function CompanyManagementPage() {
    const [activeTab, setActiveTab] = useState("branding");

    const current = TAB_CONTENT[activeTab];

    return (
        <AppShell
            breadcrumb="Company Management"
            topbarActions={<div className="topbar-hint">Company settings</div>}
        >
            <div className="content">
                <div className="settings-layout">
                    <aside className="settings-sidebar">
                        <div className="settings-sidebar-title">Company Management</div>
                        <nav className="settings-nav">
                            {MANAGEMENT_TABS.map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    className={`settings-nav-item${activeTab === tab.id ? " active" : ""}`}
                                    onClick={() => setActiveTab(tab.id)}
                                >
                                    <i className={`ti ${tab.icon}`} />
                                    <span>{tab.label}</span>
                                </button>
                            ))}
                        </nav>
                    </aside>

                    <div className="settings-main">
                        <div className="settings-tab">
                            <div className="settings-header">
                                <div>
                                    <div className="settings-header-title">{current.title}</div>
                                    <div className="settings-header-subtitle">{current.subtitle}</div>
                                </div>
                            </div>

                            {activeTab === "branding" ? (
                                <BrandingTab />
                            ) : activeTab === "company" ? (
                                <CompanyDetailsTab />
                            ) : activeTab === "user-management" ? (
                                <UserManagementTab />
                            ) : activeTab === "financial" ? (
                                <FinancialTab />
                            ) : (
                                <div className="settings-placeholder">
                                    <p>{current.title} settings content coming soon.</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </AppShell>
    );
}

