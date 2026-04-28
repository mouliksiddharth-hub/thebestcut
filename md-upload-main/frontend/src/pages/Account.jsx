import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { 
  ArrowLeft, User, Mail, CreditCard, Video, 
  Trash2, LogOut, AlertTriangle, ExternalLink
} from "lucide-react";
import { api, useAuth } from "../App";

export default function Account() {
  const navigate = useNavigate();
  const { user, logout, refreshUser } = useAuth();
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const fetchAccount = async () => {
      try {
        const response = await api.get("/account");
        setAccount(response.data);
      } catch (error) {
        console.error("Error fetching account:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchAccount();
  }, []);

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      "Are you sure you want to delete your account? This action cannot be undone. All your videos and data will be permanently deleted."
    );

    if (!confirmed) return;

    const doubleConfirm = window.confirm(
      "This is your last chance. Are you absolutely sure?"
    );

    if (!doubleConfirm) return;

    setDeleting(true);
    try {
      await api.delete("/account");
      logout();
    } catch (error) {
      console.error("Error deleting account:", error);
      alert("Failed to delete account. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  const tierDetails = {
    starter: { name: "Starter", videos: 1, library: "7 days", watermark: "No" },
    subscription: { name: "Subscription", videos: 5, library: "30 days", watermark: "No" }
  };

  const currentTier = tierDetails[account?.tier] || tierDetails.starter;

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <button 
            onClick={() => navigate("/dashboard")}
            className="p-2 rounded-lg hover:bg-black/[0.06] transition-colors"
            data-testid="back-btn"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Account Settings</h1>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-20 px-6 max-w-2xl mx-auto">
        {/* Profile Section */}
        <div className="card p-6 mb-6">
          <div className="flex items-center gap-4 mb-6">
            {account?.picture ? (
              <img 
                src={account.picture} 
                alt={account?.name || "Profile"}
                className="w-20 h-20 rounded-full object-cover border-2 border-black/[0.06]"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-[#E63946]/20 flex items-center justify-center border-2 border-black/[0.06]">
                <User className="w-10 h-10 text-[#E63946]" />
              </div>
            )}
            <div>
              <h2 className="text-2xl font-bold">{account?.name || "—"}</h2>
              <p className="text-[#141414b2]">{account?.email || "—"}</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 bg-[#eae9e5] rounded-lg">
              <User className="w-5 h-5 text-[#E63946]" />
              <div>
                <p className="text-sm text-[#141414b2]">Name</p>
                <p className="font-medium">{account?.name || "—"}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 bg-[#eae9e5] rounded-lg">
              <Mail className="w-5 h-5 text-[#E63946]" />
              <div>
                <p className="text-sm text-[#141414b2]">Email</p>
                <p className="font-medium">{account?.email || "—"}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Subscription Section */}
        <div className="card p-6 mb-6">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#E63946]" />
            Subscription
          </h3>

          <div className="bg-[#eae9e5] rounded-lg p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm text-[#141414b2]">Current Plan</p>
                <p className="text-2xl font-bold capitalize">{currentTier.name}</p>
              </div>
              <span className="badge badge-primary">Active</span>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center border-t border-black/[0.06] pt-4">
              <div>
                <p className="text-2xl font-bold">{currentTier.videos}</p>
                <p className="text-xs text-[#141414b2]">Videos/mo</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{currentTier.library}</p>
                <p className="text-xs text-[#141414b2]">Library</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{currentTier.watermark}</p>
                <p className="text-xs text-[#141414b2]">Watermark</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-sm text-[#141414b2]">Credits Remaining</p>
              <p className="text-xl font-bold">
                {account?.credits_remaining} 
                <span className="text-[#141414b2] font-normal">/{currentTier.videos}</span>
              </p>
            </div>
            <div className="w-24 progress-bar">
              <div 
                className="progress-fill" 
                style={{ width: `${(account?.credits_remaining / currentTier.videos) * 100}%` }}
              />
            </div>
          </div>

          <Link 
            to="/pricing"
            className="btn-primary w-full flex items-center justify-center gap-2"
            data-testid="upgrade-plan-btn"
          >
            {account?.tier === "agency" ? "Manage Plan" : "Upgrade Plan"}
            <ExternalLink className="w-4 h-4" />
          </Link>
        </div>

        {/* Stats Section */}
        <div className="card p-6 mb-6">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Video className="w-5 h-5 text-[#E63946]" />
            Usage Statistics
          </h3>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#eae9e5] rounded-lg p-4 text-center">
              <p className="text-3xl font-bold">{account?.total_generations || 0}</p>
              <p className="text-sm text-[#141414b2]">Total Videos Created</p>
            </div>
            <div className="bg-[#eae9e5] rounded-lg p-4 text-center">
              <p className="text-3xl font-bold">{account?.credits_remaining || 0}</p>
              <p className="text-sm text-[#141414b2]">Credits Left This Month</p>
            </div>
          </div>
        </div>

        {/* Actions Section */}
        <div className="card p-6">
          <h3 className="text-lg font-bold mb-4">Account Actions</h3>

          <div className="space-y-3">
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 p-4 rounded-lg hover:bg-black/[0.04] transition-colors text-left"
              data-testid="logout-btn"
            >
              <LogOut className="w-5 h-5 text-[#141414b2]" />
              <span>Sign Out</span>
            </button>

            <div className="border-t border-black/[0.06] pt-4">
              <button
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="w-full flex items-center gap-3 p-4 rounded-lg hover:bg-red-500/10 transition-colors text-left text-red-500"
                data-testid="delete-account-btn"
              >
                {deleting ? (
                  <div className="w-5 h-5 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-5 h-5" />
                )}
                <div>
                  <span className="font-medium">Delete Account</span>
                  <p className="text-xs text-red-500/70">This action cannot be undone</p>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Warning */}
        <div className="mt-6 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-yellow-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-yellow-500 font-medium">Media Library Expiry</p>
            <p className="text-yellow-500/70 text-sm">
              Videos in your library expire after {currentTier.library}. Make sure to download them before they're deleted.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
