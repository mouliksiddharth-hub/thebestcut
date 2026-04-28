import { useState, useEffect } from "react";
import { useAgency } from "./AgencyLayout";
import { UserCheck, Plus, X, BarChart3 } from "lucide-react";

export default function VendorsPage() {
  const [vendors, setVendors] = useState([]);
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [performance, setPerformance] = useState({});
  const [loading, setLoading] = useState(true);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => { fetchVendors(); }, []);

  const fetchVendors = async () => {
    try {
      const res = await fetch(`${API}/api/agency/vendors`, { credentials: "include" });
      const data = await res.json();
      setVendors(data);
      // Fetch performance for each vendor
      for (const v of data) {
        fetch(`${API}/api/agency/vendors/${encodeURIComponent(v.email)}/performance`, { credentials: "include" })
          .then(r => r.json())
          .then(p => setPerformance(prev => ({ ...prev, [v.email]: p })));
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const invite = async () => {
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/members/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, name, role: "vendor" })
      });
      setEmail(""); setName(""); setShowInvite(false);
      fetchVendors();
    } catch (err) { console.error(err); }
    finally { setSubmitting(false); }
  };

  if (loading) return <div className="flex justify-center py-20"><div className="spinner w-8 h-8"></div></div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6" data-testid="vendors-page">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Vendors</h1>
        <button onClick={() => setShowInvite(true)} className="btn-primary text-sm px-4 py-2 flex items-center gap-2" data-testid="invite-vendor-btn">
          <Plus className="w-4 h-4" /> Invite Vendor
        </button>
      </div>

      {showInvite && (
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-sm">Invite Vendor</h3>
            <button onClick={() => setShowInvite(false)} className="text-[#141414b2] hover:text-[#141414]"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex gap-3">
            <input type="text" value={name} onChange={e => setName(e.target.value)} className="input-field flex-1 text-sm" placeholder="Name (e.g., Character Artist)" data-testid="vendor-name-input" />
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="input-field flex-1 text-sm" placeholder="Email" data-testid="vendor-email-input" />
            <button onClick={invite} disabled={submitting} className="btn-primary text-sm px-6" data-testid="send-vendor-invite-btn">
              {submitting ? "..." : "Invite"}
            </button>
          </div>
        </div>
      )}

      {vendors.length === 0 ? (
        <div className="card p-16 text-center">
          <UserCheck className="w-12 h-12 text-[#141414b2] mx-auto mb-3" />
          <h2 className="text-lg font-bold mb-2">No vendors yet</h2>
          <p className="text-sm text-[#141414b2]">Invite vendors to assign production tasks</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          {vendors.map((vendor, idx) => (
            <div key={idx} className={`flex items-center justify-between p-4 ${idx > 0 ? "border-t border-black/[0.06]" : ""}`} data-testid={`vendor-${vendor.email}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#8B5CF6]/15 rounded-full flex items-center justify-center">
                  <span className="text-[#8B5CF6] font-bold text-sm">{(vendor.name || vendor.email)?.[0]?.toUpperCase()}</span>
                </div>
                <div>
                  <p className="font-medium text-sm">{vendor.name || "Unnamed"}</p>
                  <p className="text-xs text-[#141414b2]">{vendor.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {performance[vendor.email] && (
                  <div className="flex items-center gap-2 text-xs" data-testid={`vendor-perf-${vendor.email}`}>
                    <span className="text-[#10B981]">{performance[vendor.email].completed} done</span>
                    <span className="text-[#141414b2]">{performance[vendor.email].in_progress} active</span>
                  </div>
                )}
                <span className={`text-xs px-2 py-1 rounded-full ${vendor.status === "invited" ? "bg-[#F59E0B]/15 text-[#F59E0B]" : "bg-[#10B981]/15 text-[#10B981]"}`}>
                  {vendor.status || "invited"}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
