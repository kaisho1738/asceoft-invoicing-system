import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { OrganizationSwitcher, UserButton } from "../auth";

export default function AppShell({
  breadcrumb,
  topbarActions,
  children,
  clientCount = 0,
  invoiceCount = 0,
  error,
  message,
  setError,
  setMessage,
}) {
  useEffect(() => {
    if (error || message) {
      const timer = setTimeout(() => {
        setError?.("");
        setMessage?.("");
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [error, message, setError, setMessage]);

  const navigate = useNavigate();
  const location = useLocation();
  const isClients = location.pathname === "/";
  const isInvoices = location.pathname === "/invoices";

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
