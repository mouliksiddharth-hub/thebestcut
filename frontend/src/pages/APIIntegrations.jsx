import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader } from "lucide-react";
import { api } from "../App";

export default function APIIntegrations() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim()) return;
    setSending(true);
    try {
      await api.post("/notify", { email, message: "API access request", type: "api_request", name: "", subject: "API Access Request" });
      setSubmitted(true);
    } catch (e) { console.error(e); }
    finally { setSending(false); }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/")} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn"><ArrowLeft className="w-5 h-5" /></button>
          <div className="flex items-center gap-2">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold">The Best Cut</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 pt-20 -mt-16">
        <div className="bg-[#141414] rounded-2xl p-16 text-center text-white w-full max-w-2xl">
          <h2 className="text-4xl font-black mb-4">Request API Access</h2>
          <p className="text-base text-white/60 mb-10 max-w-lg mx-auto leading-relaxed">
            API access is currently in private beta. Enter your email and we'll get you set up with credentials and documentation.
          </p>
          {submitted ? (
            <div className="flex items-center justify-center gap-2 text-[#10B981]">
              <CheckCircle2 className="w-5 h-5" />
              <span className="font-semibold">Request sent! We'll be in touch shortly.</span>
            </div>
          ) : (
            <div className="flex gap-3 max-w-md mx-auto">
              <input
                type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="flex-1 px-4 py-3 rounded-xl bg-white/10 border border-white/10 text-white text-sm placeholder:text-white/30 outline-none focus:border-white/30"
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                data-testid="api-email-input"
              />
              <button onClick={handleSubmit} disabled={sending} className="px-6 py-3 rounded-xl bg-[#E63946] text-white font-semibold text-sm hover:bg-[#d62f3c] transition-colors disabled:opacity-50" data-testid="api-request-btn">
                {sending ? "Sending..." : "Request Access"}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
