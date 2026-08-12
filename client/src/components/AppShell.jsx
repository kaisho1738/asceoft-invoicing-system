import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { OrganizationSwitcher, UserButton, useAuth } from "../auth";
import { fetchCompanyProfile, updateCompanyProfile } from "../api";
import CompleteProfileModal from "./CompleteProfileModal";
import logo from '../assets/logo-full.svg';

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
  const { getToken, orgId } = useAuth();
  const [profile, setProfile] = useState(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function checkProfile() {
      if (!orgId) return;
      try {
        const token = await getToken();
        const data = await fetchCompanyProfile(token, orgId);
        if (isMounted && data) {
          setProfile(data);
          if (!data.is_profile_complete) {
            setShowModal(true);
          } else {
            setShowModal(false);
          }
        }
      } catch (err) {
        console.error("Failed to check company profile:", err);
      }
    }
    checkProfile();
    return () => { isMounted = false; };
  }, [getToken, orgId]);

  const handleProfileSubmit = async (profileData) => {
    const token = await getToken();
    const updated = await updateCompanyProfile(token, orgId, profileData);
    setProfile(updated);
    setShowModal(false);
  };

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
  const isCompanyMgmt = location.pathname === "/company-management";

  return (
    <div className="app-root">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-mark">
            <div>
              <img
                src={logo}
                alt="Asceoft Invoicing Logo"
              />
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
          <div className="nav-label nav-label-spaced">System</div>
          <button
            type="button"
            className={`nav-item${isCompanyMgmt ? " active" : ""}`}
            onClick={() => navigate("/company-management")}
          >
            <i className="ti ti-building-community" /> <span>Company Management</span>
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

      <CompleteProfileModal
        isOpen={showModal}
        initialData={profile}
        onSubmit={handleProfileSubmit}
      />
    </div>
  );
}
