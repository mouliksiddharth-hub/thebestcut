import { useState, useEffect } from "react";
import { Plus, Clock, CheckCircle2, AlertTriangle, ChevronRight, X, UserPlus, Loader } from "lucide-react";

const STATUS_CONFIG = {
  assigned: { label: "In Progress", color: "#F59E0B", bg: "bg-[#F59E0B]/10", text: "text-[#F59E0B]" },
  completed: { label: "Completed", color: "#10B981", bg: "bg-[#10B981]/10", text: "text-[#10B981]" },
  needs_revision: { label: "Needs Revision", color: "#E63946", bg: "bg-[#E63946]/10", text: "text-[#E63946]" },
};

const STAGE_LABELS = {
  brief: "Brief", script: "Script", character: "Character",
  storyboard: "Storyboard", production: "Production", delivery: "Delivery",
};

export default function VendorControlLayer({ projectId, onVendorClick }) {
  const API = process.env.REACT_APP_BACKEND_URL;
  const [assignments, setAssignments] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState("");
  const [selectedStage, setSelectedStage] = useState("script");

  useEffect(() => { fetchData(); }, [projectId]);

  const fetchData = async () => {
    try {
      const [aRes, vRes] = await Promise.all([
        fetch(`${API}/api/agency/projects/${projectId}/assignments`, { credentials: "include" }),
        fetch(`${API}/api/agency/vendors`, { credentials: "include" }),
      ]);
      const [aData, vData] = await Promise.all([aRes.json(), vRes.json()]);
      setAssignments(Array.isArray(aData) ? aData : []);
      setVendors(Array.isArray(vData) ? vData : []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const assignVendor = async () => {
    if (!selectedVendor || !selectedStage) return;
    setAssigning(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/stages/${selectedStage}/assign`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ vendor_email: selectedVendor }),
      });
      setShowModal(false);
      setSelectedVendor("");
      setSelectedStage("script");
      fetchData();
    } catch (e) { console.error(e); }
    finally { setAssigning(false); }
  };

  // Group assignments by vendor for card display
  const vendorMap = {};
  assignments.forEach((a) => {
    if (!vendorMap[a.vendor_email]) {
      vendorMap[a.vendor_email] = { email: a.vendor_email, stages: [], latestUpdate: a.assigned_at };
    }
    vendorMap[a.vendor_email].stages.push(a);
    if (a.assigned_at > vendorMap[a.vendor_email].latestUpdate) {
      vendorMap[a.vendor_email].latestUpdate = a.assigned_at;
    }
  });
  const vendorCards = Object.values(vendorMap);

  const timeAgo = (iso) => {
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  return (
    <div className="card p-5" data-testid="vendor-control-layer">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#141414]/60">Vendors</h2>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E63946] text-white text-xs font-semibold hover:bg-[#d62f3c] transition-colors"
          data-testid="add-vendor-btn"
        >
          <Plus className="w-3.5 h-3.5" /> Add Vendor
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-6"><Loader className="w-5 h-5 animate-spin text-[#141414]/30" /></div>
      ) : vendorCards.length === 0 ? (
        <div className="py-6 text-center text-[#141414]/40 text-sm">
          <UserPlus className="w-8 h-8 mx-auto mb-2 text-[#141414]/15" />
          No vendors assigned yet. Add a vendor to get started.
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          {vendorCards.map((v) => {
            const primaryStage = v.stages[v.stages.length - 1];
            const status = STATUS_CONFIG[primaryStage?.status] || STATUS_CONFIG.assigned;
            return (
              <div
                key={v.email}
                onClick={() => onVendorClick?.(v.email)}
                className="flex-shrink-0 w-[240px] p-4 rounded-xl border border-black/[0.06] hover:border-black/[0.12] hover:shadow-sm transition-all cursor-pointer group"
                data-testid={`vendor-card-${v.email}`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{v.email.split("@")[0]}</p>
                    <p className="text-[11px] text-[#141414]/40 truncate">{v.email}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#141414]/20 group-hover:text-[#141414]/50 transition-colors flex-shrink-0 mt-0.5" />
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${status.bg} ${status.text}`}>
                    {status.label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#141414]/50">
                    {v.stages.map((s) => STAGE_LABELS[s.stage] || s.stage).join(", ")}
                  </span>
                  <span className="text-[10px] text-[#141414]/30">{timeAgo(v.latestUpdate)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Vendor Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm" onClick={() => setShowModal(false)}>
          <div className="bg-white rounded-2xl shadow-xl border border-black/[0.06] p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()} data-testid="add-vendor-modal">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold">Assign Vendor</h3>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-black/[0.04]"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-semibold mb-1.5 block">Vendor</label>
                {vendors.length > 0 ? (
                  <select
                    value={selectedVendor}
                    onChange={(e) => setSelectedVendor(e.target.value)}
                    className="input-field"
                    data-testid="vendor-select"
                  >
                    <option value="">Select a vendor...</option>
                    {vendors.map((v) => (
                      <option key={v.user_id} value={v.email || v.user_id}>{v.name || v.email || v.user_id}</option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-lg bg-[#f2f1ee] text-sm text-[#141414]/50">
                    No vendors in your agency yet. Add vendors from the Vendors page first.
                  </div>
                )}
              </div>

              <div>
                <label className="text-sm font-semibold mb-1.5 block">Assign to Stage</label>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(STAGE_LABELS).filter(([k]) => k !== "brief").map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setSelectedStage(key)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        selectedStage === key
                          ? "bg-[#141414] text-white border-[#141414]"
                          : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowModal(false)} className="btn-secondary flex-1 py-2.5 text-sm">Cancel</button>
              <button
                onClick={assignVendor}
                disabled={!selectedVendor || assigning}
                className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                data-testid="confirm-assign-btn"
              >
                {assigning ? <Loader className="w-4 h-4 animate-spin" /> : "Assign Vendor"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
