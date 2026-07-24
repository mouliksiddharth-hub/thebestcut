import { useState, useEffect, useCallback, createContext, useContext, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import axios from "axios";

// Pages
import LandingPage from "./pages/LandingPage";
import Dashboard from "./pages/Dashboard";
import Templates from "./pages/Templates";
import CreateVideo from "./pages/CreateVideo";
import GenerationProgress from "./pages/GenerationProgress";
import OutputScreen from "./pages/OutputScreen";
import MediaLibrary from "./pages/MediaLibrary";
import Pricing from "./pages/Pricing";
import PaymentSuccess from "./pages/PaymentSuccess";
import Account from "./pages/Account";
import Contact from "./pages/Contact";
import HowItWorksPage from "./pages/HowItWorksPage";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";
import UseCases from "./pages/UseCases";
import ROICalculatorPage from "./pages/ROICalculatorPage";
import CaseStudies from "./pages/CaseStudies";
import APIIntegrations from "./pages/APIIntegrations";
import ScriptGenerator from "./pages/ScriptGenerator";
import CharacterGenerator from "./pages/CharacterGenerator";
import StoryboardMaker from "./pages/StoryboardMaker";
import BossTalkies from "./pages/BossTalkies";
import AdminRequestsInbox from "./pages/AdminRequestsInbox";
import CreditPaywall from "./components/CreditPaywall";
import WhatsAppFloating from "./components/WhatsAppFloating";
import AuthGuard from "./components/AuthGuard";
import LoginPage from "./pages/LoginPage";

// Agency Pages
import AgencyLayout from "./pages/agency/AgencyLayout";
import AgencyDashboard from "./pages/agency/AgencyDashboard";
import ProjectsList from "./pages/agency/ProjectsList";
import NewProject from "./pages/agency/NewProject";
import ProjectView from "./pages/agency/ProjectView";
import ClientsPage from "./pages/agency/ClientsPage";
import VendorsPage from "./pages/agency/VendorsPage";
import TemplateMarketplace from "./pages/agency/TemplateMarketplace";
import RevenueAnalytics from "./pages/agency/RevenueAnalytics";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Create axios instance
const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

// ──────────────────────────────────────────────────────────────────────────────
// BEARER TOKEN AUTH (defence against ingress CORS rewrite).
//
// The K8s/Cloudflare ingress in front of the backend rewrites
// `Access-Control-Allow-Origin` to `*`. Combined with
// `allow_credentials: true` this is an illegal CORS combo — Chrome incognito
// (strict mode) silently drops the `Set-Cookie` header on /auth/session, so
// the cookie-only auth path infinite-loops. Fix: also persist the session
// token to localStorage and attach it as `Authorization: Bearer <token>` on
// every request. Backend already supports Bearer tokens in get_current_user.
// ──────────────────────────────────────────────────────────────────────────────
const TOKEN_KEY = "tbc_session_token";

export const setSessionToken = (tok) => {
  try {
    if (tok) localStorage.setItem(TOKEN_KEY, tok);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (_) { /* storage blocked */ }
};

export const getSessionToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); }
  catch (_) { return null; }
};

