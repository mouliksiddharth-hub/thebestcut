import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Check, Zap, Building2, Crown } from "lucide-react";
import { api, useAuth } from "../App";

import SiteNav from "../components/SiteNav";
import SiteFooter from "../components/SiteFooter";
import SEO from "../components/SEO";
const PLANS = [
  {
    id: "starter",
    name: "Starter",
    credits: "1,000",
    price: "3,000",
    perCredit: "3",
    features: [
      "1,000 credits",
      "Script Generator access",
      "Character Generator access",
      "Storyboard Maker access",
      "All aspect ratios",
      "Standard support",
    ],
    highlight: false,
  },
  {
    id: "professional",
    name: "Professional",
    credits: "10,000",
    price: "20,000",
    perCredit: "2",
    features: [
      "10,000 credits",
      "Script Generator access",
      "Character Generator access",
      "Storyboard Maker access",
      "All aspect ratios",
      "Priority support",
      "Bulk generation queue",
    ],
    highlight: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    credits: "1,00,000",
    price: "1,50,000",
    perCredit: "1.5",
    features: [
      "1,00,000 credits",
      "Everything in Professional",
      "Agency Mode unlocked",
      "Multi-vendor pipeline",
      "Client feedback system",
      "Priority generation queue",
      "Dedicated support",
    ],
    highlight: false,
    badge: "Unlocks Agency Mode",
  },
];

const TOPUP = [
  { credits: "500", price: "1,500", perCredit: "3" },
  { credits: "2,000", price: "6,000", perCredit: "3" },
  { credits: "5,000", price: "15,000", perCredit: "3" },
  { credits: "10,000", price: "20,000", perCredit: "2" },
  { credits: "1,00,000", price: "1,50,000", perCredit: "1.5" },
];

// Finished video templates — end-to-end renders. Kept in sync with the
// `credits_cost` fields in /app/backend/server.py TEMPLATES. Boss Talkies is
// tiered — the backend charges based on the uploaded video's duration.
const TEMPLATE_COSTS = [
  { feature: "Brand Awareness", credits: "1,000" },
  { feature: "Skincare Product Promo", credits: "1,500" },
  { feature: "Boss Talkies (≤ 30s)", credits: "1,500" },
  { feature: "Boss Talkies (30–60s)", credits: "3,000" },
];

const GENERATOR_COSTS = [
  { feature: "AI Script", credits: "50" },
  { feature: "AI Enhanced Script", credits: "100" },
  { feature: "Character (Realism)", credits: "200" },
  { feature: "Character (Hyperreal)", credits: "300" },
  { feature: "Storyboard (3 panels)", credits: "300" },
  { feature: "Storyboard (5 panels)", credits: "500" },
  { feature: "Storyboard (8 panels)", credits: "800" },
];

