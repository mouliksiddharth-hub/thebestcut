import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function Terms() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }}>
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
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
        <div className="max-w-3xl mx-auto prose prose-sm">
          <h1 className="text-4xl font-black uppercase tracking-tight mb-2">Terms of Service</h1>
          <p className="text-[#141414b2] text-sm mb-8">Last updated: February 2026</p>

          <h2 className="text-lg font-bold mt-8 mb-3">1. Acceptance of Terms</h2>
          <p className="text-[#141414b2] leading-relaxed">
            By accessing or using The Best Cut platform ("Service"), you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the Service. The Best Cut reserves the right to update these terms at any time, and continued use constitutes acceptance of modifications.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">2. Service Description</h2>
          <p className="text-[#141414b2] leading-relaxed">
            The Best Cut is an AI-powered video ad production platform that provides tools for script generation, character creation, storyboarding, and video production management. The platform includes individual creator tools and an Agency Mode for team-based multi-vendor collaboration.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">3. Account Registration</h2>
          <p className="text-[#141414b2] leading-relaxed">
            You must authenticate via Google OAuth to access the platform. You are responsible for maintaining the security of your account. You must provide accurate information and promptly update any changes. Accounts are personal and non-transferable.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">4. Credits & Payments</h2>
          <p className="text-[#141414b2] leading-relaxed">
            The Service operates on a credit-based system. Credits are consumed when using AI generation features (scripts, characters, storyboards). Credit costs vary by feature and are displayed before each generation. Credits are non-refundable once consumed. Failed generations will be refunded automatically. Payment for credits and Human Writer services is processed through secure third-party payment providers.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">5. Intellectual Property</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Content generated through our AI tools (scripts, images, storyboards) is owned by you upon creation. You retain full commercial rights to all generated outputs. The Best Cut retains no ownership over your generated content. However, The Best Cut retains ownership of the platform, algorithms, models, UI, and underlying technology.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">6. Acceptable Use</h2>
          <p className="text-[#141414b2] leading-relaxed">
            You agree not to use the Service to: generate illegal, harmful, or discriminatory content; violate intellectual property rights of others; attempt to reverse-engineer the platform; distribute malware or spam; impersonate others; or circumvent credit limitations or access controls.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">7. Agency Mode</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Agency Mode allows team-based collaboration with vendors and clients. Agency administrators are responsible for managing vendor access and client permissions. All parties must agree to these terms. The Best Cut is not responsible for disputes between agencies, vendors, or clients.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">8. Content Moderation</h2>
          <p className="text-[#141414b2] leading-relaxed">
            AI-generated content may be subject to content moderation filters. We reserve the right to refuse generation of content that violates our acceptable use policy. The Best Cut is not liable for the accuracy, quality, or appropriateness of AI-generated content.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">9. Service Availability</h2>
          <p className="text-[#141414b2] leading-relaxed">
            We strive to maintain 99.9% uptime but do not guarantee uninterrupted service. Scheduled maintenance will be communicated in advance when possible. Third-party AI model availability may affect certain features.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">10. Limitation of Liability</h2>
          <p className="text-[#141414b2] leading-relaxed">
            The Best Cut shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the Service. Our total liability shall not exceed the amount paid by you in the 12 months preceding the claim.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">11. Termination</h2>
          <p className="text-[#141414b2] leading-relaxed">
            We may suspend or terminate your account for violation of these terms. You may delete your account at any time. Upon termination, your access to generated content may be retained for 30 days before permanent deletion.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">12. Governing Law</h2>
          <p className="text-[#141414b2] leading-relaxed">
            These terms are governed by the laws of India. Any disputes shall be resolved through arbitration in New Delhi, India, under the Arbitration and Conciliation Act, 1996.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">13. Contact</h2>
          <p className="text-[#141414b2] leading-relaxed">
            For questions about these Terms, contact us at <a href="mailto:support@thebestcut.com" className="text-[#E63946] font-medium hover:underline">support@thebestcut.com</a>.
          </p>
        </div>
      </main>
    </div>
  );
}
