import { useState, useEffect } from "react";
import { X, Loader, Check, Sparkles } from "lucide-react";
import { api, useAuth } from "../App";

/**
 * "Request This" intake modal — fires a Slack notification + persists a
 * template_requests doc. Works for anonymous landing-page visitors AND
 * logged-in users (auto-fills name/email from useAuth() when available).
 *
 * Props:
 *   open              boolean
 *   onClose           () => void
 *   templateId        string   e.g. "ugc_with_product"
 *   templateLabel     string   e.g. "Skincare Product Promo"
 *   source            string   e.g. "landing_page" | "templates_page"
 */
export default function TemplateRequestModal({ open, onClose, templateId, templateLabel, source = "templates_page" }) {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [brand, setBrand] = useState("");
  const [brief, setBrief] = useState("");
  // Honeypot — bots fill every field; real users never see this one.
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  // Prefill from logged-in user
  useEffect(() => {
    if (open && user) {
      if (user.name) setName((prev) => prev || user.name);
      if (user.email) setEmail((prev) => prev || user.email);
    }
  }, [open, user]);

  // Reset success state when re-opening
  useEffect(() => {
    if (open) { setDone(false); setError(""); }
  }, [open]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !submitting && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const valid = name.trim() && email.trim() && brief.trim().length >= 10;

  const submit = async () => {
    setError("");
    if (!valid) {
      setError("Please add your name, email and a brief (10+ chars).");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/template-requests", {
        template_id: templateId,
        template_label: templateLabel,
        name: name.trim(),
        email: email.trim(),
        brand: brand.trim(),
        brief: brief.trim(),
        source,
        website: honeypot,
      });
      setDone(true);
    } catch (e) {
      if (e?.response?.status === 429) {
        setError(e.response.data?.detail || "Too many submissions — please wait a minute and try again.");
      } else {
        setError(e.response?.data?.detail || "Couldn't send — please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
      data-testid="template-request-modal"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-black/[0.06] flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E63946]/80">Done For You</p>
            <h3 className="text-[20px] font-bold mt-1 leading-tight">Request <span className="text-[#E63946]">{templateLabel}</span></h3>
            <p className="text-[13px] text-[#141414]/55 mt-1">Tell us about your brand. Our team will reach out within 24h with a quote and turnaround.</p>
          </div>
          <button
            onClick={() => !submitting && onClose()}
            className="p-1.5 rounded-lg hover:bg-black/[0.04] -mr-1 -mt-1 flex-shrink-0"
            aria-label="Close"
            data-testid="template-request-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="px-6 py-10 text-center" data-testid="template-request-success">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center mx-auto mb-3">
              <Check className="w-6 h-6" />
            </div>
            <p className="text-[16px] font-bold">Request received</p>
            <p className="text-[13px] text-[#141414]/55 mt-1 max-w-sm mx-auto">
              We just pinged the team on Slack. You'll hear back at <span className="font-medium text-[#141414]">{email}</span> within 24 hours.
            </p>
            <button
              onClick={onClose}
              className="mt-6 px-5 py-2.5 rounded-full bg-[#141414] text-white text-sm font-semibold hover:bg-[#2d2d2d]"
              data-testid="template-request-done-close"
            >
              Close
            </button>
          </div>
        ) : (
          <div className="px-6 py-5 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#141414]/50 mb-1.5 block">Your name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field w-full text-sm"
                  placeholder="Alex Patel"
                  data-testid="template-request-name"
                  disabled={submitting}
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#141414]/50 mb-1.5 block">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field w-full text-sm"
                  placeholder="you@brand.com"
                  data-testid="template-request-email"
                  disabled={submitting}
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#141414]/50 mb-1.5 block">Brand <span className="font-normal normal-case text-[#141414]/30">(optional)</span></label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="input-field w-full text-sm"
                placeholder="Acme Skincare"
                data-testid="template-request-brand"
                disabled={submitting}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#141414]/50 mb-1.5 block">What do you need?</label>
              <textarea
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={4}
                className="input-field w-full text-sm resize-none"
                placeholder="One line about the product, vibe, and any deadline. Drop a reference link if you have one."
                data-testid="template-request-brief"
                disabled={submitting}
              />
              <p className="text-[11px] text-[#141414]/40 mt-1">{brief.length} chars · min 10</p>
            </div>

            {/* Honeypot — off-screen, tab-index -1, aria-hidden. Real users
                never see this; bots that autofill every field trip it. */}
            <div style={{ position: "absolute", left: "-10000px", top: "auto", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
              <label>Website (leave blank)</label>
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            {error && (
              <p className="text-sm text-[#E63946] flex items-center gap-2" data-testid="template-request-error">{error}</p>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-[11px] text-[#141414]/40">Sent to our team — replies in ~24 hours.</p>
              <button
                onClick={submit}
                disabled={submitting || !valid}
                className="px-5 py-2.5 rounded-full bg-[#E63946] text-white text-sm font-semibold hover:bg-[#d62f3c] disabled:opacity-50 flex items-center gap-2"
                data-testid="template-request-submit"
              >
                {submitting ? <Loader className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {submitting ? "Sending..." : "Send request"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
