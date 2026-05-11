import { useNavigate } from "react-router-dom";
import { Zap, Shield, Clock, Menu, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../App";

export default function HowItWorks() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <a href="/" className="flex items-center gap-1">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-10 h-10 object-contain" />
            <span className="text-xl font-bold tracking-tight">The Best Cut</span>
          </a>

          <nav className="hidden md:flex items-center gap-8">
            <a href="/how-it-works" className="text-white transition-colors">How It Works</a>
            <a href="/templates" className="text-[#141414b2] hover:text-[#141414] transition-colors">Templates</a>
            <a href="/pricing" className="text-[#141414b2] hover:text-[#141414] transition-colors">Pricing</a>
            <a href="/contact" className="text-[#141414b2] hover:text-[#141414] transition-colors">Contact</a>
          </nav>

          <div className="hidden md:flex items-center gap-4">
            {user ? (
              <button onClick={() => navigate("/dashboard")} className="btn-primary" data-testid="dashboard-btn">
                Dashboard
              </button>
            ) : (
              <button onClick={login} className="btn-primary" data-testid="login-btn">
                Get Started
              </button>
            )}
          </div>

          <button className="md:hidden p-2" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} data-testid="mobile-menu-btn">
            {mobileMenuOpen ? <X /> : <Menu />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-[#f2f1ee] border-t border-black/[0.06] px-6 py-4">
            <nav className="flex flex-col gap-4">
              <a href="/how-it-works" className="text-white">How It Works</a>
              <a href="/templates" className="text-[#141414b2] hover:text-[#141414]">Templates</a>
              <a href="/pricing" className="text-[#141414b2] hover:text-[#141414]">Pricing</a>
              <button onClick={user ? () => navigate("/dashboard") : login} className="btn-primary w-full">
                {user ? "Dashboard" : "Get Started"}
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Content */}
      <section className="pt-32 pb-20">
        <div className="max-w-7xl mx-auto px-6">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-center mb-16">
            How It Works
          </h1>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              { step: "01", title: "Pick Template", desc: "Choose from UGC templates", icon: <Zap /> },
              { step: "02", title: "Upload Assets", desc: "Add your product image, brand color, and logo", icon: <Shield /> },
              { step: "03", title: "Download Video", desc: "Get your 9:16 vertical video ad ready for social", icon: <Clock /> }
            ].map((item, idx) => (
              <div key={idx} className="card p-8 text-center animate-fade-up" style={{ animationDelay: `${idx * 0.1}s` }} data-testid={`step-card-${item.step}`}>
                <div className="w-16 h-16 bg-[#E63946]/20 rounded-2xl flex items-center justify-center mx-auto mb-6">
                  <span className="text-[#E63946]">{item.icon}</span>
                </div>
                <p className="text-[#E63946] font-bold mb-2">{item.step}</p>
                <h3 className="text-2xl font-bold mb-3">{item.title}</h3>
                <p className="text-[#141414b2]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 border-t border-black/[0.06]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <a href="/" className="flex items-center gap-1">
              <img src="/logo-black.svg" alt="The Best Cut" className="w-8 h-8 object-contain" />
              <span className="font-bold">The Best Cut</span>
            </a>
            <p className="text-[#141414b2] text-sm">
              © 2026 The Best Cut. All rights reserved.
            </p>
            <div className="flex items-center gap-6">
              <a href="#" className="text-[#141414b2] hover:text-[#141414] text-sm">Terms</a>
              <a href="#" className="text-[#141414b2] hover:text-[#141414] text-sm">Privacy</a>
              <a href="/contact" className="text-[#141414b2] hover:text-[#141414] text-sm">Contact</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
