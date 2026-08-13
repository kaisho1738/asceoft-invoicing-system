import { createContext, useContext, useMemo, useState } from "react";
import {
  ClerkProvider,
  OrganizationSwitcher as ClerkOrganizationSwitcher,
  Show as ClerkShow,
  SignIn as ClerkSignIn,
  SignUp as ClerkSignUp,
  UserButton as ClerkUserButton,
  useAuth as useClerkAuth,
} from "@clerk/react";

const hasClerkKey = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

const LocalAuthContext = createContext({
  isSignedIn: true,
  orgId: "local-org",
  orgRole: "org:super_admin",
  orgSlug: "local-demo",
  getToken: async () => "local-token",
  signOut: () => {},
});

function LocalAuthProvider({ children }) {
  const [isSignedIn, setIsSignedIn] = useState(true);

  const authValue = useMemo(
    () => ({
      isSignedIn,
      orgId: isSignedIn ? "local-org" : null,
      orgRole: isSignedIn ? "org:super_admin" : null,
      orgSlug: isSignedIn ? "local-demo" : null,
      getToken: async () => (isSignedIn ? "local-token" : null),
      signOut: () => setIsSignedIn(false),
    }),
    [isSignedIn],
  );

  return <LocalAuthContext.Provider value={authValue}>{children}</LocalAuthContext.Provider>;
}

export function AuthProvider({ children }) {
  if (!hasClerkKey) {
    return <LocalAuthProvider>{children}</LocalAuthProvider>;
  }

  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      afterSignOutUrl="/sign-in"
    >
      {children}
    </ClerkProvider>
  );
}

export function useAuth() {
  if (!hasClerkKey) {
    return useContext(LocalAuthContext);
  }

  return useClerkAuth();
}

export function SignIn(props) {
  if (hasClerkKey) {
    return <ClerkSignIn {...props} />;
  }

  return (
    <div className="auth-card">
      <div className="logo-mark">
        <div className="logo-icon">
          <i className="ti ti-building-community" />
        </div>
        <div>
          <div className="logo-text">Local demo mode</div>
          <div className="logo-sub">Clerk keys are not configured</div>
        </div>
      </div>
      <h2>Demo session active</h2>
      <p className="auth-copy">
        The app is running with built-in local auth so you can test the UI without Clerk.
      </p>
    </div>
  );
}

export function SignUp(props) {
  if (hasClerkKey) {
    return <ClerkSignUp {...props} />;
  }

  return <SignIn {...props} />;
}

export function UserButton(props) {
  if (hasClerkKey) {
    return <ClerkUserButton {...props} />;
  }

  return (
    <div className="user-button-fallback">
      <span>Local Demo</span>
    </div>
  );
}

export function OrganizationSwitcher(props) {
  if (hasClerkKey) {
    return <ClerkOrganizationSwitcher {...props} />;
  }

  return (
    <button type="button" className="org-switcher-trigger" disabled>
      Local Demo Org
    </button>
  );
}

export function Show({ when, fallback = null, children }) {
  if (hasClerkKey) {
    return <ClerkShow when={when} fallback={fallback}>{children}</ClerkShow>;
  }

  return children;
}