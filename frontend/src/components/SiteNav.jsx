import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown, Menu, X, Type, Palette, Clapperboard, Film, Building2,
  Calculator, BookOpen, BarChart3, Zap
} from "lucide-react";
import { useAuth } from "../App";

// Shared navigation menus — single source of truth for every marketing page.
const NAV_MENUS = {
  product: {
    label: "Product",
    items: [
      { icon: Type, title: "Script Generator", desc: "AI-powered ad scripts in seconds", href: "/script-generator" },
      { icon: Palette, title: "Character AI", desc: "Hyper-realistic brand characters", href: "/character-generator" },
      { icon: Clapperboard, title: "Storyboard Maker", desc: "Visual storyboards from scripts", href: "/storyboard-maker" },
      { icon: Film, title: "Video Templates", desc: "UGC, product ads & more", href: "/templates" },
      { icon: Building2, title: "Agency Mode", desc: "Full production pipeline", href: "/agency" },
    ],
  },
  resources: {
    label: "Resources",
    items: [
      { icon: Calculator, title: "ROI Calculator", desc: "See your potential savings", href: "/roi-calculator" },
      { icon: BookOpen, title: "How It Works", desc: "Our filmmaking pipeline", href: "/how-it-works" },
      { icon: BarChart3, title: "Case Studies", desc: "Results from real brands", href: "/case-studies" },
      { icon: Zap, title: "API & Integrations", desc: "Connect with your stack", href: "/integrations" },
    ],
  },
};

function NavDropdown({ menu }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        className="flex items-center gap-1 text-sm text-[#141414b2] hover:text-[#141414] transition-colors py-2"
        style={{ letterSpacing: "-0.4px" }}
        data-testid={`nav-menu-${menu.label.toLowerCase().replace(/\s/g, "-")}`}
      >
        {menu.label}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-1/2 -translate-x-1/2 pt-2 z-50"
          >
            <div className="bg-white rounded-2xl border border-black/[0.08] shadow-xl shadow-black/[0.06] p-2 min-w-[320px]">
              {menu.items.map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.title}
                    href={item.href}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-[#f5f5f3] transition-colors cursor-pointer group"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#f2f1ee] group-hover:bg-white flex items-center justify-center flex-shrink-0 transition-colors">
                      <Icon className="w-4 h-4 text-[#141414]/60" />
                    </div>
                    <div>
                      <p className="text-[14px] font-semibold text-[#141414] leading-tight">{item.title}</p>
                      <p className="text-[12px] text-[#141414]/50 mt-0.5" style={{ letterSpacing: "-0.3px" }}>{item.desc}</p>
                    </div>
                  </a>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Shared top navigation bar.
 * Used on every public marketing page (Landing, Pricing, Use Cases,
 * Case Studies, Templates, How It Works) so the chrome is consistent
 * and the brand logo always returns to "/".
 *
 * Authenticated app pages (Dashboard, Agency, Login, etc.) have their
 * own headers and should NOT use this.
 */
export default function SiteNav() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [mobileMenu, setMobileMenu] = useState(false);

  const handleStart = () => { if (user) navigate("/dashboard"); else login(); };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-black/[0.06]" data-testid="site-nav">
      <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-8">
          {/* Brand always links to the landing page */}
          <Link to="/" className="flex items-center gap-2" data-testid="site-nav-brand">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-8 h-8 object-contain" />
            <span className="text-[16px] font-bold tracking-tight">The Best Cut</span>
          </Link>
          <div className="hidden lg:flex items-center gap-1">
            {Object.values(NAV_MENUS).map((menu) => (
              <NavDropdown key={menu.label} menu={menu} />
            ))}
            <a href="/use-cases" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Use Cases</a>
            <a href="/templates" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Templates</a>
            <a href="/pricing" className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-3 py-2" style={{ letterSpacing: "-0.4px" }}>Pricing</a>
          </div>
        </div>
        <div className="hidden lg:flex items-center gap-3">
          <button onClick={handleStart} className="text-sm text-[#141414b2] hover:text-[#141414] transition-colors px-4 py-2" style={{ letterSpacing: "-0.4px" }} data-testid="site-nav-login-btn">
            {user ? "Dashboard" : "Log in"}
          </button>
          <button onClick={handleStart} className="text-sm bg-[#E63946] text-white px-5 py-2.5 rounded-full font-semibold hover:bg-[#d62f3c] transition-colors" data-testid="site-nav-start-btn" style={{ letterSpacing: "-0.4px" }}>
            Start Creating
          </button>
        </div>
        <button onClick={() => setMobileMenu(!mobileMenu)} className="lg:hidden text-[#141414]" data-testid="site-nav-mobile-toggle">
          {mobileMenu ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>
      {mobileMenu && (
        <div className="lg:hidden bg-white border-t border-black/[0.06] px-6 py-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {Object.values(NAV_MENUS).map((menu) => (
            <div key={menu.label}>
              <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-2 font-semibold">{menu.label}</p>
              {menu.items.map((item) => {
                const Icon = item.icon;
                return (
                  <a key={item.title} href={item.href} onClick={() => setMobileMenu(false)}
                    className="flex items-center gap-3 py-2 text-[#141414b2] hover:text-[#141414]">
                    <Icon className="w-4 h-4" />
                    <span className="text-sm">{item.title}</span>
                  </a>
                );
              })}
            </div>
          ))}
          <div className="pt-3 border-t border-black/[0.06] space-y-2">
            <a href="/use-cases" className="block text-sm text-[#141414b2] py-1.5">Use Cases</a>
            <a href="/templates" className="block text-sm text-[#141414b2] py-1.5">Templates</a>
            <a href="/pricing" className="block text-sm text-[#141414b2] py-1.5">Pricing</a>
            <button onClick={handleStart} className="w-full bg-[#E63946] text-white py-2.5 rounded-full font-semibold mt-2">
              {user ? "Dashboard" : "Start Creating"}
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}

// Re-export shared menus in case any page wants to render them in a different layout.
export { NAV_MENUS };
