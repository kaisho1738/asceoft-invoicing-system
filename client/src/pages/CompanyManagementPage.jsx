import { useState, useEffect, useRef } from "react";
import AppShell from "../components/AppShell";
import { useAuth } from "../auth";
import {
    fetchCompanyBranding,
    uploadCompanyLogo,
    removeCompanyLogo,
    updateDefaultTemplate,
    fetchCompanyProfile,
    updateCompanyProfile
} from "../api";
import { TEMPLATES, TemplateCard } from "../components/templates/InvoiceTemplates";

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
    const { getToken, orgId } = useAuth();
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
                            disabled={uploading}
                        >
                            <i className={`ti ${uploading ? "ti-loader-2 spin" : "ti-upload"}`} />
                            {uploading ? "Uploading..." : logo ? "Replace Logo" : "Upload Logo"}
                        </button>

                        {logo && (
                            <button
                                type="button"
                                className="ib-btn ib-btn-ghost"
                                onClick={handleRemoveLogo}
                                disabled={uploading}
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
                            isDisabled={savingTemplate}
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
                            disabled={savingTemplate}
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
    const { getToken, orgId } = useAuth();
    const [legalName, setLegalName] = useState("");
    const [tin, setTin] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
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

    if (loading) {
        return (
            <div className="branding-loading">
                <i className="ti ti-loader-2 spin" /> Loading company details...
            </div>
        );
    }

    return (
        <div className="branding-tab-container" style={{ maxWidth: 640 }}>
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
                        disabled={saving}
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
                        disabled={saving}
                    />
                </div>

                <div style={{ paddingTop: 8 }}>
                    <button
                        type="submit"
                        className="ib-btn ib-btn-primary"
                        disabled={saving}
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

