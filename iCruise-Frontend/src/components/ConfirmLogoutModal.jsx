import { X, LogOut } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export default function ConfirmLogoutModal({
  isOpen,
  onClose,
  onConfirm,
  loading = false,
  title = "Confirm Logout",
  message = "Are you sure you want to log out of your account? You will need to sign in again to access your dashboard.",
  rememberTitle = "Remember",
  rememberText = "Any unsaved changes will be lost. Make sure to save your work before logging out.",
  cancelText = "Cancel",
  confirmText = "Logout",
  dir,
}) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 sm:p-6" dir={dir}>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={loading ? undefined : onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-logout-title"
            className="relative bg-white rounded-[28px] p-6 sm:p-8 max-w-[420px] w-full shadow-2xl z-10 text-center border border-gray-100"
          >
            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-full hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            {/* Centered Circular Icon Badge */}
            <div className="relative mx-auto mb-5 w-20 h-20 rounded-full bg-[#FFF0F0] flex items-center justify-center">
              <LogOut size={32} className="text-[#FF5555] translate-x-0.5" />
              <div className="absolute top-0 right-0 w-6 h-6 rounded-full bg-white border border-red-200 flex items-center justify-center text-[#FF5555] font-bold text-xs shadow-xs">
                !
              </div>
            </div>

            <h2 id="confirm-logout-title" className="text-xl sm:text-2xl font-bold text-[#1A1A1A] mb-2">
              {title}
            </h2>

            <p className="text-xs sm:text-sm text-gray-500 text-center leading-relaxed mb-6 px-1">
              {message}
            </p>

            {/* Callout box (Remember) */}
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 mb-6 text-start flex gap-3 items-start">
              <div className="w-5 h-5 rounded-full bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0 mt-0.5 font-bold text-xs border border-[#FCD34D]">
                !
              </div>
              <div>
                <p className="text-xs font-bold text-[#92400E] mb-0.5">{rememberTitle}</p>
                <p className="text-xs text-[#B45309] leading-relaxed">{rememberText}</p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-3.5 w-full">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl border border-gray-200 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer text-center disabled:opacity-50"
              >
                {cancelText}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#FF5555] hover:bg-[#EE4444] text-white font-semibold text-sm shadow-md shadow-red-200 transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <LogOut size={16} />
                {confirmText}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
