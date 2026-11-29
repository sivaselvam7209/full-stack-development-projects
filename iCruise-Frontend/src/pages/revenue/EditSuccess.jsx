import { CheckCircle } from "lucide-react";

const EditSuccess = ({ message, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
    <div
      className="relative w-full max-w-sm rounded-2xl p-8 shadow-2xl text-white text-center"
      style={{ background: "linear-gradient(135deg, #1a3a7c 0%, #1565c0 100%)" }}
    >
      <div className="flex justify-center mb-4">
        <CheckCircle size={52} className="text-green-400" strokeWidth={1.5} />
      </div>
      <h2 className="text-2xl font-bold mb-2">Updated Successfully</h2>
      <p className="text-blue-200 text-sm mb-6">{message || "Your changes have been saved."}</p>
      <button
        onClick={onClose}
        className="w-full bg-white text-[#1565c0] font-semibold py-3 rounded-xl hover:bg-blue-50 transition-colors"
      >
        Done
      </button>
    </div>
  </div>
);

export default EditSuccess;
