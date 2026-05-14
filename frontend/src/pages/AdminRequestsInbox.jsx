import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Mail, Loader, RefreshCw, Inbox, CheckCircle2, XCircle, Building2, Tag, Clock } from "lucide-react";
import { api, useAuth } from "../App";

/**
 * Admin Inbox — Done-For-You lead intake.
 *
 * Lists every doc in the `template_requests` collection with status
 * filtering, a copy-to-clipboard email + mailto reply CTA, and inline
 * status / internal-note editing. Admin-only (gated by the matching
 * backend `_require_admin` check on /api/admin/template-requests).
 */

const STATUS_TABS = [
  { id: "new", label: "New", icon: Inbox, color: "#E63946" },
  { id: "replied", label: "Replied", icon: CheckCircle2, color: "#10B981" },
  { id: "closed", label: "Closed", icon: XCircle, color: "#94a3b8" },
  { id: "all", label: "All", icon: Tag, color: "#141414" },
];

function fmt(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  const diffMs = Date.now() - d.getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function AdminRequestsInbox() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [status, setStatus] = useState("new");
  const [data, setData] = useState({ items: [], counts: {}, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [active, setActive] = useState(null); // open detail panel
  const [savingId, setSavingId] = useState(null);

  const load = async (s = status) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/admin/template-requests`, { params: { status: s } });
      setData(res.data);
    } catch (e) {
      if (e.response?.status === 403) {
        setError("Admin access required.");
      } else {
        setError(e.response?.data?.detail || "Failed to load requests");
      }
    } finally { setLoading(false); }
  };

  useEffect(() => { load(status); /* eslint-disable-next-line */ }, [status]);

  const updateRequest = async (request_id, patch) => {
    setSavingId(request_id);
    try {
      const res = await api.put(`/admin/template-requests/${request_id}`, patch);
      setData(prev => ({
        ...prev,
        items: prev.items.map(it => it.request_id === request_id ? { ...it, ...res.data } : it),
      }));
      if (active?.request_id === request_id) setActive({ ...active, ...res.data });
    } catch (e) {
      setError(e.response?.data?.detail || "Update failed");
    } finally { setSavingId(null); }
  };

  const replyMailto = (req) => {
    const subject = encodeURIComponent(`Re: ${req.template_label} — your request to The Best Cut`);
    const body = encodeURIComponent(
      `Hi ${req.name?.split(" ")[0] || "there"},\n\nThanks for reaching out about ${req.template_label}. ` +
      `Here's a quick quote and turnaround based on your brief:\n\n` +
      `> ${req.brief || ""}\n\n— The Best Cut`
    );
    window.open(`mailto:${req.email}?subject=${subject}&body=${body}`, "_blank");
    if (req.status !== "replied") updateRequest(req.request_id, { status: "replied" });
  };

  // Soft guard — backend is the real one but spare the user a 403 round-trip
  if (user && !user.is_admin) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <p className="text-2xl font-bold mb-2">Admins only</p>
        <p className="text-[#141414b2] mb-6">This inbox is for The Best Cut team.</p>
        <button onClick={() => navigate("/dashboard")} className="btn-primary px-5 py-2.5">
          Back to dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fbfaf7] text-[#141414]" style={{ fontFamily: "'Inter', sans-serif" }} data-testid="admin-inbox-page">
      <header className="bg-white border-b border-black/[0.06] sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/dashboard")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="admin-inbox-back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-[20px] font-bold leading-tight">Request Inbox</h1>
            <p className="text-[12px] text-[#141414b2]">Done-For-You leads from the templates pages</p>
          </div>
          <button onClick={() => load()} disabled={loading}
            className="text-sm px-3 py-1.5 rounded-lg bg-white border border-black/[0.08] hover:bg-[#f2f1ee] flex items-center gap-1.5 disabled:opacity-50"
            data-testid="admin-inbox-refresh">
            {loading ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-6">
        {/* Status filter pills */}
        <div className="flex flex-wrap gap-2 mb-5" data-testid="admin-inbox-filters">
          {STATUS_TABS.map(tab => {
            const count = tab.id === "all" ? data.total : (data.counts[tab.id] || 0);
            const active = status === tab.id;
            const Icon = tab.icon;
            return (
              <button key={tab.id} onClick={() => setStatus(tab.id)}
                className={`flex items-center gap-1.5 text-sm px-3.5 py-1.5 rounded-full border transition-colors ${
                  active
                    ? "bg-[#141414] text-white border-[#141414]"
                    : "bg-white text-[#141414b2] border-black/[0.08] hover:bg-[#f2f1ee]"
                }`}
                data-testid={`admin-inbox-tab-${tab.id}`}>
                <Icon className="w-3.5 h-3.5" style={!active ? { color: tab.color } : undefined} />
                {tab.label}
                <span className={`text-[11px] font-medium px-1.5 rounded-full ${active ? "bg-white/15" : "bg-black/[0.06]"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="bg-[#E63946]/10 border border-[#E63946]/20 text-[#E63946] text-sm px-4 py-3 rounded-lg mb-4" data-testid="admin-inbox-error">
            {error}
          </div>
        )}

        {loading && data.items.length === 0 ? (
          <div className="flex items-center justify-center py-20 text-[#141414b2]">
            <Loader className="w-5 h-5 animate-spin mr-2" /> Loading inbox...
          </div>
        ) : data.items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-black/[0.06] p-12 text-center" data-testid="admin-inbox-empty">
            <Inbox className="w-10 h-10 text-[#141414]/20 mx-auto mb-3" />
            <p className="font-semibold mb-1">No requests {status === "all" ? "yet" : `in "${status}"`}</p>
            <p className="text-sm text-[#141414b2]">
              {status === "new"
                ? "When someone submits a Done-For-You request, it'll land here."
                : "Switch the filter above to see other statuses."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_minmax(380px,420px)] gap-4 items-start">
            {/* List */}
            <div className="space-y-2" data-testid="admin-inbox-list">
              {data.items.map(req => {
                const isActive = active?.request_id === req.request_id;
                return (
                  <button
                    key={req.request_id}
                    onClick={() => setActive(req)}
                    className={`w-full text-left bg-white rounded-xl border p-4 hover:border-black/[0.18] transition-colors ${
                      isActive ? "border-[#E63946] ring-2 ring-[#E63946]/15" : "border-black/[0.06]"
                    }`}
                    data-testid={`admin-inbox-row-${req.request_id}`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <p className="text-[13px] font-bold truncate">{req.name}</p>
                          <StatusPill status={req.status} />
                        </div>
                        <p className="text-[12px] text-[#141414b2] truncate">{req.email}</p>
                      </div>
                      <p className="text-[11px] text-[#141414]/40 flex-shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {fmt(req.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[#141414b2] mb-2">
                      <span className="flex items-center gap-1"><Tag className="w-3 h-3 text-[#E63946]" /> {req.template_label}</span>
                      {req.brand && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" /> {req.brand}</span>}
                      <span className="ml-auto text-[10px] uppercase tracking-wider text-[#141414]/30">{req.source}</span>
                    </div>
                    <p className="text-[12px] text-[#141414]/80 line-clamp-2">{req.brief}</p>
                  </button>
                );
              })}
            </div>

            {/* Detail panel */}
            <div className="bg-white rounded-2xl border border-black/[0.06] p-5 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto" data-testid="admin-inbox-detail">
              {!active ? (
                <div className="text-center py-12 text-[#141414b2]">
                  <Mail className="w-8 h-8 text-[#141414]/20 mx-auto mb-2" />
                  <p className="text-sm">Pick a request to reply</p>
                </div>
              ) : (
                <DetailPanel
                  req={active}
                  saving={savingId === active.request_id}
                  onReply={() => replyMailto(active)}
                  onStatusChange={(s) => updateRequest(active.request_id, { status: s })}
                  onSaveNote={(note) => updateRequest(active.request_id, { internal_note: note })}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StatusPill({ status }) {
  const map = {
    new:     { c: "#E63946", bg: "#E63946", t: "New" },
    replied: { c: "#10B981", bg: "#10B981", t: "Replied" },
    closed:  { c: "#94a3b8", bg: "#94a3b8", t: "Closed" },
  };
  const cfg = map[status] || map.new;
  return (
    <span
      className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
      style={{ background: cfg.bg + "1f", color: cfg.c }}
      data-testid={`status-pill-${status || "new"}`}>
      {cfg.t}
    </span>
  );
}

function DetailPanel({ req, saving, onReply, onStatusChange, onSaveNote }) {
  const [note, setNote] = useState(req.internal_note || "");
  useEffect(() => { setNote(req.internal_note || ""); }, [req.request_id, req.internal_note]);
  const noteDirty = note !== (req.internal_note || "");

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E63946]/80">Done For You</p>
          <p className="text-[18px] font-bold leading-tight mt-0.5">{req.template_label}</p>
          <p className="text-[12px] text-[#141414]/40 mt-1">{req.request_id} · {fmt(req.created_at)}</p>
        </div>
        <StatusPill status={req.status} />
      </div>

      <div className="bg-[#fbfaf7] rounded-lg p-3 space-y-1.5">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#141414]/40 w-14">From</span>
          <span className="font-medium">{req.name}</span>
          <span className="text-[#141414]/55">&lt;{req.email}&gt;</span>
        </div>
        {req.brand && (
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#141414]/40 w-14">Brand</span>
            <span>{req.brand}</span>
          </div>
        )}
        <div className="flex items-center gap-2 text-[13px]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#141414]/40 w-14">Source</span>
          <span className="text-[#141414]/60">{req.source}</span>
        </div>
      </div>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#141414]/40 mb-1.5">Brief</p>
        <p className="text-sm text-[#141414]/85 whitespace-pre-wrap bg-[#fbfaf7] rounded-lg p-3 border border-black/[0.04]">{req.brief}</p>
      </div>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#141414]/40 mb-1.5">Internal note</p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          className="input-field w-full text-sm resize-none"
          placeholder="Quote sent, follow-up Friday, etc."
          data-testid="admin-inbox-note"
        />
        <div className="flex justify-end mt-1">
          <button
            onClick={() => onSaveNote(note)}
            disabled={!noteDirty || saving}
            className="text-xs px-3 py-1.5 rounded-lg bg-white border border-black/[0.08] hover:bg-[#f2f1ee] disabled:opacity-40"
            data-testid="admin-inbox-save-note">
            {saving ? "Saving…" : noteDirty ? "Save note" : "Saved"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button onClick={onReply}
          className="flex-1 min-w-[160px] btn-primary text-sm py-2.5 flex items-center justify-center gap-2"
          data-testid="admin-inbox-reply">
          <Mail className="w-4 h-4" /> Reply via email
        </button>
        {req.status !== "replied" && (
          <button onClick={() => onStatusChange("replied")} disabled={saving}
            className="px-3 py-2.5 rounded-lg bg-white border border-black/[0.08] text-sm font-medium hover:bg-[#f2f1ee] disabled:opacity-50"
            data-testid="admin-inbox-mark-replied">
            Mark replied
          </button>
        )}
        {req.status !== "closed" && (
          <button onClick={() => onStatusChange("closed")} disabled={saving}
            className="px-3 py-2.5 rounded-lg bg-white border border-black/[0.08] text-sm font-medium hover:bg-[#f2f1ee] disabled:opacity-50"
            data-testid="admin-inbox-close">
            Close
          </button>
        )}
        {req.status === "closed" && (
          <button onClick={() => onStatusChange("new")} disabled={saving}
            className="px-3 py-2.5 rounded-lg bg-white border border-black/[0.08] text-sm font-medium hover:bg-[#f2f1ee] disabled:opacity-50"
            data-testid="admin-inbox-reopen">
            Reopen
          </button>
        )}
      </div>
    </div>
  );
}
