import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Zap, X, Sparkles } from "lucide-react";

/**
 * Global paywall modal. Mounts once inside AuthProvider.
 *
 * Any axios 402 response fires a `creditpaywall` custom event from
 * the interceptor in App.js — we listen for it here and open the modal.
 */
export default function CreditPaywall() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const handler = (e) => {
      setMessage(e.detail?.message || "You're out of credits. Top up to keep creating.");
      setOpen(true);
    };
    window.addEventListener("creditpaywall", handler);
    return () => window.removeEventListener("creditpaywall", handler);
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={() => setOpen(false)}
      data-testid="credit-paywall"
    >
      <div
        className="bg-white rounded-2xl p-8 w-full max-w-md shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => setOpen(false)}
          className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-black/[0.05]"
          data-testid="paywall-close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-14 h-14 rounded-2xl bg-[#E63946]/10 flex items-center justify-center mb-4">
          <Zap className="w-7 h-7 text-[#E63946]" />
        </div>

        <h2 className="text-2xl font-bold mb-2" style={{ letterSpacing: "-0.6px" }}>
          Not enough credits
        </h2>

        <p className="text-sm text-[#141414b2] mb-6 leading-relaxed">
          {message}
        </p>

        <div className="flex items-start gap-2 p-3 rounded-xl bg-[#fbfaf7] mb-6">
          <Sparkles className="w-4 h-4 text-[#E63946] mt-0.5 flex-shrink-0" />
          <p className="text-xs text-[#141414b2]">
            Credits power every AI action — script, character, storyboard, agency brief parsing and more. Buy in once, burn them down as you create.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setOpen(false)}
            className="flex-1 px-4 py-3 rounded-xl bg-white border border-black/[0.08] text-sm font-semibold hover:bg-[#f2f1ee] transition-colors"
            data-testid="paywall-cancel"
          >
            Not now
          </button>
          <button
            onClick={() => {
              setOpen(false);
              navigate("/pricing");
            }}
            className="flex-[1.4] px-4 py-3 rounded-xl bg-[#E63946] text-white text-sm font-semibold hover:bg-[#d62f3c] transition-colors flex items-center justify-center gap-1.5"
            data-testid="paywall-buy-credits"
          >
            <Zap className="w-3.5 h-3.5" />
            Buy credits
          </button>
        </div>
      </div>
    </div>
  );
}
