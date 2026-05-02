import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";

/**
 * Listens for `auth:unauthorized` events fired by the axios 401 interceptor
 * and navigates the user to /login, preserving the page they came from so
 * they can be returned after a successful sign-in.
 *
 * Mount once globally inside the router.
 */
export default function AuthGuard() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handler = () => {
      // Don't loop: if we're already on /login or /, do nothing.
      if (location.pathname === "/login" || location.pathname === "/") return;
      const from = location.pathname + location.search;
      navigate(`/login?from=${encodeURIComponent(from)}`, { replace: true });
    };
    window.addEventListener("auth:unauthorized", handler);
    return () => window.removeEventListener("auth:unauthorized", handler);
  }, [navigate, location]);

  return null;
}
