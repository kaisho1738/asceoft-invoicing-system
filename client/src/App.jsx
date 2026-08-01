import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { UserButton, useAuth, SignIn, SignUp } from "./auth";
import ClientsPage from "./pages/ClientsPage";
import InvoicesPage from "./pages/InvoicesPage";
import InvoiceBuilderPage from "./pages/InvoiceBuilderPage";
import SettingsPage from "./pages/SettingsPage";
import CompanyManagementPage from "./pages/CompanyManagementPage";

function OrgRequiredShell({ orgSlug }) {
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="logo-mark">
          <div className="logo-icon">
            <i className="ti ti-building-community" />
          </div>
          <div>
            <div className="logo-text">Organization needed</div>
            <div className="logo-sub">Select or create one</div>
          </div>
        </div>
        <h2>Pick a workspace</h2>
        <p className="auth-copy">
          {orgSlug
            ? `The current session is signed in under ${orgSlug}, but no active organization is selected.`
            : "Create or choose an organization to load client records."}
        </p>
        <div className="org-controls">
          <UserButton afterSignOutUrl="/" showName />
        </div>
      </div>
    </div>
  );
}

function AuthenticatedApp() {
  const { isSignedIn, orgId, orgSlug } = useAuth();

  if (!isSignedIn) return <Navigate to="/sign-in" replace />;
  if (!orgId) return <OrgRequiredShell orgSlug={orgSlug} />;

  return (
    <Routes>
      <Route path="/" element={<ClientsPage />} />
      <Route path="/invoices" element={<InvoicesPage />} />
      <Route path="/invoice-builder" element={<InvoiceBuilderPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/company-management" element={<CompanyManagementPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  const { isSignedIn } = useAuth();

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/sign-in/*"
          element={
            !isSignedIn ? (
              <div className="auth-shell">
                <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" />
              </div>
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/sign-up/*"
          element={
            !isSignedIn ? (
              <div className="auth-shell">
                <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />
              </div>
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="/*" element={<AuthenticatedApp />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
