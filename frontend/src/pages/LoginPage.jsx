import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../App";

/**
 * Dedicated /login page. Publicly accessible. Kicks off Google OAuth via
 * AuthProvider's login() function, forwarding any `?from=<path>` query param
 * so the user lands back on the page they originally tried to reach.
 */
export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const params = new URLSearchParams(location.search);
  const from = params.get("from") || "/dashboard";

  // Already signed in? Skip the login step entirely.
  useEffect(() => {
    if (!loading && user) {
      navigate(from, { replace: true });
    }
  }, [user, loading, from, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-white px-6" data-testid="login-page">
      <div className="max-w-sm w-full text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#E63946]/10 flex items-center justify-center mx-auto mb-5">
          <span className="text-[#E63946] font-black text-2xl">B</span>
        </div>
        <h1 className="text-2xl font-bold mb-2" style={{ letterSpacing: "-0.6px" }}>Sign in to TheBestCut</h1>
        <p className="text-sm text-[#141414b2] mb-8">
          {from !== "/dashboard"
            ? "Sign in to continue where you left off."
            : "Access your dashboard, library, and agency mode."}
        </p>

        <button
          onClick={() => login(from)}
          className="w-full px-5 py-3.5 rounded-xl bg-[#141414] text-white font-semibold text-sm hover:bg-[#2d2d2d] transition-colors flex items-center justify-center gap-2"
          data-testid="login-google-btn"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#fff"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A10.98 10.98 0 0 0 12 23z" fill="#fff"/>
            <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.07H2.18A10.998 10.998 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.83z" fill="#fff"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.83C6.71 7.31 9.14 5.38 12 5.38z" fill="#fff"/>
          </svg>
          Continue with Google
        </button>

        <p className="text-[11px] text-[#141414]/40 mt-6">
          By continuing you agree to our{" "}
          <a href="/terms" className="underline">Terms</a> and{" "}
          <a href="/privacy" className="underline">Privacy Policy</a>.
        </p>
      </div>
    </div>
  );
}
