import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, Upload, Loader, X, Check, Mic, Video as VideoIcon, Image as ImageIcon,
  AlertTriangle, Sparkles
} from "lucide-react";
import { api, useAuth } from "../App";

/**
 * Boss Talkies — Self-Serve founder/exec talking-head generator.
 *
 * Pipes form data to /api/generations (template_id=boss_talkies) which
 * fires the n8n webhook. n8n posts the final video back to
 * /api/webhook/n8n/{generation_id} after ~5 min, and the user's saved
 * cloned_voice_id is persisted so subsequent runs skip the cloning step.
 */
const AUDIO_SOURCES = [
  { id: "upload",              label: "Upload my voice sample",        hint: "I'll upload a clean 30s clip of my voice." },
  { id: "clone",               label: "Clone from a sample I'll upload", hint: "Clone my voice once, reuse forever." },
  { id: "extract_from_video",  label: "Use the audio from my video",   hint: "Pull narration straight from the upload." },
  { id: "library",             label: "Use a library voice",           hint: "Pick a pre-made ElevenLabs voice." },
];

export default function BossTalkies() {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  // Profile from server — has the user already cloned a voice?
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [reuseVoice, setReuseVoice] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [audioSource, setAudioSource] = useState("clone");
  const [libraryVoiceId, setLibraryVoiceId] = useState("");
  const [language, setLanguage] = useState("english");
  const [country, setCountry] = useState("India");
  const [brandBrief, setBrandBrief] = useState("");

  // Uploaded asset URLs
  const [logoUrl, setLogoUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoDuration, setVideoDuration] = useState(null); // seconds — drives tier-pricing
  const [audioUrl, setAudioUrl] = useState("");
  const [cloneSampleUrl, setCloneSampleUrl] = useState("");

  // Upload progress per slot
  const [uploading, setUploading] = useState({});
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get("/me/boss-talkies-profile");
        setProfile(res.data);
        if (res.data?.has_voice) {
          setReuseVoice(true);
        }
        // Prefill logo if the user has one from a previous run
        if (res.data?.logo_url) setLogoUrl(res.data.logo_url);
      } catch (e) { /* anon or first-time user */ }
      finally { setProfileLoading(false); }
    })();
  }, []);

  // Read a local video file's duration via an offscreen `<video>` so we can:
  //   1. Reject obviously out-of-range files (5–65s) before wasting an upload.
  //   2. Send `video_duration` to the backend so it can apply tier-pricing
  //      (≤30s → 1,500cr, 30–60s → 3,000cr).
  const readVideoDuration = (file) => new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = v.duration;
      URL.revokeObjectURL(v.src);
      if (!isFinite(d) || d <= 0) reject(new Error("Could not read video duration"));
      else resolve(d);
    };
    v.onerror = () => reject(new Error("Invalid video file"));
    v.src = URL.createObjectURL(file);
  });

  const uploadFile = async (file, kind, slot) => {
    if (!file) return;
    setErrors(prev => ({ ...prev, [slot]: null }));

    // Pre-upload duration check for the talking-head video slot.
    if (slot === "video") {
      try {
        const dur = await readVideoDuration(file);
        if (dur < 5) {
          setErrors(prev => ({ ...prev, video: `Video is ${dur.toFixed(1)}s — minimum 5 seconds.` }));
          return;
        }
        if (dur > 65) {
          setErrors(prev => ({ ...prev, video: `Video is ${dur.toFixed(0)}s — max 60 seconds. Trim and try again.` }));
          return;
        }
        setVideoDuration(dur);
      } catch (e) {
        setErrors(prev => ({ ...prev, video: e.message || "Could not read video metadata." }));
        return;
      }
    }

    setUploading(prev => ({ ...prev, [slot]: true }));
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.post(`/upload/media?kind=${kind}`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const url = res.data.url;
      if (slot === "logo") setLogoUrl(url);
      if (slot === "video") setVideoUrl(url);
      if (slot === "audio") setAudioUrl(url);
      if (slot === "clone_sample") setCloneSampleUrl(url);
    } catch (e) {
      setErrors(prev => ({ ...prev, [slot]: e.response?.data?.detail || "Upload failed" }));
    } finally {
      setUploading(prev => ({ ...prev, [slot]: false }));
    }
  };

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = "Required";
    if (!designation.trim()) e.designation = "Required";
    if (!companyWebsite.trim()) e.companyWebsite = "Required";
    else if (!/^https?:\/\//.test(companyWebsite.trim())) e.companyWebsite = "Must start with http(s)://";
    if (!videoUrl) e.video = "Upload a 30–60s portrait video";
    if (!logoUrl) e.logo = "Upload your logo";
    // Audio rules: skip when reusing saved voice
    if (!reuseVoice) {
      if (audioSource === "upload" && !audioUrl) e.audio = "Upload your voice sample";
      if (audioSource === "clone" && !cloneSampleUrl) e.clone_sample = "Upload a sample to clone";
      if (audioSource === "library" && !libraryVoiceId.trim()) e.libraryVoiceId = "Paste a voice ID";
    }
    return e;
  };

  const submit = async () => {
    const v = validate();
    if (Object.keys(v).length) { setErrors(v); return; }
    setSubmitting(true);
    try {
      const input_data = {
        name: name.trim(),
        designation: designation.trim(),
        company_website: companyWebsite.trim(),
        user_video_url: videoUrl,
        user_logo_url: logoUrl,
        video_duration: videoDuration,
        audio_source: reuseVoice ? "existing" : audioSource,
        language: language.trim() || "english",
        country: country.trim() || "India",
        brand_brief: brandBrief.trim(),
      };
      if (reuseVoice && profile?.voice_id) {
        input_data.existing_voice_id = profile.voice_id;
      } else {
        if (audioSource === "upload") input_data.user_audio_url = audioUrl;
        if (audioSource === "clone") input_data.clone_sample_url = cloneSampleUrl;
        if (audioSource === "library") input_data.library_voice_id = libraryVoiceId.trim();
        // extract_from_video → no extra field; n8n pulls from user_video_url
      }
      const res = await api.post("/generations", {
        template_id: "boss_talkies",
        input_data,
      });
      await refreshUser?.();
      navigate(`/generation/${res.data.generation_id}`);
    } catch (e) {
      setErrors({ submit: e.response?.data?.detail || "Couldn't queue your video. Please retry." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Inter', sans-serif" }} data-testid="boss-talkies-page">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 rounded-lg hover:bg-black/[0.04]" data-testid="boss-talkies-back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold">Boss Talkies</h1>
            <p className="text-sm text-[#141414b2]">Up to 30 seconds · 1,500 credits  ·  Up to 60 seconds · 3,000 credits</p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-6 py-8 space-y-6">
        {/* Returning user — voice reuse */}
        {!profileLoading && profile?.has_voice && (
          <div className="rounded-2xl border border-emerald-200/60 bg-emerald-50/40 p-4 flex items-start gap-3" data-testid="boss-talkies-reuse-banner">
            <Check className="w-5 h-5 text-emerald-700 mt-0.5 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-emerald-900">We've got your cloned voice on file</p>
              <p className="text-xs text-emerald-900/70 mt-0.5">Skip the voice step and we'll use your existing clone — saves ~90 seconds.</p>
              <label className="inline-flex items-center gap-2 mt-2 text-xs font-medium text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reuseVoice}
                  onChange={(e) => setReuseVoice(e.target.checked)}
                  className="accent-emerald-600"
                  data-testid="boss-talkies-reuse-voice"
                />
                Reuse my cloned voice
              </label>
            </div>
          </div>
        )}

        {/* Identity */}
        <Section title="Who's on screen?">
          <Field label="Your name" error={errors.name}>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name"
              className="input-field w-full" data-testid="boss-talkies-name" />
          </Field>
          <Field label="Designation" error={errors.designation}>
            <input type="text" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Founder & CEO"
              className="input-field w-full" data-testid="boss-talkies-designation" />
          </Field>
          <Field label="Company website" error={errors.companyWebsite}>
            <input type="url" value={companyWebsite} onChange={(e) => setCompanyWebsite(e.target.value)} placeholder="https://example.com"
              className="input-field w-full" data-testid="boss-talkies-website" />
          </Field>
        </Section>

        {/* Uploads */}
        <Section title="Your assets">
          <UploadSlot
            label="Logo"
            hint="PNG / JPG / SVG · max 10 MB"
            icon={ImageIcon}
            kind="image"
            accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
            value={logoUrl}
            uploading={uploading.logo}
            error={errors.logo}
            onUpload={(f) => uploadFile(f, "image", "logo")}
            onClear={() => setLogoUrl("")}
            testId="boss-talkies-logo"
          />
          <UploadSlot
            label="Talking-head video"
            hint="Portrait MP4 · 30–60 seconds · max 100 MB"
            icon={VideoIcon}
            kind="video"
            accept="video/mp4,video/quicktime"
            value={videoUrl}
            uploading={uploading.video}
            error={errors.video}
            onUpload={(f) => uploadFile(f, "video", "video")}
            onClear={() => { setVideoUrl(""); setVideoDuration(null); }}
            testId="boss-talkies-video"
          />
          {videoUrl && videoDuration != null && (
            <p className="text-xs text-[#141414b2] -mt-2" data-testid="boss-talkies-duration-cost">
              Detected duration: <span className="font-semibold">{Math.round(videoDuration)}s</span>
              {" · "}This render will cost
              {" "}
              <span className="font-semibold text-[#141414]">
                {(videoDuration <= 30 ? 1500 : 3000).toLocaleString()} credits
              </span>
            </p>
          )}
        </Section>

        {/* Audio source */}
        {!reuseVoice && (
          <Section title="Voice & audio">
            <Field label="Audio source">
              <div className="space-y-2" data-testid="boss-talkies-audio-source">
                {AUDIO_SOURCES.map(opt => (
                  <label key={opt.id} className={`block rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                    audioSource === opt.id ? "border-[#E63946] bg-[#E63946]/5" : "border-black/[0.08] hover:bg-black/[0.02]"
                  }`}>
                    <input type="radio" name="audio_source" value={opt.id}
                      checked={audioSource === opt.id}
                      onChange={(e) => setAudioSource(e.target.value)}
                      className="sr-only"
                      data-testid={`boss-talkies-audio-${opt.id}`}
                    />
                    <p className="text-sm font-semibold">{opt.label}</p>
                    <p className="text-xs text-[#141414]/55 mt-0.5">{opt.hint}</p>
                  </label>
                ))}
              </div>
            </Field>

            {audioSource === "upload" && (
              <UploadSlot
                label="Voice sample"
                hint="MP3 / WAV / M4A · max 25 MB"
                icon={Mic}
                kind="audio"
                accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/m4a,audio/x-m4a"
                value={audioUrl}
                uploading={uploading.audio}
                error={errors.audio}
                onUpload={(f) => uploadFile(f, "audio", "audio")}
                onClear={() => setAudioUrl("")}
                testId="boss-talkies-audio-upload"
              />
            )}

            {audioSource === "clone" && (
              <UploadSlot
                label="Voice clone sample"
                hint="30s of clean speech · MP3 / WAV / M4A"
                icon={Mic}
                kind="audio"
                accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/m4a,audio/x-m4a"
                value={cloneSampleUrl}
                uploading={uploading.clone_sample}
                error={errors.clone_sample}
                onUpload={(f) => uploadFile(f, "audio", "clone_sample")}
                onClear={() => setCloneSampleUrl("")}
                testId="boss-talkies-clone-sample"
              />
            )}

            {audioSource === "library" && (
              <Field label="ElevenLabs voice ID" error={errors.libraryVoiceId}>
                <input type="text" value={libraryVoiceId} onChange={(e) => setLibraryVoiceId(e.target.value)}
                  placeholder="e.g. EXAVITQu4vr4xnSDxMaL"
                  className="input-field w-full font-mono text-xs" data-testid="boss-talkies-library-voice-id" />
              </Field>
            )}
          </Section>
        )}

        {/* Locale + brief */}
        <Section title="Brand details">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Language">
              <input type="text" value={language} onChange={(e) => setLanguage(e.target.value)} className="input-field w-full" data-testid="boss-talkies-language" />
            </Field>
            <Field label="Country">
              <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} className="input-field w-full" data-testid="boss-talkies-country" />
            </Field>
          </div>
          <Field label="Brand brief (optional)">
            <textarea value={brandBrief} onChange={(e) => setBrandBrief(e.target.value)} rows={3}
              placeholder="What the company does, tone of voice, what to emphasise…"
              className="input-field w-full resize-none" data-testid="boss-talkies-brief" />
          </Field>
        </Section>

        {/* Submit */}
        {errors.submit && (
          <div className="rounded-lg bg-[#E63946]/10 border border-[#E63946]/20 px-4 py-3 text-sm text-[#E63946] flex items-center gap-2" data-testid="boss-talkies-error">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {errors.submit}
          </div>
        )}

        <div className="sticky bottom-4">
          <button onClick={submit} disabled={submitting}
            className="w-full py-4 rounded-full bg-[#E63946] text-white font-semibold flex items-center justify-center gap-2 hover:bg-[#d62f3c] disabled:opacity-50"
            data-testid="boss-talkies-submit">
            {submitting ? <Loader className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
            {submitting ? "Queuing…" : "Generate Video"}
          </button>
          <p className="text-[11px] text-[#141414]/40 text-center mt-2">
            Renders in ~5 minutes. You'll get a Slack ping + the video lands in your dashboard.
          </p>
        </div>
      </main>
    </div>
  );
}

// ─── Subcomponents ───
function Section({ title, children }) {
  return (
    <section className="space-y-4">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#141414]/40">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, error, children }) {
  return (
    <div>
      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#141414]/50 mb-1.5 block">{label}</label>
      {children}
      {error && <p className="text-[11px] text-[#E63946] mt-1">{error}</p>}
    </div>
  );
}

function UploadSlot({ label, hint, icon: Icon, kind, accept, value, uploading, error, onUpload, onClear, testId }) {
  const inputRef = useRef(null);
  const pretty = value ? value.split("/").pop().slice(0, 28) + "…" : "";
  return (
    <Field label={label} error={error}>
      <input ref={inputRef} type="file" accept={accept} className="hidden"
        onChange={(e) => onUpload(e.target.files?.[0])}
        data-testid={`${testId}-input`}
      />
      {!value ? (
        <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
          className="w-full rounded-xl border border-dashed border-black/[0.12] hover:border-[#E63946]/50 bg-[#fbfaf7] hover:bg-[#E63946]/[0.03] px-4 py-5 flex items-center gap-3 transition-colors disabled:opacity-50"
          data-testid={testId}>
          <div className="w-10 h-10 rounded-full bg-[#E63946]/10 text-[#E63946] flex items-center justify-center flex-shrink-0">
            {uploading ? <Loader className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />}
          </div>
          <div className="text-left flex-1 min-w-0">
            <p className="text-sm font-semibold">{uploading ? "Uploading…" : "Click to upload"}</p>
            <p className="text-xs text-[#141414]/50">{hint}</p>
          </div>
          <Upload className="w-4 h-4 text-[#141414]/30" />
        </button>
      ) : (
        <div className="w-full rounded-xl border border-emerald-200/60 bg-emerald-50/40 px-4 py-3 flex items-center gap-3" data-testid={`${testId}-uploaded`}>
          <div className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-700 flex items-center justify-center flex-shrink-0">
            <Check className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">Uploaded</p>
            <p className="text-[11px] text-[#141414]/50 truncate font-mono">{pretty}</p>
          </div>
          <button onClick={onClear} aria-label="Remove" className="p-1.5 rounded-lg hover:bg-black/[0.06] text-[#141414]/40 hover:text-[#141414]" data-testid={`${testId}-clear`}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </Field>
  );
}
