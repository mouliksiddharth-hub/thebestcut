import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { 
  Play, Plus, Video, Clock, Zap, Settings, LogOut, 
  ChevronRight, Folder, CreditCard, TrendingUp, Trash2, Building2
} from "lucide-react";
import { useAuth, api } from "../App";

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  // Route-guard defense: if the auth context ever loses the user mid-session
  // (e.g. 401 interceptor cleared it) don't try to fetch — just render an
  // empty state so the ProtectedRoute on the next tick can redirect.
  useEffect(() => {
    // Double-guard: never fire /dashboard/stats unless we have a user in
    // context. ProtectedRoute already blocks the unauth case on first paint,
    // but this protects against AuthProvider clearing `user` due to a 401.
    if (!user) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const response = await api.get("/dashboard/stats", { signal: controller.signal });
        if (!cancelled) setStats(response.data);
      } catch (error) {
        // Silent on 401 — the global interceptor has already dispatched
        // `auth:unauthorized` and AuthGuard will redirect to /login.
        // Silent on abort — component unmounted.
        if (error?.response?.status !== 401 && error?.name !== "CanceledError" && error?.name !== "AbortError") {
          console.error("Error fetching stats:", error);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; controller.abort(); };
  }, [user?.user_id]);  // re-fetch only when the authenticated user changes identity

  const getStatusColor = (status) => {
    switch (status) {
      case "completed": return "badge-success";
      case "processing": return "badge-warning";
      case "queued": return "badge-primary";
      case "failed": return "badge-danger";
      default: return "badge-primary";
    }
  };

  const handleDeleteVideo = async (generationId) => {
    setDeleting(generationId);
    try {
      await api.delete(`/generations/${generationId}`);
      setStats(prev => ({
        ...prev,
        recent_generations: prev.recent_generations.filter(g => g.generation_id !== generationId)
      }));
    } catch (error) {
      console.error("Error deleting video:", error);
      alert("Failed to delete video.");
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Sidebar */}
      <aside className="fixed left-0 top-0 bottom-0 w-64 bg-[#f2f1ee] border-r border-black/[0.06] hidden lg:block">
        <div className="p-6">
          <Link to="/" className="flex items-center gap-1">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-10 h-10 object-contain" />
            <span className="text-xl font-bold tracking-tight">The Best Cut</span>
          </Link>
        </div>

        <nav className="px-4 space-y-2">
          <Link 
            to="/dashboard" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[#E63946]/10 text-[#E63946]"
            data-testid="nav-dashboard"
          >
            <TrendingUp className="w-5 h-5" />
            Dashboard
          </Link>
          <Link 
            to="/templates" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors"
            data-testid="nav-templates"
          >
            <Video className="w-5 h-5" />
            Templates
          </Link>
          <Link 
            to="/library" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors"
            data-testid="nav-library"
          >
            <Folder className="w-5 h-5" />
            Media Library
          </Link>
          <Link 
            to="/pricing" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors"
            data-testid="nav-pricing"
          >
            <CreditCard className="w-5 h-5" />
            Upgrade Plan
          </Link>
          <Link 
            to="/account" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-black/[0.04] transition-colors"
            data-testid="nav-account"
          >
            <Settings className="w-5 h-5" />
            Account
          </Link>
          <Link 
            to="/agency" 
            className="flex items-center gap-3 px-4 py-3 rounded-lg text-[#141414b2] hover:bg-[#141414] hover:text-white transition-colors mt-4 border border-black/[0.06]"
            data-testid="nav-agency-mode"
          >
            <Building2 className="w-5 h-5" />
            Agency Mode
          </Link>
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-black/[0.06]">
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

      {/* Main Content */}
      <main className="lg:ml-64 min-h-screen">
        {/* Mobile Header */}
        <header className="lg:hidden fixed top-0 left-0 right-0 z-50 glass px-4 py-4">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-1">
              <img src="/logo-black.svg" alt="The Best Cut" className="w-8 h-8 object-contain" />
              <span className="font-bold">The Best Cut</span>
            </Link>
            <Link to="/account">
              <img 
                src={user?.picture || "https://via.placeholder.com/32"} 
                alt={user?.name}
                className="w-8 h-8 rounded-full"
              />
            </Link>
          </div>
        </header>

        <div className="p-6 lg:p-10 pt-20 lg:pt-10">
          {/* Welcome Section */}
          <div className="mb-10 flex items-end justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-3xl font-bold tracking-tight mb-2">
                Welcome back, {user?.name?.split(' ')[0]}!
              </h1>
              <p className="text-[#141414b2]">Create your next scroll-stopping video ad.</p>
            </div>
            {user?.is_admin && (
              <button
                onClick={() => navigate("/admin/requests")}
                className="px-3.5 py-2 rounded-full bg-white border border-black/[0.08] text-xs font-semibold hover:bg-[#f2f1ee] flex items-center gap-1.5 self-start"
                data-testid="dashboard-admin-inbox-link"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#E63946]" />
                Request Inbox
              </button>
            )}
          </div>

          {/* Quick Actions */}
          <div className="grid md:grid-cols-2 gap-6 mb-10">
            <button
              onClick={() => navigate("/templates")}
              className="card p-6 flex items-center gap-6 hover:border-[#E63946]/50 transition-colors text-left"
              data-testid="create-video-btn"
            >
              <div className="w-16 h-16 bg-[#E63946] rounded-2xl flex items-center justify-center shrink-0">
                <Plus className="w-8 h-8 text-white" />
              </div>
              <div>
                <h3 className="text-xl font-bold mb-1">Create New Video</h3>
                <p className="text-[#141414b2]">Select a template and start generating</p>
              </div>
              <ChevronRight className="w-6 h-6 text-[#141414b2] ml-auto" />
            </button>

            <button
              onClick={() => navigate("/library")}
              className="card p-6 flex items-center gap-6 hover:border-[#E63946]/50 transition-colors text-left"
              data-testid="view-library-btn"
            >
              <div className="w-16 h-16 bg-[#f2f1ee] border border-black/[0.06] rounded-2xl flex items-center justify-center shrink-0">
                <Folder className="w-8 h-8 text-[#E63946]" />
              </div>
              <div>
                <h3 className="text-xl font-bold mb-1">Media Library</h3>
                <p className="text-[#141414b2]">View and download your videos</p>
              </div>
              <ChevronRight className="w-6 h-6 text-[#141414b2] ml-auto" />
            </button>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
            <div className="card p-6">
              <div className="flex items-center gap-3 mb-2">
                <Zap className="w-5 h-5 text-[#E63946]" />
                <span className="text-[#141414b2] text-sm">Credits</span>
              </div>
              <p className="text-3xl font-bold">
                {stats?.credits_remaining}
              </p>
            </div>
            <div className="card p-6">
              <div className="flex items-center gap-3 mb-2">
                <Video className="w-5 h-5 text-[#E63946]" />
                <span className="text-[#141414b2] text-sm">Total Videos</span>
              </div>
              <p className="text-3xl font-bold">{stats?.total_generations}</p>
            </div>
            <div className="card p-6">
              <div className="flex items-center gap-3 mb-2">
                <Clock className="w-5 h-5 text-[#E63946]" />
                <span className="text-[#141414b2] text-sm">Processing</span>
              </div>
              <p className="text-3xl font-bold">{stats?.processing_count}</p>
            </div>
            <div className="card p-6">
              <div className="flex items-center gap-3 mb-2">
                <TrendingUp className="w-5 h-5 text-[#E63946]" />
                <span className="text-[#141414b2] text-sm">Plan</span>
              </div>
              <p className="text-3xl font-bold capitalize">{stats?.tier}</p>
            </div>
          </div>

          {/* Recent Generations */}
          <div className="card">
            <div className="p-6 border-b border-black/[0.06] flex items-center justify-between">
              <h2 className="text-xl font-bold">Recent Videos</h2>
              <Link to="/library" className="text-[#E63946] text-sm font-medium hover:underline">
                View All
              </Link>
            </div>
            {stats?.recent_generations?.length > 0 ? (
              <div className="divide-y divide-white/10">
                {stats.recent_generations.map((gen) => (
                  <div 
                    key={gen.generation_id}
                    className="p-4 flex items-center gap-4 hover:bg-black/[0.04] transition-colors"
                    data-testid={`recent-gen-${gen.generation_id}`}
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0 cursor-pointer" onClick={() => {
                      if (gen.status === "completed") {
                        navigate(`/output/${gen.generation_id}`);
                      } else if (gen.status === "processing" || gen.status === "queued") {
                        navigate(`/generation/${gen.generation_id}`);
                      }
                    }}>
                    <div className="w-16 h-28 rounded-lg overflow-hidden bg-[#eae9e5] shrink-0">
                      {gen.thumbnail_url ? (
                        <img src={gen.thumbnail_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Video className="w-6 h-6 text-[#141414b2]" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{gen.template_id.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</p>
                      <p className="text-sm text-[#141414b2]">
                        {new Date(gen.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className={`badge ${getStatusColor(gen.status)}`}>
                      {gen.status}
                    </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(gen.generation_id)}
                      disabled={deleting === gen.generation_id}
                      className="p-2 rounded-lg text-[#141414b2] hover:bg-red-500/20 hover:text-red-500 transition-colors flex-shrink-0"
                      data-testid={`delete-recent-${gen.generation_id}`}
                    >
                      {deleting === gen.generation_id ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                    <ChevronRight className="w-5 h-5 text-[#141414b2] flex-shrink-0 cursor-pointer" onClick={() => {
                      if (gen.status === "completed") navigate(`/output/${gen.generation_id}`);
                      else if (gen.status === "processing" || gen.status === "queued") navigate(`/generation/${gen.generation_id}`);
                    }} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-12 text-center">
                <Video className="w-12 h-12 text-[#141414b2] mx-auto mb-4" />
                <p className="text-[#141414b2] mb-4">No videos yet</p>
                <button
                  onClick={() => navigate("/templates")}
                  className="btn-primary"
                  data-testid="empty-create-btn"
                >
                  Create Your First Video
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Bottom Nav */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-[#f2f1ee] border-t border-black/[0.06] px-4 py-2">
          <div className="flex items-center justify-around">
            <Link to="/dashboard" className="flex flex-col items-center gap-1 py-2 px-4 text-[#E63946]">
              <TrendingUp className="w-5 h-5" />
              <span className="text-xs">Home</span>
            </Link>
            <Link to="/templates" className="flex flex-col items-center gap-1 py-2 px-4 text-[#141414b2]">
              <Video className="w-5 h-5" />
              <span className="text-xs">Create</span>
            </Link>
            <Link to="/library" className="flex flex-col items-center gap-1 py-2 px-4 text-[#141414b2]">
              <Folder className="w-5 h-5" />
              <span className="text-xs">Library</span>
            </Link>
            <Link to="/account" className="flex flex-col items-center gap-1 py-2 px-4 text-[#141414b2]">
              <Settings className="w-5 h-5" />
              <span className="text-xs">Account</span>
            </Link>
          </div>
        </nav>
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setConfirmDelete(null)} data-testid="delete-confirm-modal">
          <div className="bg-[#f2f1ee] rounded-xl p-6 max-w-sm mx-4 border border-black/[0.06]" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold mb-2">Delete Video?</h3>
            <p className="text-sm text-[#141414b2] mb-5">Are you sure you want to delete this video? This action cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => handleDeleteVideo(confirmDelete)}
                disabled={deleting}
                className="flex-1 py-2.5 bg-[#E63946] text-white rounded-lg font-medium hover:bg-[#F0525E] transition-colors text-sm"
                data-testid="confirm-delete-btn"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 bg-black/[0.04] rounded-lg font-medium hover:bg-black/[0.06] transition-colors text-sm"
                data-testid="cancel-delete-btn"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