export default function Pricing() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [loading, setLoading] = useState(null);

  const handleBuy = async (planId) => {
    if (!user) { login(); return; }
    setLoading(planId);
    try {
      await api.post("/checkout", { package_id: planId });
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <SEO
        title="Pricing — credits, plans and Human Writer add-ons"
        description="Simple credit-based pricing for AI ad video generation. Free starter credits, monthly top-ups, and a ₹1,999 Human Writer add-on for premium scripts."
        path="/pricing"
        image="/og/pricing.png"
      />
      <SiteNav />

      <main className="pt-20 pb-20 px-6">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[64px] font-black uppercase tracking-tight text-center mb-4" style={{ letterSpacing: "-0.02em" }}>
            Pricing
          </h1>
          <p className="text-[18px] text-[#141414b2] text-center max-w-2xl mx-auto mb-16" style={{ letterSpacing: "-0.4px" }}>
            Pay for what you use. No subscriptions, no hidden fees. Buy credits and generate.
          </p>

          {/* Plans */}
          <div className="grid md:grid-cols-3 gap-5 mb-20">
            {PLANS.map((plan) => (
              <div key={plan.id} className={`relative rounded-2xl p-7 flex flex-col ${plan.highlight ? "bg-[#141414] text-white ring-2 ring-[#E63946]" : "bg-[#f2f1ee]"}`} data-testid={`plan-${plan.id}`}>
                {plan.badge && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#E63946] text-white text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">
                    {plan.badge}
                  </div>
                )}
                {plan.highlight && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#E63946] text-white text-[10px] font-bold uppercase tracking-wider">
                    Most Popular
                  </div>
                )}
                <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                <div className="mb-5">
                  <span className="text-3xl font-black">Rs. {plan.price}</span>
                  <span className={`text-sm ml-1 ${plan.highlight ? "text-white/50" : "text-[#141414]/40"}`}>/ {plan.credits} credits</span>
                </div>
                <p className={`text-sm mb-6 ${plan.highlight ? "text-white/60" : "text-[#141414]/50"}`}>
                  Rs. {plan.perCredit} per credit
                </p>
                <ul className="space-y-2.5 mb-8 flex-1">
                  {plan.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2.5 text-sm">
                      <Check className={`w-4 h-4 flex-shrink-0 ${plan.highlight ? "text-[#10B981]" : "text-[#10B981]"}`} />
                      <span className={plan.highlight ? "text-white/80" : "text-[#141414]/70"}>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => handleBuy(plan.id)}
                  disabled={loading === plan.id}
                  className={`w-full py-3 rounded-xl font-semibold text-sm transition-colors ${
                    plan.highlight
                      ? "bg-[#E63946] text-white hover:bg-[#d62f3c]"
                      : "bg-[#141414] text-white hover:bg-[#2d2d2d]"
                  } disabled:opacity-50`}
                  data-testid={`buy-${plan.id}`}
                >
                  {loading === plan.id ? "Processing..." : "Buy Credits"}
                </button>
              </div>
            ))}
          </div>

          {/* Credit Top-ups */}
          <div className="mb-20">
            <h2 className="text-2xl font-bold text-center mb-2">Credit Top-ups</h2>
            <p className="text-sm text-[#141414b2] text-center mb-8">Already have an account? Top up your balance anytime.</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-4xl mx-auto">
              {TOPUP.map((t) => (
                <div key={t.credits} className="bg-white rounded-xl border border-black/[0.06] p-5 text-center hover:border-black/[0.12] transition-colors cursor-pointer" onClick={() => handleBuy(`topup_${t.credits}`)}>
                  <p className="text-xl font-black mb-0.5">{t.credits}</p>
                  <p className="text-xs text-[#141414]/40 mb-3">credits</p>
                  <p className="text-sm font-bold">Rs. {t.price}</p>
                  <p className="text-[10px] text-[#141414]/30 mt-0.5">Rs. {t.perCredit}/credit</p>
                </div>
              ))}
              <a href="mailto:support@thebestcut.com?subject=Custom%20Credit%20Top-up%20Request" className="bg-white rounded-xl border border-dashed border-black/[0.12] p-5 text-center hover:border-black/[0.2] transition-colors cursor-pointer flex flex-col items-center justify-center">
                <p className="text-xl font-black mb-0.5">Custom</p>
                <p className="text-xs text-[#141414]/40 mb-3">any amount</p>
                <p className="text-sm font-bold text-[#E63946]">Contact Us</p>
              </a>
            </div>
          </div>

          {/* Credit Costs Reference */}
          <div className="mb-20">
            <h2 className="text-2xl font-bold text-center mb-2">What Credits Get You</h2>
            <p className="text-sm text-[#141414b2] text-center mb-8">Every generation costs credits. Here&apos;s the breakdown.</p>

            <div className="max-w-lg mx-auto space-y-6">
              {/* Finished video templates */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#141414]/40 mb-2 px-1">Finished video templates</p>
                <div className="bg-[#f2f1ee] rounded-xl overflow-hidden">
                  {TEMPLATE_COSTS.map((c, i) => (
                    <div
                      key={c.feature}
                      className={`flex items-center justify-between px-6 py-3.5 ${i < TEMPLATE_COSTS.length - 1 ? "border-b border-black/[0.04]" : ""}`}
                      data-testid={`pricing-template-${c.feature.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
                    >
                      <span className="text-sm text-[#141414]/70">{c.feature}</span>
                      <span className="text-sm font-bold">{c.credits} credits</span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-[#141414]/40 mt-2 px-1 leading-relaxed">
                  Boss Talkies is priced by the uploaded video length — you&apos;re charged the lower tier for videos up to 30 seconds.
                </p>
              </div>

              {/* Individual generator tools */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#141414]/40 mb-2 px-1">Generator tools</p>
                <div className="bg-[#f2f1ee] rounded-xl overflow-hidden">
                  {GENERATOR_COSTS.map((c, i) => (
                    <div
                      key={c.feature}
                      className={`flex items-center justify-between px-6 py-3.5 ${i < GENERATOR_COSTS.length - 1 ? "border-b border-black/[0.04]" : ""}`}
                    >
                      <span className="text-sm text-[#141414]/70">{c.feature}</span>
                      <span className="text-sm font-bold">{c.credits} credits</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Agency Mode Without Credits */}
          <div className="bg-[#141414] rounded-2xl p-12 text-center text-white max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 mb-5">
              <Building2 className="w-3.5 h-3.5 text-[#E63946]" />
              <span className="text-xs font-medium text-white/70">Enterprise</span>
            </div>
            <h2 className="text-3xl font-black mb-3">Agency Mode Without Credits</h2>
            <p className="text-sm text-white/60 mb-8 max-w-md mx-auto leading-relaxed">
              Need the full agency pipeline (multi-vendor, approvals, client feedback) without the credit system? Custom pricing available for studios and agencies.
            </p>
            <button
              onClick={async () => { try { await api.post("/notify", { email: user?.email || "unknown", message: "Agency Mode custom pricing request", type: "agency_request", name: user?.name || "", subject: "Agency Mode Without Credits" }); alert("Request sent! We'll be in touch."); } catch(e) { window.location.href = "mailto:support@thebestcut.com?subject=Agency%20Mode%20Custom%20Pricing"; } }}
              className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors"
              data-testid="agency-request-btn"
            >
              Request Custom Pricing
            </button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
