import { CheckCircle } from "lucide-react";

const SuccessPage = ({ title, message, onClose, onAction, actionLabel }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
    <div
      className="relative w-full max-w-sm rounded-2xl p-8 shadow-2xl text-white text-center"
      style={{ background: "linear-gradient(135deg, #1a3a7c 0%, #1565c0 100%)" }}
    >
      <div className="flex justify-center mb-4">
        <CheckCircle size={52} className="text-green-400" strokeWidth={1.5} />
      </div>
      <h2 className="text-2xl font-bold mb-2">{title || "Success"}</h2>
      <p className="text-blue-200 text-sm mb-8">{message || "Operation completed successfully."}</p>
      <div className="flex flex-col gap-3">
        {onAction && (
          <button
            onClick={onAction}
            className="w-full bg-white text-[#1565c0] font-semibold py-3 rounded-xl hover:bg-blue-50 transition-colors"
          >
            {actionLabel || "Continue"}
          </button>
        )}
        <button
          onClick={onClose}
          className="w-full border border-white/40 text-white text-sm font-medium py-3 rounded-xl hover:bg-white/10 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  </div>
);

export default SuccessPage;
