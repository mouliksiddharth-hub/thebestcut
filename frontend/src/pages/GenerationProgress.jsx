import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Video, Clock, CheckCircle } from "lucide-react";
import { api } from "../App";

export default function GenerationProgress() {
  const navigate = useNavigate();
  const { generationId } = useParams();
  const [generation, setGeneration] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchGeneration = async () => {
      try {
        const response = await api.get(`/generations/${generationId}`);
        setGeneration(response.data);
        
        // If completed, redirect to output
        if (response.data.status === "completed") {
          navigate(`/output/${generationId}`, { replace: true });
        }
      } catch (error) {
        console.error("Error fetching generation:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchGeneration();
    
    // Poll for updates
    const interval = setInterval(fetchGeneration, 2000);
    return () => clearInterval(interval);
  }, [generationId, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  const getStatusMessage = () => {
    switch (generation?.status) {
      case "queued":
        return "Your video is in the queue...";
      case "processing":
        return "Creating your scroll-stopping video...";
      case "failed":
        return "Something went wrong. Please try again.";
      default:
        return "Processing...";
    }
  };

  const getProgressSteps = () => {
    const progress = generation?.progress || 0;
    return [
      { label: "Analyzing inputs", complete: progress >= 10 },
      { label: "Generating scenes", complete: progress >= 25 },
      { label: "Adding effects", complete: progress >= 50 },
      { label: "Rendering video", complete: progress >= 75 },
      { label: "Finalizing", complete: progress >= 90 }
    ];
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <button 
            onClick={() => navigate("/dashboard")}
            className="p-2 rounded-lg hover:bg-black/[0.06] transition-colors"
            data-testid="back-btn"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Generating Video</h1>
            <p className="text-sm text-[#141414b2]">This usually takes about 2 minutes</p>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-10 px-6 max-w-xl mx-auto">
        <div className="text-center mb-12">
          {/* Animated Video Icon */}
          <div className="w-32 h-32 mx-auto mb-8 relative">
            <div className="absolute inset-0 bg-[#E63946]/20 rounded-3xl animate-pulse" />
            <div className="absolute inset-4 bg-[#E63946]/30 rounded-2xl animate-pulse" style={{ animationDelay: '0.2s' }} />
            <div className="absolute inset-0 flex items-center justify-center">
              <Video className="w-16 h-16 text-[#E63946]" />
            </div>
          </div>

          <h2 className="text-2xl font-bold mb-2">{getStatusMessage()}</h2>
          <p className="text-[#141414b2]">
            You can wait here or come back later. We'll notify you when it's ready.
          </p>
        </div>

        {/* Progress Bar */}
        <div className="card p-6 mb-8">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-[#141414b2]">Progress</span>
            <span className="font-bold text-[#E63946]">{generation?.progress || 0}%</span>
          </div>
          <div className="progress-bar">
            <div 
              className="progress-fill" 
              style={{ width: `${generation?.progress || 0}%` }}
            />
          </div>
        </div>

        {/* Progress Steps */}
        <div className="card p-6">
          <div className="space-y-4">
            {getProgressSteps().map((step, idx) => (
              <div 
                key={idx}
                className={`flex items-center gap-4 ${step.complete ? 'text-white' : 'text-[#141414b2]'}`}
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  step.complete ? 'bg-[#E63946]' : 'bg-[#eae9e5]'
                }`}>
                  {step.complete ? (
                    <CheckCircle className="w-5 h-5 text-white" />
                  ) : (
                    <Clock className="w-4 h-4" />
                  )}
                </div>
                <span className="font-medium">{step.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Failed State */}
        {generation?.status === "failed" && (
          <div className="mt-8 text-center">
            <button
              onClick={() => navigate("/templates")}
              className="btn-primary"
              data-testid="try-again-btn"
            >
              Try Again
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
