import { Link } from "react-router-dom";
import { Linkedin, Instagram, Facebook } from "lucide-react";

const SOCIALS = [
  { id: "linkedin", label: "LinkedIn", Icon: Linkedin, href: "https://www.linkedin.com/company/thebestcut/" },
  { id: "instagram", label: "Instagram", Icon: Instagram, href: "https://www.instagram.com/thebestcut_com/" },
  { id: "facebook", label: "Facebook", Icon: Facebook, href: "https://www.facebook.com/profile.php?id=61590402038878" },
];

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
          <img src="/logo-black.png" alt="The Best Cut" className="w-7 h-7 object-contain" />
          <span className="text-sm font-bold tracking-tight group-hover:opacity-70 transition-opacity">The Best Cut</span>
        </Link>
        <p className="text-xs text-[#141414]/40">&copy; {new Date().getFullYear()} The Best Cut. All rights reserved.</p>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2" data-testid="site-footer-socials">
            {SOCIALS.map(({ id, label, Icon, href }) => (
              <a
                key={id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                aria-label={label}
                title={label}
                className="w-8 h-8 flex items-center justify-center rounded-full text-[#141414]/50 hover:text-[#141414] hover:bg-black/[0.04] transition-colors"
                data-testid={`site-footer-social-${id}`}
              >
                <Icon className="w-4 h-4" />
              </a>
            ))}
          </div>
          <span className="hidden md:inline-block w-px h-4 bg-black/[0.08]" aria-hidden="true" />
          <Link to="/terms" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Terms</Link>
          <Link to="/privacy" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Privacy</Link>
          <Link to="/contact" className="text-xs text-[#141414]/40 hover:text-[#141414] transition-colors">Contact</Link>
        </div>
      </div>
    </footer>
  );
}
