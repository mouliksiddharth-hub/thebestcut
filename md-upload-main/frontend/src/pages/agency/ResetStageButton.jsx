import { useState } from "react";
import { RotateCcw, AlertCircle, Trash2, Loader } from "lucide-react";

export default function ResetStageButton({ projectId, stage, onReset }) {
  const [showConfirm, setShowConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const API = process.env.REACT_APP_BACKEND_URL;

  const doReset = async () => {
    setResetting(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/stages/${stage}/reset`, {
        method: "DELETE", credentials: "include"
      });
      if (res.ok) {
        setShowConfirm(false);
        onReset();
      }
    } catch (err) { console.error(err); }
    finally { setResetting(false); }
  };

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        className="flex items-center gap-1.5 text-xs text-[#141414b2] hover:text-[#E63946] transition-colors"
        data-testid={`reset-stage-${stage}`}
      >
        <RotateCcw className="w-3.5 h-3.5" /> Reset Stage
      </button>

      {showConfirm && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setShowConfirm(false)}>
          <div className="bg-white border border-[#E63946]/30 rounded-xl p-6 max-w-sm mx-4 shadow-2xl" onClick={e => e.stopPropagation()} data-testid="reset-confirm-dialog">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-[#E63946]/15 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="w-5 h-5 text-[#E63946]" />
              </div>
              <div>
                <h3 className="font-bold text-white text-sm">Reset {stage.charAt(0).toUpperCase() + stage.slice(1)} Stage?</h3>
                <p className="text-xs text-[#141414b2] mt-0.5">This will permanently delete all data</p>
              </div>
            </div>
            <div className="bg-[#E63946]/10 border border-[#E63946]/20 rounded-lg p-3 mb-5">
              <p className="text-xs text-[#E63946] font-medium leading-relaxed">
                All uploads, AI-generated content, comments, and approval status for this stage will be permanently removed. This action cannot be undone.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowConfirm(false)}
                className="flex-1 text-sm py-2 rounded-lg bg-black/[0.04] text-[#ccc] hover:bg-black/[0.06] transition-colors font-medium"
                data-testid="reset-cancel"
              >
                Cancel
              </button>
              <button
                onClick={doReset}
                disabled={resetting}
                className="flex-1 text-sm py-2 rounded-lg bg-[#E63946] text-white hover:bg-[#E63946]/80 transition-colors font-medium disabled:opacity-50 flex items-center justify-center gap-1.5"
                data-testid="reset-confirm"
              >
                {resetting ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                {resetting ? "Resetting..." : "Delete Everything"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
