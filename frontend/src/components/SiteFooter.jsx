import { Link } from "react-router-dom";

/**
 * Shared site footer.
 * Used on every public page so the chrome is consistent.
 * Brand block links back to "/" — both the logo and the wordmark are clickable.
 */
export default function SiteFooter() {
  return (
    <footer className="border-t border-black/[0.06] py-12 px-6" data-testid="site-footer">
      <div className="max-w-[1400px] mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2 group" data-testid="site-footer-brand">
          <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
          <span className="text-sm font-bold tracking-tight group-hover:opacity-70 transition-opacity">The Best Cut</span>
        </Link>
        <p className="text-xs text-[#141414]/40">&copy; {new Date().getFullYear()} The Best Cut. All rights reserved.</p>
        <div className="flex items-center gap-6">
          <Link to="/terms" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Terms</Link>
          <Link to="/privacy" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Privacy</Link>
          <Link to="/contact" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Contact</Link>
        </div>
      </div>
    </footer>
  );
}
