import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Type, Check, ChevronRight, AlertCircle, User, Upload, X, Loader, ShieldCheck, ShieldX, Image, Link, Lock, Sparkles } from "lucide-react";
import { api, useAuth } from "../App";

export default function CreateVideo() {
  const navigate = useNavigate();
  const { templateId } = useParams();
  const { user, login } = useAuth();
  const [template, setTemplate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [step, setStep] = useState(1);
  const [showPaywall, setShowPaywall] = useState(false);

  // Product image state
  const fileInputRef = useRef(null);
  const [productInputMode, setProductInputMode] = useState("upload");
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null); // null | 'checking' | 'passed' | 'failed'
  const [productUrlInput, setProductUrlInput] = useState("");
  const [validatingProductUrl, setValidatingProductUrl] = useState(false);

  // Logo state
  const logoInputRef = useRef(null);
  const [logoInputMode, setLogoInputMode] = useState("upload");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoStatus, setLogoStatus] = useState(null); // null | 'checking' | 'passed' | 'failed'
  const [logoUrlInput, setLogoUrlInput] = useState("");
  const [validatingLogoUrl, setValidatingLogoUrl] = useState(false);

  const isUGCWithProduct = templateId === "ugc_with_product";

  const [formData, setFormData] = useState({
    brand_brief: "",
    website: "",
    language: "english",
    gender: "female",
    product_image_url: "",
    logo_url: "",
    ...(templateId !== "ugc_with_product" ? { slate_bg_color: "" } : {})
  });

  useEffect(() => {
    const fetchTemplate = async () => {
      try {
        const response = await api.get(`/templates/${templateId}`);
        setTemplate(response.data);
      } catch (err) {
        console.error("Error fetching template:", err);
        setError("Template not found");
      } finally {
        setLoading(false);
      }
    };
    fetchTemplate();
  }, [templateId]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // ========== PRODUCT IMAGE HANDLERS ==========

  const handleProductFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setError("Invalid file type. Please upload a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("File too large. Maximum size is 10MB.");
      return;
    }

    setUploading(true);
    setUploadStatus("checking");
    setError(null);

    try {
      const fd = new FormData();
      fd.append("file", file);
      const response = await api.post("/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setFormData(prev => ({ ...prev, product_image_url: response.data.url }));
      setUploadStatus("passed");
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 422 && detail) {
        setError(detail);
        setUploadStatus("failed");
      } else {
        setError("Failed to upload image. Please try again.");
        setUploadStatus(null);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleProductUrlSubmit = async () => {
    if (!productUrlInput.trim()) return;
    setValidatingProductUrl(true);
    setUploadStatus("checking");
    setError(null);

    try {
      const response = await api.post("/validate-url", { url: productUrlInput.trim(), check_type: "product" });
      setFormData(prev => ({ ...prev, product_image_url: response.data.url }));
      setUploadStatus("passed");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Failed to validate image URL.");
      setUploadStatus("failed");
    } finally {
      setValidatingProductUrl(false);
    }
  };

  const handleRemoveProduct = () => {
    setFormData(prev => ({ ...prev, product_image_url: "" }));
    setUploadStatus(null);
    setProductUrlInput("");
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ========== LOGO HANDLERS ==========

  const handleLogoFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowedTypes = ["image/png", "image/svg+xml"];
    if (!allowedTypes.includes(file.type)) {
      setError("Invalid file type. Logos must be PNG or SVG.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("File too large. Maximum size is 5MB.");
      return;
    }

    setUploadingLogo(true);
    setLogoStatus("checking");
    setError(null);

    try {
      const fd = new FormData();
      fd.append("file", file);
      const response = await api.post("/upload/logo", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setFormData(prev => ({ ...prev, logo_url: response.data.url }));
      setLogoStatus("passed");
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 422 && detail) {
        setError(detail);
        setLogoStatus("failed");
      } else {
        setError("Failed to upload logo. Please try again.");
        setLogoStatus(null);
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleLogoUrlSubmit = async () => {
    if (!logoUrlInput.trim()) return;
    setValidatingLogoUrl(true);
    setLogoStatus("checking");
    setError(null);

    try {
      const response = await api.post("/validate-url", { url: logoUrlInput.trim(), check_type: "logo" });
      setFormData(prev => ({ ...prev, logo_url: response.data.url }));
      setLogoStatus("passed");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(detail || "Failed to validate logo URL.");
      setLogoStatus("failed");
    } finally {
      setValidatingLogoUrl(false);
    }
  };

  const handleRemoveLogo = () => {
    setFormData(prev => ({ ...prev, logo_url: "" }));
    setLogoStatus(null);
    setLogoUrlInput("");
    setError(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
  };

  // ========== SUBMIT ==========

  const handleGenerate = () => {
    if (!user) {
      setShowPaywall(true);
      return;
    }
    // Admins bypass credit check
    const adminEmails = ["moulik.siddharth@gmail.com"];
    const isAdmin = adminEmails.includes(user.email);
    if (!isAdmin && (!user.credits_remaining || user.credits_remaining < 1000)) {
      setShowPaywall(true);
      return;
    }
    handleSubmit();
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const response = await api.post("/generations", { template_id: templateId, input_data: formData });
      navigate(`/generation/${response.data.generation_id}`);
    } catch (err) {
      if (err.response?.status === 403) {
        setShowPaywall(true);
      } else {
        setError(err.response?.data?.detail || "Failed to create video. Please try again.");
      }
      setSubmitting(false);
    }
  };

  // UGC With Product: 4 steps, UGC Without Product: 3 steps
  const totalSteps = isUGCWithProduct ? 4 : 3;

  const canProceed = () => {
    if (step === 1) return formData.brand_brief.trim() !== "" && formData.website.trim() !== "";
    if (step === 2) {
      if (isUGCWithProduct) return true;  // product image is optional — n8n falls back to website scrape
      return formData.language !== "" && formData.gender !== "";
    }
    if (step === 3 && isUGCWithProduct) return formData.gender !== "";
    return true;
  };

  const isUploading = uploading || uploadingLogo || validatingProductUrl || validatingLogoUrl;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  if (error && !template) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-[#E63946] mx-auto mb-4" />
          <p className="text-[#141414b2] mb-4">{error}</p>
          <button onClick={() => navigate("/templates")} className="btn-primary">Back to Templates</button>
        </div>
      </div>
    );
  }

  // ========== REUSABLE UI COMPONENTS ==========

  const ModeToggle = ({ mode, setMode, uploadLabel = "Upload", urlLabel = "Paste URL", testPrefix }) => (
    <div className="flex gap-2 mb-4">
      <button
        onClick={() => { setMode("upload"); setError(null); }}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
          mode === "upload" ? "bg-[#E63946]/20 text-[#E63946] ring-1 ring-[#E63946]" : "bg-black/[0.04] text-[#141414b2] hover:bg-black/[0.06]"
        }`}
        data-testid={`${testPrefix}-mode-upload`}
      >
        <Upload className="w-4 h-4" /> {uploadLabel}
      </button>
      <button
        onClick={() => { setMode("url"); setError(null); }}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
          mode === "url" ? "bg-[#E63946]/20 text-[#E63946] ring-1 ring-[#E63946]" : "bg-black/[0.04] text-[#141414b2] hover:bg-black/[0.06]"
        }`}
        data-testid={`${testPrefix}-mode-url`}
      >
        <Link className="w-4 h-4" /> {urlLabel}
      </button>
    </div>
  );

  const QualityBadge = ({ status, passLabel, failLabel, failHint, testPrefix }) => (
    <>
      {status === "passed" && (
        <div className="mt-4 flex items-center gap-2 text-green-400 bg-green-500/10 border border-green-500/30 rounded-lg px-4 py-3" data-testid={`${testPrefix}-check-passed`}>
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <span className="text-sm font-medium">{passLabel}</span>
        </div>
      )}
      {status === "failed" && (
        <div className="mt-4 flex items-center gap-2 text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3" data-testid={`${testPrefix}-check-failed`}>
          <ShieldX className="w-5 h-5 shrink-0" />
          <div>
            <span className="text-sm font-medium">{failLabel}</span>
            <p className="text-xs text-red-400/80 mt-0.5">{failHint}</p>
          </div>
        </div>
      )}
    </>
  );

  // ========== LOGO SECTION (shared by both templates) ==========

  const LogoSection = () => (
    <div>
      <label className="block text-sm font-medium mb-3">Logo</label>
      <p className="text-[#141414b2] text-xs mb-3">PNG or SVG with transparent background</p>

      <ModeToggle mode={logoInputMode} setMode={setLogoInputMode} testPrefix="logo" />

      {formData.logo_url ? (
        <div>
          <div className="relative inline-block">
            <div className="bg-[#1a1a2e] rounded-lg border border-black/[0.06] p-3 inline-block" style={{ backgroundImage: "linear-gradient(45deg, #2a2a3e 25%, transparent 25%), linear-gradient(-45deg, #2a2a3e 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2a3e 75%), linear-gradient(-45deg, transparent 75%, #2a2a3e 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px" }}>
              <img src={formData.logo_url} alt="Logo" className="h-20 max-w-[200px] object-contain" />
            </div>
            <button onClick={handleRemoveLogo} className="absolute -top-2 -right-2 w-6 h-6 bg-black/60 backdrop-blur rounded-full flex items-center justify-center hover:bg-red-500 transition-colors" data-testid="remove-logo-btn">
              <X className="w-3 h-3 text-white" />
            </button>
          </div>
          <QualityBadge status={logoStatus} passLabel="Logo verified" failLabel="Logo rejected" failHint="Upload a PNG or SVG logo with a transparent background." testPrefix="logo" />
        </div>
      ) : logoInputMode === "upload" ? (
        <div
          onClick={() => !uploadingLogo && logoInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${uploadingLogo ? "border-[#E63946]/50 cursor-wait" : "border-white/20 cursor-pointer hover:border-[#E63946]/50"}`}
        >
          {uploadingLogo ? (
            <div className="flex flex-col items-center">
              <Loader className="w-8 h-8 text-[#E63946] animate-spin mb-2" />
              <p className="text-white text-sm font-medium">{logoStatus === "checking" ? "Checking logo quality..." : "Uploading..."}</p>
              <p className="text-[#141414b2] text-xs mt-1">AI is verifying this is a valid logo</p>
            </div>
          ) : (
            <>
              <Image className="w-8 h-8 text-[#141414b2] mx-auto mb-2" />
              <p className="text-white text-sm font-medium">Click to upload logo</p>
              <p className="text-[#141414b2] text-xs mt-1">PNG or SVG only (max 5MB)</p>
            </>
          )}
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            type="url"
            value={logoUrlInput}
            onChange={(e) => setLogoUrlInput(e.target.value)}
            placeholder="https://example.com/logo-black.svg"
            className="input-field flex-1"
            data-testid="logo-url-input"
          />
          <button
            onClick={handleLogoUrlSubmit}
            disabled={!logoUrlInput.trim() || validatingLogoUrl}
            className={`btn-primary px-4 shrink-0 ${(!logoUrlInput.trim() || validatingLogoUrl) ? "opacity-50 cursor-not-allowed" : ""}`}
            data-testid="logo-url-submit"
          >
            {validatingLogoUrl ? <Loader className="w-4 h-4 animate-spin" /> : "Check"}
          </button>
        </div>
      )}

      {logoStatus === "failed" && !formData.logo_url && (
        <QualityBadge status="failed" failLabel="Logo rejected" failHint="Upload a PNG or SVG logo with a transparent background." testPrefix="logo" />
      )}

      <input ref={logoInputRef} type="file" accept="image/png,image/svg+xml" onChange={handleLogoFileUpload} className="hidden" data-testid="logo-file-input" />
    </div>
  );

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/templates")} className="p-2 rounded-lg hover:bg-black/[0.06] transition-colors" data-testid="back-btn">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">{template?.name}</h1>
            <p className="text-sm text-[#141414b2]">
              Step {step} of {totalSteps}
              {template?.duration_seconds ? ` · ~${template.duration_seconds}s output${template.duration_locked ? " (fixed)" : ""}` : ""}
              {template?.credits_cost ? ` · ${template.credits_cost.toLocaleString()} credits` : ""}
            </p>
          </div>
        </div>
        <div className="max-w-4xl mx-auto px-6 pb-4">
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${(step / totalSteps) * 100}%` }} />
          </div>
        </div>
      </header>

      <main className="pt-32 pb-32 px-6 max-w-2xl mx-auto">

        {/* ============ STEP 1: Brand Details (Both) ============ */}
        {step === 1 && (
          <div className="animate-fade-up">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-[#E63946]/20 rounded-xl flex items-center justify-center">
                <Type className="w-6 h-6 text-[#E63946]" />
              </div>
              <div>
                <h2 className="text-2xl font-bold">Brand Details</h2>
                <p className="text-[#141414b2]">Tell us about your {isUGCWithProduct ? "product" : "brand"}</p>
              </div>
            </div>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2">Brand Brief *</label>
                <textarea
                  name="brand_brief" value={formData.brand_brief} onChange={handleInputChange}
                  placeholder={isUGCWithProduct ? "Describe your product in 2-4 sentences: what it does, who it's for, and the key benefit or claim..." : "Describe your brand and what the ad should communicate..."}
                  rows={5} className="input-field resize-none" data-testid="brand-brief-input"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">Website URL *</label>
                <input type="url" name="website" value={formData.website} onChange={handleInputChange} placeholder="https://www.brandname.com" className="input-field" data-testid="website-input" />
              </div>
            </div>
          </div>
        )}

        {/* ============ UGC WITH PRODUCT: STEP 2 - Product Image (Upload or URL) ============ */}
        {isUGCWithProduct && step === 2 && (
          <div className="animate-fade-up">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-[#E63946]/20 rounded-xl flex items-center justify-center">
                <Upload className="w-6 h-6 text-[#E63946]" />
              </div>
              <div>
                <h2 className="text-2xl font-bold">Product Image *</h2>
                <p className="text-[#141414b2]">Upload or paste URL — plain background, no props</p>
              </div>
            </div>

            <div className="space-y-6">
              <ModeToggle mode={productInputMode} setMode={setProductInputMode} testPrefix="product" />

              {formData.product_image_url ? (
                <div>
                  <div className="relative">
                    <img src={formData.product_image_url} alt="Product" className="w-full max-w-sm mx-auto rounded-xl border border-black/[0.06]" />
                    <button onClick={handleRemoveProduct} className="absolute top-2 right-2 w-8 h-8 bg-black/60 backdrop-blur rounded-full flex items-center justify-center hover:bg-red-500 transition-colors" data-testid="remove-image-btn">
                      <X className="w-4 h-4 text-white" />
                    </button>
                  </div>
                  <QualityBadge status={uploadStatus} passLabel="Product image verified" failLabel="Image rejected" failHint="Upload a clean product photo on a plain background with no additional props." testPrefix="product" />
                </div>
              ) : productInputMode === "upload" ? (
                <div
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors ${uploading ? "border-[#E63946]/50 cursor-wait" : "border-white/20 cursor-pointer hover:border-[#E63946]/50"}`}
                >
                  {uploading ? (
                    <div className="flex flex-col items-center">
                      <Loader className="w-12 h-12 text-[#E63946] animate-spin mb-4" />
                      <p className="text-white font-medium mb-1">{uploadStatus === "checking" ? "Checking image quality..." : "Uploading..."}</p>
                      <p className="text-[#141414b2] text-sm">AI is verifying this is a product-only image</p>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-12 h-12 text-[#141414b2] mx-auto mb-4" />
                      <p className="text-white font-medium mb-2">Click to upload product image</p>
                      <p className="text-[#141414b2] text-sm">JPG, PNG or WebP (max 10MB)</p>
                      <p className="text-[#141414b2] text-xs mt-2">Product on a plain background — no people, props, or collages</p>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="url" value={productUrlInput} onChange={(e) => setProductUrlInput(e.target.value)}
                    placeholder="https://example.com/product.jpg" className="input-field flex-1" data-testid="product-url-input"
                  />
                  <button
                    onClick={handleProductUrlSubmit}
                    disabled={!productUrlInput.trim() || validatingProductUrl}
                    className={`btn-primary px-4 shrink-0 ${(!productUrlInput.trim() || validatingProductUrl) ? "opacity-50 cursor-not-allowed" : ""}`}
                    data-testid="product-url-submit"
                  >
                    {validatingProductUrl ? <Loader className="w-4 h-4 animate-spin" /> : "Check"}
                  </button>
                </div>
              )}

              {uploadStatus === "failed" && !formData.product_image_url && (
                <QualityBadge status="failed" failLabel="Image rejected" failHint="Upload a clean product photo on a plain background with no additional props." testPrefix="product" />
              )}

              <input ref={fileInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" onChange={handleProductFileUpload} className="hidden" data-testid="file-input" />
            </div>
          </div>
        )}

        {/* ============ LANGUAGE & GENDER STEP ============ */}
        {((isUGCWithProduct && step === 3) || (!isUGCWithProduct && step === 2)) && (
          <div className="animate-fade-up">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-[#E63946]/20 rounded-xl flex items-center justify-center">
                <User className="w-6 h-6 text-[#E63946]" />
              </div>
              <div>
                <h2 className="text-2xl font-bold">{isUGCWithProduct ? "Presenter" : "Language & Voice"}</h2>
                <p className="text-[#141414b2]">{isUGCWithProduct ? "Choose the presenter" : "Choose language and presenter"}</p>
              </div>
            </div>

            <div className="space-y-8">
              {!isUGCWithProduct && (
                <div>
                  <label className="block text-sm font-medium mb-4">Language *</label>
                  <div className="grid grid-cols-2 gap-4">
                    {[{ id: "english", label: "English" }, { id: "hindi", label: "Hindi" }].map((lang) => (
                      <button key={lang.id} onClick={() => setFormData(prev => ({ ...prev, language: lang.id }))}
                        className={`card p-4 text-center transition-all ${formData.language === lang.id ? "ring-2 ring-[#E63946] bg-[#E63946]/10" : "hover:bg-black/[0.04]"}`}
                        data-testid={`language-${lang.id}`}
                      >
                        <span className="font-bold">{lang.label}</span>
                        {formData.language === lang.id && <Check className="w-4 h-4 text-[#E63946] inline ml-2" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-4">Presenter Gender *</label>
                <div className="grid grid-cols-2 gap-4">
                  {[{ id: "female", label: "Female" }, { id: "male", label: "Male" }].map((g) => (
                    <button key={g.id} onClick={() => setFormData(prev => ({ ...prev, gender: g.id }))}
                      className={`card p-4 text-center transition-all ${formData.gender === g.id ? "ring-2 ring-[#E63946] bg-[#E63946]/10" : "hover:bg-black/[0.04]"}`}
                      data-testid={`gender-${g.id}`}
                    >
                      <span className="font-bold">{g.label}</span>
                      {formData.gender === g.id && <Check className="w-4 h-4 text-[#E63946] inline ml-2" />}
                    </button>
                  ))}
                </div>
              </div>

              {!isUGCWithProduct && (
                <div>
                  <label className="block text-sm font-medium mb-2">Endslate Background Color (Optional)</label>
                  <div className="flex items-center gap-4">
                    <input type="color" name="slate_bg_color" value={formData.slate_bg_color || "#C0395A"} onChange={handleInputChange} className="w-16 h-12 rounded-lg cursor-pointer border-0" data-testid="slate-bg-color-input" />
                    <input type="text" value={formData.slate_bg_color} onChange={(e) => setFormData(prev => ({ ...prev, slate_bg_color: e.target.value }))} className="input-field flex-1" placeholder="#C0395A (optional)" />
                  </div>
                </div>
              )}

              {/* Logo — shown on both templates */}
              <LogoSection />
            </div>
          </div>
        )}

        {/* ============ REVIEW STEP ============ */}
        {((isUGCWithProduct && step === 4) || (!isUGCWithProduct && step === 3)) && (
          <div className="animate-fade-up">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-[#E63946]/20 rounded-xl flex items-center justify-center">
                <Check className="w-6 h-6 text-[#E63946]" />
              </div>
              <div>
                <h2 className="text-2xl font-bold">Review & Generate</h2>
                <p className="text-[#141414b2]">Confirm your video settings</p>
              </div>
            </div>

            <div className="card p-6 space-y-4">
              <div>
                <p className="text-sm text-[#141414b2]">Template</p>
                <p className="font-medium">{template?.name}</p>
              </div>
              {(template?.duration_seconds || template?.credits_cost) && (
                <div>
                  <p className="text-sm text-[#141414b2]">Output</p>
                  <p className="font-medium" data-testid="review-output-summary">
                    {template?.duration_seconds ? `~${template.duration_seconds} seconds` : ""}
                    {template?.duration_locked ? " (fixed length)" : ""}
                    {template?.credits_cost ? ` · ${template.credits_cost.toLocaleString()} credits` : ""}
                  </p>
                </div>
              )}
              <div>
                <p className="text-sm text-[#141414b2]">Brand Brief</p>
                <p className="font-medium">{formData.brand_brief}</p>
              </div>
              <div>
                <p className="text-sm text-[#141414b2]">Website</p>
                <p className="font-medium break-all">{formData.website}</p>
              </div>

              {isUGCWithProduct && formData.product_image_url && (
                <div>
                  <p className="text-sm text-[#141414b2] mb-2">Product Image</p>
                  <img src={formData.product_image_url} alt="Product" className="w-32 h-32 object-cover rounded-lg border border-black/[0.06]" />
                </div>
              )}

              {!isUGCWithProduct && (
                <div>
                  <p className="text-sm text-[#141414b2]">Language</p>
                  <p className="font-medium capitalize">{formData.language}</p>
                </div>
              )}
              <div>
                <p className="text-sm text-[#141414b2]">Presenter</p>
                <p className="font-medium capitalize">{formData.gender}</p>
              </div>

              {formData.slate_bg_color && !isUGCWithProduct && (
                <div className="flex items-center gap-3">
                  <p className="text-sm text-[#141414b2]">Endslate Color</p>
                  <div className="w-6 h-6 rounded" style={{ backgroundColor: formData.slate_bg_color }} />
                  <span className="font-medium">{formData.slate_bg_color}</span>
                </div>
              )}

              {formData.logo_url && (
                <div>
                  <p className="text-sm text-[#141414b2] mb-2">Logo</p>
                  <div className="inline-block rounded-lg border border-black/[0.06] p-2" style={{ backgroundImage: "linear-gradient(45deg, #2a2a3e 25%, transparent 25%), linear-gradient(-45deg, #2a2a3e 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2a3e 75%), linear-gradient(-45deg, transparent 75%, #2a2a3e 75%)", backgroundSize: "12px 12px", backgroundPosition: "0 0, 0 6px, 6px -6px, -6px 0px" }}>
                    <img src={formData.logo_url} alt="Logo" className="h-16 max-w-[160px] object-contain" />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="mt-6 p-4 bg-red-500/20 border border-red-500/50 rounded-lg flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
            <p className="text-red-500">{error}</p>
          </div>
        )}
      </main>

      {/* Fixed Bottom Actions */}
      <div className="fixed bottom-0 left-0 right-0 glass border-t border-black/[0.06]">
        <div className="max-w-2xl mx-auto px-6 py-4 flex items-center gap-4">
          {step > 1 && (
            <button onClick={() => setStep(step - 1)} className="btn-secondary" data-testid="prev-step-btn">Back</button>
          )}
          <div className="flex-1" />
          {step < totalSteps ? (
            <button
              onClick={() => setStep(step + 1)}
              disabled={!canProceed() || isUploading}
              className={`btn-primary flex items-center gap-2 ${(!canProceed() || isUploading) ? "opacity-50 cursor-not-allowed" : ""}`}
              data-testid="next-step-btn"
            >
              Continue <ChevronRight className="w-5 h-5" />
            </button>
          ) : (
            <button onClick={handleGenerate} disabled={submitting} className="btn-primary flex items-center gap-2" data-testid="generate-btn">
              {submitting ? (
                <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Generating...</>
              ) : (
                <>Generate Video</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Paywall Modal */}
      {showPaywall && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm" data-testid="paywall-modal">
          <div className="card max-w-md w-full mx-4 p-8 text-center relative animate-fade-up">
            <button
              onClick={() => setShowPaywall(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/[0.06] flex items-center justify-center hover:bg-white/20 transition-colors"
              data-testid="paywall-close"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 bg-[#E63946]/20 rounded-2xl flex items-center justify-center mx-auto mb-5">
              <Lock className="w-8 h-8 text-[#E63946]" />
            </div>

            <h3 className="text-2xl font-bold mb-2">
              {!user ? "Sign in to Generate" : "Credits Required"}
            </h3>
            <p className="text-[#141414b2] mb-6">
              {!user
                ? "Create an account or sign in to start generating video ads."
                : "You've used all your credits. Subscribe or buy more to keep creating."}
            </p>

            {!user ? (
              <button
                onClick={login}
                className="btn-primary w-full py-3 text-base mb-3"
                data-testid="paywall-login-btn"
              >
                Sign In with Google
              </button>
            ) : (
              <button
                onClick={() => navigate("/pricing")}
                className="btn-primary w-full py-3 text-base mb-3 flex items-center justify-center gap-2"
                data-testid="paywall-pricing-btn"
              >
                <Sparkles className="w-5 h-5" /> View Plans & Pricing
              </button>
            )}

            <button
              onClick={() => setShowPaywall(false)}
              className="text-[#141414b2] text-sm hover:text-[#141414] transition-colors"
            >
              Maybe later
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
