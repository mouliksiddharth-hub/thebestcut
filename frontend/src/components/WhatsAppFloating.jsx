import { useEffect, useState } from "react";

/**
 * Floating WhatsApp-hooked "Let's talk →" pill.
 * Fixed bottom-right of every page. Fades in ~2s after mount so it doesn't
 * compete with the initial paint.
 *
 * Hover: TBC red (#E63946) → WhatsApp green (#25D366) with a smooth 300ms
 * background transition.
 *
 * Clicking opens https://wa.me/919818065770 in a new tab.
 *
 * Footer avoidance:
 *   When the site footer scrolls into view, the pill lifts up to sit exactly
 *   above the footer's top edge (with a small gap) instead of overlapping
 *   its content. Uses a scroll listener throttled via requestAnimationFrame.
 */
export default function WhatsAppFloating() {
  const [visible, setVisible] = useState(false);
  const [bottomPx, setBottomPx] = useState(24); // default = bottom-6 (24px)

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 2000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const GAP = 16; // px of breathing room between pill and footer top
    let raf = 0;
    const update = () => {
      raf = 0;
      const footer = document.querySelector('[data-testid="site-footer"]');
      if (!footer) {
        setBottomPx(24);
        return;
      }
      const rect = footer.getBoundingClientRect();
      const vh = window.innerHeight;
      // If the footer's top edge is inside the viewport, lift the pill so its
      // bottom sits GAP px above the footer's top. Otherwise, park it at 24px.
      if (rect.top < vh) {
        setBottomPx(Math.max(24, vh - rect.top + GAP));
      } else {
        setBottomPx(24);
      }
    };
    const onScrollOrResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <a
      href="https://wa.me/919818065770"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      data-testid="whatsapp-floating-cta"
      className={`fixed right-6 z-[9999] px-5 py-3 rounded-full text-sm font-semibold text-white shadow-lg hover:shadow-xl bg-[#E63946] hover:bg-[#25D366] transition-all duration-300 ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3 pointer-events-none"
      }`}
      style={{ bottom: `${bottomPx}px`, boxShadow: "0 8px 24px rgba(20,20,20,0.18)" }}
    >
      Let&apos;s talk →
    </a>
  );
}
