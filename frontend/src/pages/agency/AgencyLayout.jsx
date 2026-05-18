import { useState, useEffect, createContext, useContext } from "react";
import { useNavigate, useLocation, Link, Outlet } from "react-router-dom";
import { useAuth, api } from "../../App";
import {
  LayoutDashboard, FolderKanban, Users, UserCheck, Settings,
  Plus, ChevronRight, Menu, X, LogOut, ShoppingBag, BarChart3, TrendingUp, Pencil, Check
} from "lucide-react";

const AgencyContext = createContext(null);
export const useAgency = () => useContext(AgencyContext);

export default function AgencyLayout() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [agency, setAgency] = useState(null);
  const [agencyRole, setAgencyRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showSetup, setShowSetup] = useState(false);
  const [agencyName, setAgencyName] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Inline agency-rename state. Only the owner or an agency-admin member can
  // edit; demo users are blocked by the backend's `require_paid_user` anyway.
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [savingName, setSavingName] = useState(false);

  const canRenameAgency = !!agency && (agencyRole === "admin");

  const saveAgencyName = async () => {
    const next = draftName.trim();
    if (!next || next === agency?.name) { setEditingName(false); return; }
    setSavingName(true);
    try {
      const res = await api.put("/agency/rename", { name: next });
      setAgency(res.data);
      setEditingName(false);
    } catch (err) {
      console.error(err);
      if (err?.response?.status === 403) alert("Only the agency owner can rename this workspace.");
      // 402 is handled globally by CreditPaywall.
    } finally {
      setSavingName(false);
    }
  };

  const API = process.env.REACT_APP_BACKEND_URL;

  // Demo mode: any authenticated user with 0 credits who isn't an admin.
  // Reads still work; the global axios 402 interceptor pops <CreditPaywall />
  // on first write attempt.
  const isDemoMode = !!user && !user.is_admin && (user.credits_remaining ?? 0) <= 0;

  useEffect(() => {
    if (!user) return;
    fetchAgency();
  }, [user]);

  const fetchAgency = async () => {
    try {
      // Use axios `api` instance so the Bearer token is attached (raw fetch
      // bypasses our interceptor and silently fails when the ingress strips
      // Set-Cookie — same bug that caused the incognito OAuth loop).
      const res = await api.get("/agency/me");
      const data = res.data;
      if (data.agency) {
        setAgency(data.agency);
        setAgencyRole(data.role);
      } else {
        setShowSetup(true);
      }
    } catch (err) {
      console.error("Failed to fetch agency:", err);
    } finally {
      setLoading(false);
    }
  };

  const createAgency = async () => {
    if (!agencyName.trim()) return;
    try {
      const res = await api.post("/agency/create", { name: agencyName });
      setAgency(res.data);
      setAgencyRole("admin");
      setShowSetup(false);
    } catch (err) {
      console.error("Failed to create agency:", err);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="card p-10 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-[#E63946]/20 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <FolderKanban className="w-8 h-8 text-[#E63946]" />
          </div>
          <h1 className="text-2xl font-bold mb-2">Agency Mode</h1>
          <p className="text-[#141414b2] mb-8">
            Manage projects, clients, vendors, and approvals in one structured pipeline.
          </p>
          <button onClick={login} className="btn-primary w-full py-4 text-lg" data-testid="agency-login-btn">
            Sign in with Google
          </button>
          <a href="/" className="block mt-4 text-[#141414b2] hover:text-[#141414] text-sm transition-colors">
            Back to Product Mode
          </a>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="spinner w-8 h-8"></div>
      </div>
    );
  }

  if (showSetup) {
    if (isDemoMode) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="card p-10 max-w-lg w-full text-center">
            <div className="w-16 h-16 bg-[#E63946]/15 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <FolderKanban className="w-8 h-8 text-[#E63946]" />
            </div>
            <p className="text-xs font-bold text-[#E63946] tracking-wider mb-2" data-testid="demo-mode-tag">DEMO MODE</p>
            <h1 className="text-2xl font-bold mb-3">Agency Mode is paywalled</h1>
            <p className="text-[#141414b2] mb-6 leading-relaxed">
              You can browse every stage of the workflow as a preview, but creating an agency,
              starting projects, running AI, or uploading files all require credits.
            </p>
            <div className="flex flex-col gap-2">
              <Link to="/dashboard" className="btn-primary py-3 text-base" data-testid="demo-buy-credits-btn">
                Top up credits to unlock
              </Link>
              <Link to="/templates" className="text-sm text-[#141414b2] hover:text-[#141414] py-2" data-testid="demo-explore-templates-btn">
                Explore Product Mode templates instead →
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="card p-10 max-w-md w-full">
          <h1 className="text-2xl font-bold mb-2">Create Your Agency</h1>
          <p className="text-[#141414b2] mb-6">Set up your agency workspace to start managing projects.</p>
          <input
            type="text"
            value={agencyName}
            onChange={e => setAgencyName(e.target.value)}
            placeholder="Agency name"
            className="input-field w-full mb-4"
            data-testid="agency-name-input"
            onKeyDown={e => e.key === "Enter" && createAgency()}
          />
          <button onClick={createAgency} className="btn-primary w-full py-3" data-testid="create-agency-btn">
            Create Agency
          </button>
        </div>
      </div>
    );
  }

  const navItems = [
    { path: "/agency", icon: LayoutDashboard, label: "Dashboard", exact: true },
    { path: "/agency/projects", icon: FolderKanban, label: "Projects" },
    { path: "/agency/clients", icon: Users, label: "Clients" },
    { path: "/agency/vendors", icon: UserCheck, label: "Vendors" },
    { path: "/agency/marketplace", icon: ShoppingBag, label: "Marketplace" },
    { path: "/agency/revenue", icon: BarChart3, label: "Revenue" },
  ];

  const isActive = (item) => {
    if (item.exact) return location.pathname === item.path;
    return location.pathname.startsWith(item.path);
  };

  return (
    <AgencyContext.Provider value={{ agency, agencyRole, user, fetchAgency, isDemoMode }}>
      <div className="min-h-screen bg-white flex">
        {/* Sidebar */}
        <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#f2f1ee] border-r border-black/[0.06] transform transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 lg:static lg:flex-shrink-0`}>
          <div className="flex flex-col h-full">
            <div className="p-6">
              <Link to="/dashboard" className="flex items-center gap-1" data-testid="agency-sidebar-brand">
                <img src="/logo-black.svg" alt="The Best Cut" className="w-10 h-10 object-contain" />
                <span className="text-xl font-bold tracking-tight">The Best Cut</span>
              </Link>
            </div>

            {/* Agency name + inline rename — secondary line so brand stays consistent across modes */}
            <div className="px-6 pb-4 -mt-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#141414]/40 mb-1">Agency Mode</p>
              <div className="flex items-center gap-1.5">
                {editingName ? (
                  <input
                    autoFocus
                    value={draftName}
                    onChange={e => setDraftName(e.target.value)}
                    onClick={e => e.preventDefault()}
                    onKeyDown={e => {
                      if (e.key === "Enter") { e.preventDefault(); saveAgencyName(); }
                      if (e.key === "Escape") { e.preventDefault(); setEditingName(false); }
                    }}
                    onBlur={saveAgencyName}
                    disabled={savingName}
                    className="w-full text-sm font-bold bg-white border border-[#E63946]/50 rounded px-1.5 py-0.5 outline-none focus:border-[#E63946]"
                    data-testid="agency-rename-input"
                  />
                ) : (
                  <>
                    <p className="text-sm font-semibold truncate flex-1" data-testid="agency-name-display">
                      {agency?.name || "Agency"}
                    </p>
                    {canRenameAgency && (
                      <button
                        onClick={() => { setDraftName(agency?.name || ""); setEditingName(true); }}
                        className="p-1 rounded-md hover:bg-black/[0.06] text-[#141414b2] hover:text-[#141414] flex-shrink-0"
                        title="Rename agency"
                        data-testid="agency-rename-btn"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                  </>
                )}
                {editingName && (
                  <button
                    onClick={saveAgencyName}
                    disabled={savingName}
                    className="p-1 rounded-md hover:bg-black/[0.06] text-[#10B981] flex-shrink-0"
                    title="Save"
                    data-testid="agency-rename-save-btn"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <nav className="flex-1 px-4 space-y-2">
              {navItems.map(item => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                    isActive(item)
                      ? "bg-[#E63946]/10 text-[#E63946]"
                      : "text-[#141414b2] hover:bg-black/[0.04]"
                  }`}
                  data-testid={`nav-${item.label.toLowerCase()}`}
                >
                  <item.icon className="w-5 h-5" />
                  {item.label}
                </Link>
              ))}
              <Link
                to="/dashboard"
                className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-[#141414] hover:text-white transition-colors mt-4 border border-black/[0.06]"
                data-testid="nav-user-dashboard"
              >
                <TrendingUp className="w-5 h-5" />
                User Dashboard
              </Link>
            </nav>

            <div className="p-4 border-t border-black/[0.06]">
              <div className="flex items-center gap-3 px-4 py-3">
                {user.picture ? (
                  <img src={user.picture} alt="" className="w-10 h-10 rounded-full" />
                ) : (
                  <div className="w-10 h-10 bg-[#E63946]/20 rounded-full flex items-center justify-center text-[#E63946] text-sm font-bold">
                    {user.name?.[0] || "U"}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{user.name}</p>
                  <p className="text-sm text-[#141414b2] truncate">{agencyRole}</p>
                </div>
              </div>
              <button
                onClick={logout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors mt-2"
                data-testid="agency-logout-btn"
              >
                <LogOut className="w-5 h-5" />
                Sign Out
              </button>
            </div>
          </div>
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 bg-black/20 z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        {/* Main content */}
        <div className="flex-1 flex flex-col min-h-screen">
          <header className="sticky top-0 z-20 bg-white/80 backdrop-blur-xl border-b border-black/[0.06] px-6 py-4">
            <div className="flex items-center justify-between">
              <button className="lg:hidden" onClick={() => setSidebarOpen(true)}>
                <Menu className="w-6 h-6" />
              </button>
              <div className="flex-1" />
              <Link to="/agency/projects/new" className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="new-project-btn">
                <Plus className="w-4 h-4" /> New Project
              </Link>
            </div>
          </header>

          {isDemoMode && (
            <div className="bg-[#E63946]/10 border-b border-[#E63946]/20 px-6 py-3 flex items-center justify-between gap-4 text-sm" data-testid="demo-mode-banner">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-[10px] font-bold tracking-widest bg-[#E63946] text-white px-2 py-0.5 rounded">DEMO</span>
                <p className="text-[#141414] truncate">
                  Browsing only — every action (create, upload, AI, generate) needs credits.
                </p>
              </div>
              <Link to="/dashboard" className="text-[#E63946] font-semibold hover:underline whitespace-nowrap" data-testid="demo-banner-buy-btn">
                Top up to unlock →
              </Link>
            </div>
          )}

          <main className="flex-1 p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </AgencyContext.Provider>
  );
}
