import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { 
  ArrowLeft, Download, Trash2, Play, Clock, 
  Video, Filter, AlertTriangle
} from "lucide-react";
import { api } from "../App";

export default function MediaLibrary() {
  const navigate = useNavigate();
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [deleting, setDeleting] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    fetchVideos();
  }, []);

  const fetchVideos = async () => {
    try {
      const response = await api.get("/library");
      setVideos(response.data);
    } catch (error) {
      console.error("Error fetching library:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (generationId) => {
    setDeleting(generationId);
    try {
      await api.delete(`/generations/${generationId}`);
      setVideos(videos.filter(v => v.generation_id !== generationId));
    } catch (error) {
      console.error("Error deleting video:", error);
      alert("Failed to delete video. Please try again.");
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  };

  const handleDownload = (video) => {
    if (video.output_url) {
      const link = document.createElement('a');
      link.href = video.output_url;
      link.download = `thebestcut-${video.generation_id}.mp4`;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const filteredVideos = filter === "all" 
    ? videos 
    : videos.filter(v => v.template_id === filter);

  const templates = [...new Set(videos.map(v => v.template_id))];

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="spinner"></div>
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
            <h1 className="text-xl font-bold">Media Library</h1>
            <p className="text-sm text-[#141414b2]">{videos.length} videos</p>
          </div>
        </div>
      </header>

      <main className="pt-24 pb-10 px-6 max-w-7xl mx-auto">
        {/* Filters */}
        {templates.length > 0 && (
          <div className="flex items-center gap-4 mb-8 overflow-x-auto pb-2">
            <Filter className="w-5 h-5 text-[#141414b2] shrink-0" />
            <button
              onClick={() => setFilter("all")}
              className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
                filter === "all" 
                  ? 'bg-[#E63946] text-white' 
                  : 'bg-[#f2f1ee] text-[#141414b2] hover:bg-black/[0.04]'
              }`}
              data-testid="filter-all"
            >
              All Templates
            </button>
            {templates.map(t => (
              <button
                key={t}
                onClick={() => setFilter(t)}
                className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
                  filter === t 
                    ? 'bg-[#E63946] text-white' 
                    : 'bg-[#f2f1ee] text-[#141414b2] hover:bg-black/[0.04]'
                }`}
                data-testid={`filter-${t}`}
              >
                {t.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </button>
            ))}
          </div>
        )}

        {/* Videos Grid */}
        {filteredVideos.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
            {filteredVideos.map((video, idx) => (
              <div 
                key={video.generation_id}
                className="card overflow-hidden animate-fade-up"
                style={{ animationDelay: `${idx * 0.05}s` }}
                data-testid={`library-video-${video.generation_id}`}
              >
                {/* Thumbnail */}
                <div 
                  className="aspect-[9/16] relative cursor-pointer group"
                  onClick={() => navigate(`/output/${video.generation_id}`)}
                >
                  {video.thumbnail_url ? (
                    <img 
                      src={video.thumbnail_url} 
                      alt="" 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#eae9e5] flex items-center justify-center">
                      <Video className="w-8 h-8 text-[#141414b2]" />
                    </div>
                  )}
                  
                  {/* Play Overlay */}
                  <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-14 h-14 bg-[#E63946] rounded-full flex items-center justify-center">
                      <Play className="w-7 h-7 text-white fill-white ml-1" />
                    </div>
                  </div>

                  {/* Expiry Badge */}
                  {video.days_until_expiry <= 3 && (
                    <div className="absolute top-2 left-2">
                      <span className="badge badge-warning flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {video.days_until_expiry}d left
                      </span>
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="p-4">
                  <p className="font-medium text-sm truncate mb-1">
                    {video.template_id.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-[#141414b2] mb-3">
                    <Clock className="w-3 h-3" />
                    {new Date(video.created_at).toLocaleDateString()}
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDownload(video)}
                      className="flex-1 p-2 bg-[#E63946] rounded-lg hover:bg-[#F0525E] transition-colors flex items-center justify-center"
                      data-testid={`download-${video.generation_id}`}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(video.generation_id)}
                      disabled={deleting === video.generation_id}
                      className="p-2 bg-black/[0.04] rounded-lg hover:bg-red-500/20 hover:text-red-500 transition-colors"
                      data-testid={`delete-${video.generation_id}`}
                    >
                      {deleting === video.generation_id ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-20">
            <Video className="w-16 h-16 text-[#141414b2] mx-auto mb-6" />
            <h2 className="text-2xl font-bold mb-2">No videos yet</h2>
            <p className="text-[#141414b2] mb-8">
              Your generated videos will appear here. They'll be available for 7 days.
            </p>
            <button
              onClick={() => navigate("/templates")}
              className="btn-primary"
              data-testid="create-first-video-btn"
            >
              Create Your First Video
            </button>
          </div>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setConfirmDelete(null)} data-testid="delete-confirm-modal">
          <div className="bg-[#f2f1ee] rounded-xl p-6 max-w-sm mx-4 border border-black/[0.06]" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold mb-2">Delete Video?</h3>
            <p className="text-sm text-[#141414b2] mb-5">Are you sure you want to delete this video? This action cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => handleDelete(confirmDelete)}
                disabled={deleting}
                className="flex-1 py-2.5 bg-[#E63946] text-white rounded-lg font-medium hover:bg-[#F0525E] transition-colors text-sm"
                data-testid="confirm-delete-btn"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 bg-black/[0.04] rounded-lg font-medium hover:bg-black/[0.06] transition-colors text-sm"
                data-testid="cancel-delete-btn"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
