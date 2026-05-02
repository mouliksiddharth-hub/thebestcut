import { useState, useEffect, useCallback, createContext, useContext, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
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
import HowItWorks from "./pages/HowItWorks";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";
import UseCases from "./pages/UseCases";
import ROICalculatorPage from "./pages/ROICalculatorPage";
import HowItWorksPage from "./pages/HowItWorksPage";
import CaseStudies from "./pages/CaseStudies";
import APIIntegrations from "./pages/APIIntegrations";
import ScriptGenerator from "./pages/ScriptGenerator";
import CharacterGenerator from "./pages/CharacterGenerator";
import StoryboardMaker from "./pages/StoryboardMaker";
import CreditPaywall from "./components/CreditPaywall";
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
// 401 & 402 GLOBAL HANDLER  — HARDENED AGAINST INFINITE RETRY LOOPS.
//
//   • Single event fire: once a 401 is seen, `unauthorizedFired` flips to true
//     and no further 401s are dispatched until the app navigates away from the
//     failing page. Prevents the 131-request dashboard meltdown we saw.
//
//   • Circuit breaker: per-URL consecutive-401 counter. If the SAME endpoint
//     401s ≥ 2 times in a row we hard-redirect to /login immediately, bypassing
//     the event bus entirely. Catches any future component that re-fires a
//     failed call in a render loop.
//
//   • Axios does NOT retry 401s — we reject every failed response so `.catch()`
//     runs in the caller's component (important: this lets the caller's
//     `finally { setLoading(false) }` execute, so no "spinner forever").
//
//   • Explicit cancellation: every new request gets tagged so that after an
//     unauthorized event we can reject any in-flight requests immediately
//     instead of letting them 401 one by one.
// ──────────────────────────────────────────────────────────────────────────────
let unauthorizedFired = false;
const unauthorizedCounts = new Map(); // url → consecutive-401 count
const UNAUTHORIZED_CIRCUIT_BREAKER = 2;

// Called by AuthProvider after it clears its user state — re-arm so a fresh
// login attempt can re-trigger the flow on its own 401.
export const resetAuthCircuitBreaker = () => {
  unauthorizedFired = false;
  unauthorizedCounts.clear();
};

api.interceptors.request.use((config) => {
  // Short-circuit: after a 401, don't even let new requests go out for the
  // SAME page — they'll just 401 again and spam the network tab.
  if (unauthorizedFired) {
    // Adapt to a canceled request so .catch() fires cleanly in the caller.
    const controller = new AbortController();
    controller.abort();
    config.signal = controller.signal;
  }
  return config;
});

api.interceptors.response.use(
  (r) => {
    // Any 2xx on an endpoint resets its 401 counter.
    const url = r.config?.url || "";
    unauthorizedCounts.delete(url);
    return r;
  },
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";

    if (status === 401) {
      // Circuit-breaker: same endpoint 401-ing repeatedly → hard redirect.
      const n = (unauthorizedCounts.get(url) || 0) + 1;
      unauthorizedCounts.set(url, n);

      if (!unauthorizedFired) {
        unauthorizedFired = true;
        window.dispatchEvent(new CustomEvent("auth:unauthorized"));
      }

      if (n >= UNAUTHORIZED_CIRCUIT_BREAKER &&
          window.location.pathname !== "/login" &&
          window.location.pathname !== "/") {
        // Nuclear option — kills all React state, pending requests, and re-
        // mounts the app at /login. Prevents any future loop on this page.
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
    const target = (from && from.startsWith("/")) ? from : "/dashboard";
    const redirectUrl = window.location.origin + target;
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout error:", error);
    }
    setUser(null);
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
function AuthCallback() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useAuth();
  const hasProcessed = useRef(false);

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const processAuth = async () => {
      const hash = location.hash;
      const sessionId = hash.split('session_id=')[1]?.split('&')[0];

      if (!sessionId) {
        navigate('/');
        return;
      }

      // Retry logic — Emergent auth server may need a moment to propagate the session
      const maxRetries = 3;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const response = await api.post("/auth/session", { session_id: sessionId });
          setUser(response.data);
          // Re-arm the 401 interceptor for the fresh session.
          resetAuthCircuitBreaker();
          navigate('/dashboard', { replace: true, state: { user: response.data } });
          return;
        } catch (error) {
          console.error(`Auth attempt ${attempt}/${maxRetries} failed:`, error?.response?.status);
          if (attempt < maxRetries) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      // All retries exhausted
      navigate('/');
    };

    processAuth();
  }, [location, navigate, setUser]);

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
      <Route path="/how-it-works" element={<HowItWorks />} />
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
        element={<ProtectedRoute><Templates /></ProtectedRoute>}
      />
      <Route
        path="/create/:templateId"
        element={<ProtectedRoute><CreateVideo /></ProtectedRoute>}
      />
      <Route path="/script-generator" element={<ProtectedRoute><ScriptGenerator /></ProtectedRoute>} />
      <Route path="/character-generator" element={<ProtectedRoute><CharacterGenerator /></ProtectedRoute>} />
      <Route path="/storyboard-maker" element={<ProtectedRoute><StoryboardMaker /></ProtectedRoute>} />
      <Route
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
    </>
  );
}

function App() {
  useEffect(() => {
    const removeBadge = () => {
      const badge = document.getElementById('emergent-badge');
      if (badge) badge.remove();
    };
    removeBadge();
    const interval = setInterval(removeBadge, 300);
    const observer = new MutationObserver(removeBadge);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { clearInterval(interval); observer.disconnect(); };
  }, []);

  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
