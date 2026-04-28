import { useNavigate, useLocation } from "react-router-dom";
import { CheckCircle, AlertCircle } from "lucide-react";
import { useAuth } from "../App";
import { useEffect } from "react";

export default function PaymentSuccess() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useAuth();
  
  const message = location.state?.message || "Your credits have been added!";
  const credits = location.state?.credits || 0;
  const success = credits > 0 || location.state?.message;

  useEffect(() => {
    if (success) refreshUser();
  }, [success, refreshUser]);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center">
        {success ? (
          <div className="animate-fade-up">
            <div className="w-20 h-20 mx-auto mb-6 bg-green-500/20 rounded-full flex items-center justify-center">
              <CheckCircle className="w-12 h-12 text-green-500" />
            </div>
            <h1 className="text-3xl font-bold mb-2">Payment Successful!</h1>
            <p className="text-[#141414b2] mb-2">{message}</p>
            {credits > 0 && (
              <p className="text-lg text-white font-semibold mb-8">+{credits.toLocaleString()} credits added</p>
            )}
            <button
              onClick={() => navigate("/dashboard")}
              className="btn-primary"
              data-testid="go-to-dashboard-btn"
            >
              Go to Dashboard
            </button>
          </div>
        ) : (
          <div className="animate-fade-up">
            <div className="w-20 h-20 mx-auto mb-6 bg-red-500/20 rounded-full flex items-center justify-center">
              <AlertCircle className="w-12 h-12 text-red-500" />
            </div>
            <h1 className="text-3xl font-bold mb-2">Payment Issue</h1>
            <p className="text-[#141414b2] mb-8">
              We couldn't confirm your payment. If you were charged, please contact support@thebestcut.com.
            </p>
            <div className="flex flex-col gap-4">
              <button onClick={() => navigate("/pricing")} className="btn-primary" data-testid="try-again-btn">
                Try Again
              </button>
              <button onClick={() => navigate("/dashboard")} className="btn-secondary" data-testid="back-to-dashboard-btn">
                Back to Dashboard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