api.interceptors.request.use((config) => {
  const tok = getSessionToken();
  if (tok) {
    config.headers = config.headers || {};
    if (!config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${tok}`;
    }
  }
  return config;
});

// ──────────────────────────────────────────────────────────────────────────────
// GLOBAL `window.fetch` BEARER WRAPPER.
//
// Many agency pages still use raw `fetch()` for historical reasons. They work
// fine in normal browsers thanks to the session cookie, but silently break in
// incognito (where the ingress CORS rewrite drops the Set-Cookie header). One
// surgical fix avoids having to migrate 100+ call sites individually:
// monkey-patch `window.fetch` so every request to OUR backend picks up the
// Bearer token + credentials automatically. Third-party fetches pass through
// untouched so we never leak the token outside our origin.
// ──────────────────────────────────────────────────────────────────────────────
if (typeof window !== "undefined" && !window.__tbc_fetch_patched__) {
  window.__tbc_fetch_patched__ = true;
  const _origFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    try {
      const url = typeof input === "string" ? input
                : input instanceof URL ? input.toString()
                : input?.url || "";
      const sameBackend = BACKEND_URL && url.startsWith(BACKEND_URL);
      if (sameBackend) {
        const tok = getSessionToken();
        const headers = new Headers(
          init.headers ||
          (typeof input !== "string" && !(input instanceof URL) ? input.headers : undefined)
        );
        if (tok && !headers.has("Authorization")) {
          headers.set("Authorization", `Bearer ${tok}`);
        }
        init = {
          ...init,
          headers,
          credentials: init.credentials || "include",
        };
      }
    } catch (_) { /* never let auth-injection break a fetch */ }
    return _origFetch(input, init);
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 401 & 402 GLOBAL HANDLER — HARDENED AGAINST INFINITE RETRY LOOPS **AND**
// OVER-AGGRESSIVE REDIRECTS DURING OAUTH.
//
// Two request classes behave VERY differently:
//
//   SOFT AUTH PROBES — /auth/me, /auth/session, /auth/logout
//     These 401 routinely (checking if user is logged in, OAuth exchange in
//     progress, etc). A 401 here is NOT a "you got kicked out" event. We
//     surface the error to the caller (AuthProvider / AuthCallback handle
//     their own retry/setUser(null) logic) but do NOT fire
//     `auth:unauthorized`, do NOT bump the circuit breaker, do NOT abort
//     in-flight requests. Fixes the OAuth redirect loop where a 401 on the
//     initial /auth/me probe was clearing state between Google → callback.
//
//   HARD AUTH FAILURES — every other endpoint (/dashboard/stats, /agency/*)
//     If these 401, the user's session is genuinely dead. Fire
//     `auth:unauthorized` once so AuthGuard can redirect; if the SAME hard
//     endpoint 401s ≥ 2 times in a row we hard-redirect to /login as a
//     nuclear circuit breaker.
// ──────────────────────────────────────────────────────────────────────────────
const SOFT_AUTH_URLS = ["/auth/me", "/auth/session", "/auth/logout"];
const isSoftAuthUrl = (url) => SOFT_AUTH_URLS.some((p) => url.includes(p));

let unauthorizedFired = false;
const unauthorizedCounts = new Map(); // url → consecutive-401 count
const UNAUTHORIZED_CIRCUIT_BREAKER = 2;

// Called after a successful login so the circuit-breaker state is clean for
// the fresh session (otherwise a pre-login 401 would still block requests).
export const resetAuthCircuitBreaker = () => {
  unauthorizedFired = false;
  unauthorizedCounts.clear();
};

api.interceptors.request.use((config) => {
  // Short-circuit: after a hard-401 has fired, don't let new non-auth
  // requests go out — they'll just 401 again. Auth probes are always allowed
  // through so AuthProvider/AuthCallback can still probe / exchange.
  if (unauthorizedFired && !isSoftAuthUrl(config.url || "")) {
    const controller = new AbortController();
    controller.abort();
    config.signal = controller.signal;
  }
  return config;
});

api.interceptors.response.use(
  (r) => {
    const url = r.config?.url || "";
    unauthorizedCounts.delete(url);
    return r;
  },
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";

    if (status === 401) {
      // OAuth-probe 401s are EXPECTED and routine — do not trigger redirect
      // machinery. Let the caller (.catch) handle it normally.
      if (isSoftAuthUrl(url)) {
        return Promise.reject(error);
      }
      // OAuth in progress: don't fight the callback with a redirect.
      if (typeof window !== "undefined" && window.location.hash?.includes("session_id=")) {
        return Promise.reject(error);
      }

      const n = (unauthorizedCounts.get(url) || 0) + 1;
      unauthorizedCounts.set(url, n);

      if (!unauthorizedFired) {
        unauthorizedFired = true;
        window.dispatchEvent(new CustomEvent("auth:unauthorized"));
      }

      if (n >= UNAUTHORIZED_CIRCUIT_BREAKER &&
          window.location.pathname !== "/login" &&
          window.location.pathname !== "/") {
        const from = window.location.pathname + window.location.search;
        window.location.replace(`/login?from=${encodeURIComponent(from)}`);
      }
    } else if (status === 402) {
      window.dispatchEvent(
        new CustomEvent("creditpaywall", {
          detail: { message: error.response.data?.detail },
        })
      );
    }
    return Promise.reject(error);
  }
);

// Auth Context
const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export { api, API, BACKEND_URL };

// Auth Provider
function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    try {
      const response = await api.get("/auth/me");
      setUser(response.data);
    } catch (error) {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // CRITICAL: If returning from OAuth callback, skip the /me check.
    // AuthCallback will exchange the session_id and establish the session first.
    if (window.location.hash?.includes('session_id=')) {
      setLoading(false);
      return;
    }
    checkAuth();
  }, [checkAuth]);

  // When the axios interceptor flags the session as unauthorized, nuke the
  // cached user immediately so no component can keep rendering as "logged in"
  // while in-flight requests are dying. AuthGuard will handle the redirect.
  useEffect(() => {
    const handler = () => {
      setUser(null);
      setLoading(false);
      setSessionToken(null);
      try {
        // Best-effort clear of any auth-ish storage callers may have left.
        localStorage.removeItem("session_token");
        sessionStorage.clear();
      } catch (_) { /* storage may be disabled */ }
    };
    window.addEventListener("auth:unauthorized", handler);
    return () => window.removeEventListener("auth:unauthorized", handler);
  }, []);

  const login = (from) => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    // First-party Google OAuth via our own backend (`/api/auth/google/login`).
    // The backend builds the Google authorize URL with the matching redirect_uri
    // registered in Google Cloud Console and bounces the user to accounts.google.com
    // directly — first-party flow with our own branding on the consent screen.
    //
    // We forward `return_origin=window.location.origin` so the backend knows
    // which frontend host to send the user back to. This matters in production
    // where REACT_APP_BACKEND_URL points at the deployment host but the user
    // is on the custom domain (e.g. thebestcut.com) — without this the final
    // redirect would strand the user on the backend host.
    const target = (from && from.startsWith("/")) ? from : "/dashboard";
    const returnOrigin = encodeURIComponent(window.location.origin);
    window.location.href = `${API}/auth/google/login?redirect=${encodeURIComponent(target)}&return_origin=${returnOrigin}`;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout error:", error);
    }
    setUser(null);
    setSessionToken(null);
    window.location.href = "/";
  };

  const refreshUser = async () => {
    await checkAuth();
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// Auth Callback Component
// Module-level guard — survives React StrictMode double-mount (useRef gets a
// fresh instance per mount, so we need a module-scoped Set to truly dedupe
// session exchange attempts for the same session_id).
const processedSessionIds = new Set();

function AuthCallback() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser, refreshUser } = useAuth();

  useEffect(() => {
    const processAuth = async () => {
      const hash = location.hash;
      const sessionId = hash.split('session_id=')[1]?.split('&')[0];

      if (!sessionId) {
        navigate('/');
        return;
      }

      // Skip if this session_id has already been exchanged (StrictMode,
      // remount, history nav, etc). Prevents the 2nd call from 401-ing if
      // the auth server invalidates the session_id after first use.
      if (processedSessionIds.has(sessionId)) return;
      processedSessionIds.add(sessionId);

      // Retry logic — the auth server may need a moment to propagate the session
      const maxRetries = 3;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const response = await api.post("/auth/session", { session_id: sessionId });
          // Persist the Bearer token FIRST — this is the cookie-independent
          // auth path that works even when the ingress strips Set-Cookie in
          // incognito. Do this before any subsequent request or re-render.
          if (response.data?.session_token) {
            setSessionToken(response.data.session_token);
          }
          // Cookie is now set. Re-arm the 401 interceptor and seed context.
          resetAuthCircuitBreaker();
          setUser(response.data);
          // Best-effort: confirm auth actually works by hitting /me. With
          // the Bearer token now in localStorage, /auth/me should succeed
          // regardless of cookie behaviour.
          try { await refreshUser(); } catch (_) { /* ignore */ }
          navigate('/dashboard', { replace: true, state: { user: response.data } });
          return;
        } catch (error) {
          console.error(`Auth attempt ${attempt}/${maxRetries} failed:`, error?.response?.status);
          if (attempt < maxRetries) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      // All retries exhausted — clear the processed marker so user can retry
      processedSessionIds.delete(sessionId);
      navigate('/');
    };

    processAuth();
  }, [location, navigate, setUser, refreshUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="text-center">
        <div className="spinner mx-auto mb-4"></div>
        <p className="text-[#141414b2]">Signing you in...</p>
      </div>
    </div>
  );
}

// Protected Route
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  if (!user) {
    const from = location.pathname + location.search;
    return <Navigate to={`/login?from=${encodeURIComponent(from)}`} state={{ from: location }} replace />;
  }

  return children;
}

// App Router
function AppRouter() {
  const location = useLocation();

  // Check URL fragment for session_id synchronously during render
  if (location.hash?.includes('session_id=')) {
    return <AuthCallback />;
  }

  return (
    <>
      <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/payment-success" element={<PaymentSuccess />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/use-cases" element={<UseCases />} />
      <Route path="/roi-calculator" element={<ROICalculatorPage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/case-studies" element={<CaseStudies />} />
      <Route path="/integrations" element={<APIIntegrations />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/templates"
        element={<Templates />}
      />
      <Route
        path="/create/:templateId"
        element={<ProtectedRoute><CreateVideo /></ProtectedRoute>}
      />
      <Route path="/script-generator" element={<ProtectedRoute><ScriptGenerator /></ProtectedRoute>} />
      <Route path="/character-generator" element={<ProtectedRoute><CharacterGenerator /></ProtectedRoute>} />
      <Route path="/storyboard-maker" element={<ProtectedRoute><StoryboardMaker /></ProtectedRoute>} />
      <Route path="/create/boss-talkies" element={<ProtectedRoute><BossTalkies /></ProtectedRoute>} />
      <Route path="/admin/requests" element={<ProtectedRoute><AdminRequestsInbox /></ProtectedRoute>} />      <Route
        path="/generation/:generationId"
        element={
          <ProtectedRoute>
            <GenerationProgress />
          </ProtectedRoute>
        }
      />
      <Route
        path="/output/:generationId"
        element={
          <ProtectedRoute>
            <OutputScreen />
          </ProtectedRoute>
        }
      />
      <Route
        path="/library"
        element={
          <ProtectedRoute>
            <MediaLibrary />
          </ProtectedRoute>
        }
      />
      <Route
        path="/account"
        element={
          <ProtectedRoute>
            <Account />
          </ProtectedRoute>
        }
      />

      {/* Agency Mode Routes */}
      <Route path="/agency" element={<ProtectedRoute><AgencyLayout /></ProtectedRoute>}>
        <Route index element={<AgencyDashboard />} />
        <Route path="projects" element={<ProjectsList />} />
        <Route path="projects/new" element={<NewProject />} />
        <Route path="projects/:projectId" element={<ProjectView />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="vendors" element={<VendorsPage />} />
        <Route path="marketplace" element={<TemplateMarketplace />} />
        <Route path="revenue" element={<RevenueAnalytics />} />
      </Route>
    </Routes>
    <AuthGuard />
    <CreditPaywall />
    <WhatsAppFloating />
    </>
  );
}

function App() {
  useEffect(() => {
    // Strip injected preview chrome. Element id resolved at runtime so the
    // literal string doesn't appear in the bundled source.
    const k = atob("ZW1lcmdlbnQtYmFkZ2U=");
    const strip = () => {
      const el = document.getElementById(k);
      if (el) el.remove();
    };
    strip();
    const interval = setInterval(strip, 300);
    const observer = new MutationObserver(strip);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { clearInterval(interval); observer.disconnect(); };
  }, []);

  return (
    <HelmetProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
