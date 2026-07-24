import { useEffect, useState } from "react";

/**
 * Floating WhatsApp-hooked "Let's talk →" pill.
 * Fixed bottom-right of every page. Fades in ~2s after mount so it doesn't
 * compete with the initial paint.
 *
 * Hover: TBC red (#E63946) → WhatsApp green (#25D366) with a smooth 300ms
 * background transition.
 *
 * Clicking opens https://wa.me/919818065770 in a new tab
 * (rel=noopener,noreferrer) — no icon per the brief.
 */
export default function WhatsAppFloating() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 2000);
    return () => clearTimeout(t);
  }, []);

  return (
    <a
      href="https://wa.me/919818065770"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      data-testid="whatsapp-floating-cta"
      className={`fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-full text-sm font-semibold text-white shadow-lg hover:shadow-xl bg-[#E63946] hover:bg-[#25D366] transition-all duration-300 ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3 pointer-events-none"
      }`}
      style={{ boxShadow: "0 8px 24px rgba(20,20,20,0.18)" }}
    >
      Let&apos;s talk →
    </a>
  );
}
