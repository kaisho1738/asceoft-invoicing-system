import { useState } from "react";
import AppShell from "../components/AppShell";

const SETTINGS_TABS = [
    { id: "branding", label: "Branding", icon: "ti-palette" },
    { id: "profile", label: "Profile", icon: "ti-user" },
    { id: "company", label: "Company", icon: "ti-building" },
    { id: "user-management", label: "User Management", icon: "ti-users" },
    { id: "financial", label: "Financial Settings", icon: "ti-currency-dollar" },
];

const TAB_CONTENT = {
    branding: {
        title: "Branding",
        subtitle: "Customize your organization's invoice template, logo, and company details.",
    },
    profile: {
        title: "Profile",
        subtitle: "Manage your personal information.",
    },
    company: {
        title: "Company",
        subtitle: "Information about your organization.",
    },
    "user-management": {
        title: "User Management",
        subtitle: "Manage Team Members and their roles.",
    },
    financial: {
        title: "Financial Settings",
        subtitle: "Configure the billing and financial rules.",
    },
};

export default function SettingsPage() {
    const [activeTab, setActiveTab] = useState("branding");

    const current = TAB_CONTENT[activeTab];

    return (
        <AppShell
            breadcrumb="Settings"
            topbarActions={<div className="topbar-hint">Workspace settings</div>}
        >
            <div className="content">
                <div className="settings-layout">
                    <aside className="settings-sidebar">
                        <div className="settings-sidebar-title">Settings</div>
                        <nav className="settings-nav">
                            {SETTINGS_TABS.map((tab) => (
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

                            <div className="settings-placeholder">
                                <p>{current.title} settings.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
