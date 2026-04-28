import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Mail, Send, CheckCircle, Loader } from "lucide-react";
import { useAuth, api } from "../App";

export default function Contact() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [formData, setFormData] = useState({
    name: user?.name || "",
    email: user?.email || "",
    subject: "",
    message: ""
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await api.post("/notify", {
        email: formData.email,
        name: formData.name,
        subject: formData.subject,
        message: formData.message,
        type: "contact",
      });
      setSent(true);
    } catch (err) {
      setError("Failed to send. Please email support@thebestcut.com directly.");
    } finally { setSending(false); }
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="back-btn">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <img src="/logo-black.svg" alt="The Best Cut" className="w-7 h-7 object-contain" />
            <span className="text-sm font-bold">The Best Cut</span>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-20 px-6">
        <div className="max-w-xl mx-auto">
          <div className="text-center mb-12">
            <h1 className="text-4xl font-black uppercase tracking-tight mb-4" style={{ letterSpacing: "-0.02em" }}>Get in Touch</h1>
            <p className="text-[16px] text-[#141414b2]">
              Have a question, need help, or want a custom plan? We'd love to hear from you.
            </p>
          </div>

          <div className="card p-6 mb-8 flex items-center gap-4">
            <div className="w-12 h-12 bg-[#E63946]/10 rounded-xl flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6 text-[#E63946]" />
            </div>
            <div>
              <p className="text-sm text-[#141414b2]">Email us directly</p>
              <a href="mailto:support@thebestcut.com" className="text-lg font-semibold text-[#E63946] hover:underline" data-testid="contact-email">
                support@thebestcut.com
              </a>
            </div>
          </div>

          {sent ? (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 bg-[#10B981]/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-[#10B981]" />
              </div>
              <h2 className="text-2xl font-bold mb-2">Message Sent!</h2>
              <p className="text-[#141414b2] mb-6">We typically respond within 24 hours.</p>
              <button onClick={() => { setSent(false); setFormData({ name: user?.name || "", email: user?.email || "", subject: "", message: "" }); }} className="btn-secondary">
                Send Another Message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="card p-8 space-y-5" data-testid="contact-form">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Name</label>
                  <input type="text" value={formData.name} onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="input-field" placeholder="Your name" required data-testid="contact-name" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1.5">Email</label>
                  <input type="email" value={formData.email} onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                    className="input-field" placeholder="you@email.com" required data-testid="contact-email-input" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5">Subject</label>
                <input type="text" value={formData.subject} onChange={(e) => setFormData(prev => ({ ...prev, subject: e.target.value }))}
                  className="input-field" placeholder="How can we help?" required data-testid="contact-subject" />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1.5">Message</label>
                <textarea value={formData.message} onChange={(e) => setFormData(prev => ({ ...prev, message: e.target.value }))}
                  className="input-field resize-none" rows={5} placeholder="Tell us more..." required data-testid="contact-message" />
              </div>
              {error && <p className="text-sm text-[#E63946]">{error}</p>}
              <button type="submit" disabled={sending} className="btn-primary w-full py-3.5 flex items-center justify-center gap-2 disabled:opacity-50" data-testid="contact-submit">
                {sending ? <><Loader className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send Message</>}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
