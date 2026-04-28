import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, DollarSign, Zap, ArrowRight } from "lucide-react";

export default function ROICalculatorPage() {
  const navigate = useNavigate();
  const [adsPerMonth, setAdsPerMonth] = useState(20);
  const [costPerAd, setCostPerAd] = useState(15000);
  const [workflow, setWorkflow] = useState("full");

  const WORKFLOWS = { script: 50, character: 250, full: 750 };
  const creditsPerAd = WORKFLOWS[workflow];
  const totalCredits = adsPerMonth * creditsPerAd;
  const ratePerCredit = totalCredits >= 100000 ? 1.5 : totalCredits >= 10000 ? 2 : 3;

  const traditionalCost = adsPerMonth * costPerAd;
  const aiCost = Math.round(totalCredits * ratePerCredit);
  const savings = traditionalCost - aiCost;
  const savingsPercent = traditionalCost > 0 ? Math.round((savings / traditionalCost) * 100) : 0;
  const timeSaved = adsPerMonth * 4;

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex items-center gap-2">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold">The Best Cut</span>
          </div>
        </div>
      </header>

      <main className="pt-28 pb-20 px-6">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-[48px] leading-[52px] sm:text-[60px] sm:leading-[64px] font-black uppercase tracking-tight mb-4" style={{ letterSpacing: "-0.02em" }}>
            ROI Calculator
          </h1>
          <p className="text-[18px] text-[#141414b2] max-w-2xl mb-16" style={{ letterSpacing: "-0.4px" }}>
            See exactly how much your team saves by switching to AI-powered video production.
          </p>

          <div className="grid lg:grid-cols-2 gap-10">
            {/* Sliders */}
            <div className="space-y-8">
              <div>
                <div className="flex justify-between items-center mb-3">
                  <label className="text-sm font-semibold">Video ads per month</label>
                  <span className="text-lg font-black text-[#E63946] tabular-nums">{adsPerMonth}</span>
                </div>
                <input type="range" min="1" max="100" value={adsPerMonth} onChange={e => setAdsPerMonth(+e.target.value)}
                  className="w-full h-2 rounded-full appearance-none cursor-pointer" data-testid="roi-ads-slider"
                  style={{ background: `linear-gradient(to right, #E63946 ${adsPerMonth}%, #e8e7e3 ${adsPerMonth}%)` }} />
                <div className="flex justify-between text-[11px] text-[#141414]/30 mt-1"><span>1</span><span>50</span><span>100</span></div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-3">
                  <label className="text-sm font-semibold">Current cost per ad (INR)</label>
                  <span className="text-lg font-black text-[#E63946] tabular-nums">Rs. {costPerAd.toLocaleString("en-IN")}</span>
                </div>
                <input type="range" min="2000" max="50000" step="1000" value={costPerAd} onChange={e => setCostPerAd(+e.target.value)}
                  className="w-full h-2 rounded-full appearance-none cursor-pointer" data-testid="roi-cost-slider"
                  style={{ background: `linear-gradient(to right, #E63946 ${((costPerAd - 2000) / 48000) * 100}%, #e8e7e3 ${((costPerAd - 2000) / 48000) * 100}%)` }} />
                <div className="flex justify-between text-[11px] text-[#141414]/30 mt-1"><span>Rs. 2,000</span><span>Rs. 25,000</span><span>Rs. 50,000</span></div>
              </div>

              <div>
                <label className="text-sm font-semibold mb-2 block">Workflow per ad</label>
                <div className="flex gap-2">
                  {[
                    { id: "script", label: "Script Only", credits: "50 credits" },
                    { id: "character", label: "Script + Character", credits: "250 credits" },
                    { id: "full", label: "Full Pipeline", credits: "750 credits" },
                  ].map(w => (
                    <button key={w.id} onClick={() => setWorkflow(w.id)}
                      className={`flex-1 py-3 rounded-xl text-center border transition-colors ${workflow === w.id ? "bg-[#141414] text-white border-[#141414]" : "bg-white text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"}`}>
                      <p className="text-xs font-semibold">{w.label}</p>
                      <p className={`text-[10px] mt-0.5 ${workflow === w.id ? "text-white/50" : "text-[#141414]/30"}`}>{w.credits}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Credit breakdown */}
              <div className="bg-[#f2f1ee] rounded-xl p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#141414]/40 mb-3">Your breakdown</p>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-[#141414]/60">{adsPerMonth} ads x {creditsPerAd} credits</span><span className="font-bold">{totalCredits.toLocaleString()} credits</span></div>
                  <div className="flex justify-between"><span className="text-[#141414]/60">Your rate</span><span className="font-bold">Rs. {ratePerCredit}/credit</span></div>
                  <div className="flex justify-between text-xs text-[#141414]/30 pt-1 border-t border-black/[0.06]">
                    <span>{totalCredits >= 100000 ? "Enterprise tier" : totalCredits >= 10000 ? "Professional tier" : "Starter tier"}</span>
                    <span>{totalCredits >= 100000 ? "Rs. 1.5/credit" : totalCredits >= 10000 ? "Rs. 2/credit" : "Rs. 3/credit"}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Results */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-1">Traditional cost</p>
                  <p className="text-[28px] font-black text-[#141414]/30 tabular-nums">Rs. {traditionalCost.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <DollarSign className="w-8 h-8 text-[#141414]/10" />
              </div>

              <div className="bg-white rounded-2xl border border-black/[0.06] p-6 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#141414]/40 uppercase tracking-wider mb-1">With The Best Cut</p>
                  <p className="text-[28px] font-black text-[#141414] tabular-nums">Rs. {aiCost.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-[#141414]/30">{totalCredits.toLocaleString()} credits</p>
                  <p className="text-[10px] text-[#141414]/30">@ Rs. {ratePerCredit}/credit</p>
                </div>
              </div>

              <div className="bg-[#E63946] rounded-2xl p-6 flex items-center justify-between text-white">
                <div>
                  <p className="text-xs text-white/60 uppercase tracking-wider mb-1">You save</p>
                  <p className="text-[36px] font-black tabular-nums">Rs. {savings.toLocaleString("en-IN")}<span className="text-sm font-normal">/mo</span></p>
                </div>
                <div className="text-right">
                  <p className="text-[40px] font-black tabular-nums">{savingsPercent}%</p>
                  <p className="text-xs text-white/60">cost reduction</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mt-2">
                <div className="bg-[#f2f1ee] rounded-xl p-5 text-center">
                  <p className="text-[28px] font-black tabular-nums">{timeSaved}h</p>
                  <p className="text-xs text-[#141414]/50 mt-1">Hours saved per month</p>
                </div>
                <div className="bg-[#f2f1ee] rounded-xl p-5 text-center">
                  <p className="text-[28px] font-black tabular-nums">{adsPerMonth}x</p>
                  <p className="text-xs text-[#141414]/50 mt-1">More ads per month</p>
                </div>
              </div>
            </div>
          </div>

          <div className="text-center mt-16">
            <button onClick={() => navigate("/dashboard")} className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors" style={{ letterSpacing: "-0.4px" }}>
              Start Saving Today <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
