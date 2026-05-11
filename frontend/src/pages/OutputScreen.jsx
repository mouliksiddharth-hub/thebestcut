import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { 
  ArrowLeft, Download, RefreshCw, Edit, Share2, 
  Play, Pause, Volume2, VolumeX, Maximize
} from "lucide-react";
import { api, useAuth } from "../App";

export default function OutputScreen() {
  const navigate = useNavigate();
  const { generationId } = useParams();
  const { refreshUser } = useAuth();
  const videoRef = useRef(null);
  
  const [generation, setGeneration] = useState(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  useEffect(() => {
    const fetchGeneration = async () => {
      try {
        const response = await api.get(`/generations/${generationId}`);
        setGeneration(response.data);
      } catch (error) {
        console.error("Error fetching generation:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchGeneration();
  }, [generationId]);

  const handlePlayPause = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleMuteToggle = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleDownload = () => {
    if (generation?.output_url) {
      const link = document.createElement('a');
      link.href = generation.output_url;
      link.download = `thebestcut-${generationId}.mp4`;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      const response = await api.post(`/generations/${generationId}/regenerate`);
      await refreshUser();
      navigate(`/generation/${response.data.generation_id}`);
    } catch (error) {
      console.error("Error regenerating:", error);
      alert(error.response?.data?.detail || "Failed to regenerate. Please try again.");
    } finally {
      setRegenerating(false);
    }
  };

  const handleFullscreen = () => {
    if (videoRef.current) {
      if (videoRef.current.requestFullscreen) {
        videoRef.current.requestFullscreen();
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
      </div>
    );
  }

  if (!generation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <p className="text-[#141414b2] mb-4">Video not found</p>
          <button onClick={() => navigate("/dashboard")} className="btn-primary">
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <button 
            onClick={() => navigate("/dashboard")}
            className="p-2 rounded-lg hover:bg-black/[0.06] transition-colors"
            data-testid="back-btn"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Your Video is Ready!</h1>
            <p className="text-sm text-[#141414b2]">
              {generation.template_id.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
            </p>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-10 px-6">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10">
          {/* Video Player */}
          <div className="lg:sticky lg:top-24">
            <div className="card overflow-hidden">
              <div className="aspect-[9/16] relative bg-black">
                <video
                  ref={videoRef}
                  src={generation.output_url}
                  className="w-full h-full object-contain"
                  loop
                  muted={isMuted}
                  playsInline
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  data-testid="output-video"
                />
                
                {/* Video Controls Overlay */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity bg-black/30">
                  <button
                    onClick={handlePlayPause}
                    className="w-20 h-20 bg-white/20 backdrop-blur rounded-full flex items-center justify-center transition-transform hover:scale-110"
                    data-testid="play-pause-btn"
                  >
                    {isPlaying ? (
                      <Pause className="w-10 h-10 text-white fill-white" />
                    ) : (
                      <Play className="w-10 h-10 text-white fill-white ml-1" />
                    )}
                  </button>
                </div>

                {/* Bottom Controls */}
                <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={handleMuteToggle}
                      className="p-2 bg-black/[0.06] backdrop-blur rounded-lg hover:bg-white/20 transition-colors"
                      data-testid="mute-btn"
                    >
                      {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                    </button>
                    <button
                      onClick={handleFullscreen}
                      className="p-2 bg-black/[0.06] backdrop-blur rounded-lg hover:bg-white/20 transition-colors"
                      data-testid="fullscreen-btn"
                    >
                      <Maximize className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Actions & Details */}
          <div className="space-y-6">
            {/* Primary Actions */}
            <div className="card p-6">
              <h2 className="text-xl font-bold mb-4">Download Your Video</h2>
              <p className="text-[#141414b2] mb-6">
                Your 9:16 vertical video is ready for social media. Download it and start getting results!
              </p>
              <button
                onClick={handleDownload}
                className="btn-primary w-full flex items-center justify-center gap-3 text-lg py-4"
                data-testid="download-btn"
              >
                <Download className="w-6 h-6" />
                Download MP4
              </button>
            </div>

            {/* Secondary Actions */}
            <div className="grid grid-cols-2 gap-4">
              <button
                onClick={handleRegenerate}
                disabled={regenerating}
                className="card p-4 flex flex-col items-center gap-2 hover:bg-black/[0.04] transition-colors"
                data-testid="regenerate-btn"
              >
                <RefreshCw className={`w-6 h-6 text-[#E63946] ${regenerating ? 'animate-spin' : ''}`} />
                <span className="font-medium">Regenerate</span>
                <span className="text-xs text-[#141414b2]">Uses 1 credit</span>
              </button>
              <button
                onClick={() => navigate(`/create/${generation.template_id}`)}
                className="card p-4 flex flex-col items-center gap-2 hover:bg-black/[0.04] transition-colors"
                data-testid="edit-inputs-btn"
              >
                <Edit className="w-6 h-6 text-[#E63946]" />
                <span className="font-medium">Edit Inputs</span>
                <span className="text-xs text-[#141414b2]">Start fresh</span>
              </button>
            </div>

            {/* Video Details */}
            <div className="card p-6">
              <h3 className="font-bold mb-4">Video Details</h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#141414b2]">Template</span>
                  <span>{generation.template_id.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#141414b2]">Created</span>
                  <span>{new Date(generation.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#141414b2]">Expires</span>
                  <span>{new Date(generation.expires_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#141414b2]">Format</span>
                  <span>9:16 Vertical MP4</span>
                </div>
              </div>
            </div>

            {/* Expiry Warning */}
            <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
              <p className="text-yellow-500 text-sm">
                <strong>Note:</strong> This video will expire in 7 days. Make sure to download it before then!
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
