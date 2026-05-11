import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function Privacy() {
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
          <h1 className="text-4xl font-black uppercase tracking-tight mb-2">Privacy Policy</h1>
          <p className="text-[#141414b2] text-sm mb-8">Last updated: February 2026</p>

          <h2 className="text-lg font-bold mt-8 mb-3">1. Information We Collect</h2>
          <p className="text-[#141414b2] leading-relaxed">
            When you use The Best Cut, we collect the following information:
          </p>
          <ul className="text-[#141414b2] space-y-1.5 ml-4 list-disc">
            <li><strong>Account Information:</strong> Name, email address, and profile picture from your Google account via OAuth authentication.</li>
            <li><strong>Usage Data:</strong> Pages visited, features used, generation history, credit consumption, and interaction patterns.</li>
            <li><strong>Generated Content:</strong> Scripts, character images, storyboards, and videos you create using our tools.</li>
            <li><strong>Agency Data:</strong> Project details, vendor assignments, client feedback, comments, and chat messages within Agency Mode.</li>
            <li><strong>Payment Information:</strong> Processed by third-party payment providers (Razorpay). We do not store full payment card details.</li>
          </ul>

          <h2 className="text-lg font-bold mt-8 mb-3">2. How We Use Your Information</h2>
          <p className="text-[#141414b2] leading-relaxed">We use your information to:</p>
          <ul className="text-[#141414b2] space-y-1.5 ml-4 list-disc">
            <li>Provide and maintain the Service, including AI generation features.</li>
            <li>Process transactions and manage your credit balance.</li>
            <li>Send service-related communications (account verification, credit alerts, feature updates).</li>
            <li>Improve our AI models and platform performance through aggregated, anonymized usage analytics.</li>
            <li>Prevent fraud, abuse, and ensure platform security.</li>
            <li>Comply with legal obligations.</li>
          </ul>

          <h2 className="text-lg font-bold mt-8 mb-3">3. AI-Generated Content</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Your prompts and generated outputs are stored in your account for your access. We do not use your individual generated content to train AI models. Aggregated, de-identified usage patterns may be used to improve service quality. Generated images and scripts are stored securely and accessible only to you and authorized team members in Agency Mode.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">4. Data Sharing</h2>
          <p className="text-[#141414b2] leading-relaxed">We share your data only in these circumstances:</p>
          <ul className="text-[#141414b2] space-y-1.5 ml-4 list-disc">
            <li><strong>AI Service Providers:</strong> Prompts are sent to Google Gemini and fal.ai for content generation. These providers process data under their own privacy policies.</li>
            <li><strong>Payment Processors:</strong> Transaction data is shared with Razorpay for payment processing.</li>
            <li><strong>Agency Collaborators:</strong> In Agency Mode, project data is shared with invited vendors and clients as configured by the agency administrator.</li>
            <li><strong>Legal Requirements:</strong> When required by law, court order, or to protect our rights.</li>
          </ul>
          <p className="text-[#141414b2] leading-relaxed mt-2">
            We do not sell your personal data to third parties.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">5. Data Storage & Security</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Your data is stored on secure cloud infrastructure with encryption at rest and in transit. Access to production databases is restricted to authorized personnel. We implement industry-standard security measures including TLS encryption, session management, and access controls. Generated media files are stored in cloud storage with access controlled by your authentication.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">6. Data Retention</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Account data is retained as long as your account is active. Generated content (scripts, images, videos) is retained for 90 days after last access unless explicitly saved. Agency Mode project data is retained for the lifetime of the project. Upon account deletion, personal data is removed within 30 days. Anonymized analytics may be retained indefinitely.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">7. Your Rights</h2>
          <p className="text-[#141414b2] leading-relaxed">You have the right to:</p>
          <ul className="text-[#141414b2] space-y-1.5 ml-4 list-disc">
            <li><strong>Access:</strong> Request a copy of all personal data we hold about you.</li>
            <li><strong>Correction:</strong> Update or correct inaccurate personal information.</li>
            <li><strong>Deletion:</strong> Request deletion of your account and associated data.</li>
            <li><strong>Portability:</strong> Export your generated content and project data.</li>
            <li><strong>Objection:</strong> Opt out of non-essential data processing.</li>
          </ul>
          <p className="text-[#141414b2] leading-relaxed mt-2">
            To exercise these rights, email <a href="mailto:support@thebestcut.com" className="text-[#E63946] font-medium hover:underline">support@thebestcut.com</a>.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">8. Cookies & Tracking</h2>
          <p className="text-[#141414b2] leading-relaxed">
            We use essential cookies for authentication (session management). We do not use third-party advertising trackers. Analytics are collected server-side without invasive client-side tracking.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">9. Children's Privacy</h2>
          <p className="text-[#141414b2] leading-relaxed">
            The Best Cut is not intended for users under 16 years of age. We do not knowingly collect data from minors. If we discover we have collected data from a minor, it will be deleted promptly.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">10. International Data Transfers</h2>
          <p className="text-[#141414b2] leading-relaxed">
            Your data may be processed in countries where our service providers operate (including the United States for AI processing). We ensure appropriate safeguards are in place for international transfers.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">11. Changes to This Policy</h2>
          <p className="text-[#141414b2] leading-relaxed">
            We may update this Privacy Policy periodically. Significant changes will be communicated via email or in-app notification. Continued use after changes constitutes acceptance.
          </p>

          <h2 className="text-lg font-bold mt-8 mb-3">12. Contact</h2>
          <p className="text-[#141414b2] leading-relaxed">
            For privacy-related inquiries, contact our Data Protection team at <a href="mailto:support@thebestcut.com" className="text-[#E63946] font-medium hover:underline">support@thebestcut.com</a>.
          </p>
        </div>
      </main>
    </div>
  );
}
