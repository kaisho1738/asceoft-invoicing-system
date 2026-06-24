import { useState } from "react";
import { useOrganizationList } from "@clerk/react";
import { useNavigate, useLocation } from "react-router-dom";
import { OrganizationSwitcher, UserButton, useAuth } from "../auth";

function CreateCompanyPanel({ getToken, navigate }) {
  const { createOrganization } = useOrganizationList();
  const [companyName, setCompanyName] = useState("");
  const [companyTin, setCompanyTin] = useState("");
  const [createCompanyError, setCreateCompanyError] = useState("");
  const [isCreatingCompany, setIsCreatingCompany] = useState(false);
  const [isCreateCompanyOpen, setIsCreateCompanyOpen] = useState(false);

  function slugify(value) {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  }

  async function handleCreateCompany(event) {
    event.preventDefault();
    const trimmedName = companyName.trim();
    const trimmedTin = companyTin.trim();

    if (!trimmedName || !trimmedTin) {
      setCreateCompanyError("Company name and TIN are required.");
      return;
    }

    setIsCreatingCompany(true);
    setCreateCompanyError("");

    try {
      const createdOrganization = await createOrganization({
        name: trimmedName,
        slug: slugify(trimmedName),
        publicMetadata: { tin: trimmedTin },
      });

      const token = await getToken();
      if (token) {
        await fetch("http://localhost:4000/api/organizations/sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...createdOrganization,
            createdBy: createdOrganization?.createdBy || undefined,
            publicMetadata: { tin: trimmedTin },
          }),
        });
      }

      setCompanyName("");
      setCompanyTin("");
      setIsCreateCompanyOpen(false);
      navigate("/");
    } catch (error) {
      setCreateCompanyError(error.message || "Unable to create company.");
    } finally {
      setIsCreatingCompany(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%", marginTop: 10 }}
        onClick={() => setIsCreateCompanyOpen((value) => !value)}
      >
        {isCreateCompanyOpen ? "Close" : "Create Company"}
      </button>
      {isCreateCompanyOpen && (
        <form onSubmit={handleCreateCompany} style={{ marginTop: 10 }}>
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label htmlFor="companyName" style={{ display: "block", marginBottom: 4 }}>
              Company Name
            </label>
            <input
              id="companyName"
              type="text"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              placeholder="Acme Corp"
              required
            />
          </div>
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label htmlFor="companyTin" style={{ display: "block", marginBottom: 4 }}>
              TIN
            </label>
            <input
              id="companyTin"
              type="text"
              value={companyTin}
              onChange={(event) => setCompanyTin(event.target.value)}
              placeholder="123-456-789"
              required
            />
          </div>
          {createCompanyError && <p style={{ color: "#ff6b6b", fontSize: 12 }}>{createCompanyError}</p>}
          <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={isCreatingCompany}>
            {isCreatingCompany ? "Creating..." : "Save Company"}
          </button>
        </form>
      )}
    </>
  );
}

export default function AppShell({
  breadcrumb,
  topbarActions,
  children,
  clientCount = 0,
  invoiceCount = 0,
  error,
  message,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { getToken } = useAuth();
  const isClients = location.pathname === "/";
  const isInvoices = location.pathname === "/invoices";
  const hasClerkKey = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

  return (
    <div className="app-root">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-mark">
            <div className="logo-icon">
              <i className="ti ti-receipt-2" />
            </div>
            <div>
              <div className="logo-text">Asceoft</div>
              <div className="logo-sub">Invoicing</div>
            </div>
          </div>
        </div>
        <nav className="nav-section">
          <div className="nav-label nav-label-spaced">Menu</div>
          <button
            type="button"
            className={`nav-item${isClients ? " active" : ""}`}
            onClick={() => navigate("/")}
          >
            <i className="ti ti-users" /> <span>Clients</span>
            <span className="nav-badge">{clientCount}</span>
          </button>
          <button
            type="button"
            className={`nav-item${isInvoices ? " active" : ""}`}
            onClick={() => navigate("/invoices")}
          >
            <i className="ti ti-file-invoice" /> <span>Invoices</span>
            <span className="nav-badge">{invoiceCount}</span>
          </button>
          <button type="button" className="nav-item">
            <i className="ti ti-credit-card" /> <span>Payments</span>
          </button>
          <button type="button" className="nav-item">
            <i className="ti ti-package" /> <span>Inventory</span>
          </button>
          <div className="nav-label nav-label-spaced">System</div>
          <button type="button" className="nav-item">
            <i className="ti ti-settings" /> <span>Settings</span>
          </button>
        </nav>
        <div className="sidebar-footer">
          <div className="org-switcher-container">
            <OrganizationSwitcher
              hidePersonal
              afterCreateOrganizationUrl="/"
              afterSelectOrganizationUrl="/"
              afterLeaveOrganizationUrl="/"
              organizationProfileMode="modal"
              appearance={{
                elements: {
                  organizationSwitcherTrigger: "org-switcher-trigger",
                },
              }}
            />
          </div>
          {hasClerkKey && <CreateCompanyPanel getToken={getToken} navigate={navigate} />}
        </div>
      </aside>

      <div className="main-wrap">
        <div className="topbar">
          <div className="breadcrumb">
            <i className="ti ti-home" style={{ fontSize: 13 }} />
            <i className="ti ti-chevron-right" style={{ fontSize: 11 }} />
            <span>{breadcrumb}</span>
          </div>
          <div className="topbar-actions">
            {topbarActions}
            <div className="user-button-container">
              <UserButton afterSignOutUrl="/" showName />
            </div>
          </div>
        </div>
        {children}
      </div>

      {(error || message) && (
        <footer className={error ? "toast error" : "toast success"}>
          {error || message}
        </footer>
      )}
    </div>
  );
}
