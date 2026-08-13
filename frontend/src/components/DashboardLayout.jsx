import { Link, useLocation } from "react-router-dom";
import { TrendingUp, Video, Folder, CreditCard, Settings, Building2, LogOut } from "lucide-react";
import { useAuth } from "../App";

/**
 * Shared dashboard chrome — sidebar + mobile header.
 *
 * Used by Dashboard, MediaLibrary, Account, and any other authed app page
 * that wants the standard left nav. Pages render their own header/content
 * inside `<DashboardLayout>...</DashboardLayout>`.
 *
 * The brand block routes to `/dashboard` (not `/`) because the user is
 * already logged in — sending them to the marketing landing would feel
 * like a logout.
 */

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: TrendingUp, testId: "nav-dashboard" },
  { to: "/templates", label: "Templates", icon: Video, testId: "nav-templates" },
  { to: "/library", label: "Media Library", icon: Folder, testId: "nav-library" },
  { to: "/pricing", label: "Upgrade Plan", icon: CreditCard, testId: "nav-pricing" },
  { to: "/account", label: "Account", icon: Settings, testId: "nav-account" },
];

export default function DashboardLayout({ children, contentClassName = "" }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();

  const isActive = (to) => {
    if (to === "/dashboard") return pathname === "/dashboard" || pathname === "/";
    return pathname === to || pathname.startsWith(to + "/");
  };

  return (
    <div className="min-h-screen bg-white" data-testid="dashboard-layout">
      <aside className="fixed left-0 top-0 bottom-0 w-64 bg-[#f2f1ee] border-r border-black/[0.06] hidden lg:flex flex-col" data-testid="dashboard-sidebar">
        <div className="p-6">
          <Link to="/dashboard" className="flex items-center gap-1" data-testid="dashboard-sidebar-brand">
            <img src="/logo-black.png" alt="The Best Cut" className="w-10 h-10 object-contain" />
            <span className="text-xl font-bold tracking-tight">The Best Cut</span>
          </Link>
        </div>

        <nav className="px-4 space-y-2 flex-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                  active
                    ? "bg-[#E63946]/10 text-[#E63946]"
                    : "text-[#141414b2] hover:bg-black/[0.04]"
                }`}
                data-testid={item.testId}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </Link>
            );
          })}
          <Link
            to="/agency"
            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors mt-4 border border-black/[0.06] ${
              isActive("/agency")
                ? "bg-[#141414] text-white border-[#141414]"
                : "text-[#141414b2] hover:bg-[#141414] hover:text-white"
            }`}
            data-testid="nav-agency-mode"
          >
            <Building2 className="w-5 h-5" />
            Agency Mode
          </Link>
        </nav>

        <div className="p-4 border-t border-black/[0.06]">
          <div className="flex items-center gap-3 px-4 py-3">
            <img
              src={user?.picture || "https://via.placeholder.com/40"}
              alt={user?.name}
              className="w-10 h-10 rounded-full"
            />
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{user?.name}</p>
              <p className="text-sm text-[#141414b2] truncate">{user?.email}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors mt-2"
            data-testid="logout-btn"
          >
            <LogOut className="w-5 h-5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className={`lg:ml-64 min-h-screen ${contentClassName}`}>
        <header className="lg:hidden fixed top-0 left-0 right-0 z-40 glass px-4 py-4">
          <div className="flex items-center justify-between">
            <Link to="/dashboard" className="flex items-center gap-1" data-testid="dashboard-mobile-brand">
              <img src="/logo-black.png" alt="The Best Cut" className="w-8 h-8 object-contain" />
              <span className="font-bold">The Best Cut</span>
            </Link>
            <Link to="/account" aria-label="Account">
              <img src={user?.picture || "https://via.placeholder.com/40"} alt={user?.name} className="w-8 h-8 rounded-full" />
            </Link>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
