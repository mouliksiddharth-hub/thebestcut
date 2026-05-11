import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * Listens for `auth:unauthorized` events fired by the axios 401 interceptor
 * and hard-redirects to /login, preserving the page the user came from.
 *
 * Hardening:
 *  • Uses `window.location.replace` (NOT react-router navigate) — this kills
 *    all React state, in-flight promises, and pending renders in one go,
 *    eliminating any chance of a re-render loop after 401.
 *  • A ref guards against double-redirect if the event fires more than once
 *    (AuthProvider also listens and clears user state before we redirect).
 *  • No-ops on /login and / so legitimate landing-page 401 probes don't
 *    bounce the user.
 *
 * Mount once globally inside the router.
 */
export default function AuthGuard() {
  const location = useLocation();
  const redirectingRef = useRef(false);

  useEffect(() => {
    const handler = () => {
      if (redirectingRef.current) return;
      // Never redirect from the login/landing pages (no-op guard).
      if (location.pathname === "/login" || location.pathname === "/") return;
      // NEVER interrupt an in-progress OAuth callback. The URL still has the
      // `#session_id=XXX` hash until AuthCallback finishes and navigates.
      if (typeof window !== "undefined" && window.location.hash?.includes("session_id=")) return;
      redirectingRef.current = true;
      const from = location.pathname + location.search;
      window.location.replace(`/login?from=${encodeURIComponent(from)}`);
    };
    window.addEventListener("auth:unauthorized", handler);
    return () => window.removeEventListener("auth:unauthorized", handler);
  }, [location]);

  return null;
}
