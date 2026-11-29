import { X } from "lucide-react";
import thumbsup from "../../assets/thumbsup.png";

export default function SuccessPage({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-8 w-full max-w-md text-center relative shadow-lg">

        <button
          onClick={onClose}
          className="absolute top-6 right-4 text-gray-400 hover:text-gray-600"
        >
          <X size={20} />
        </button>


        <h2 className="text-xl text-left text-[#313131] font-bold mb-2">Congratulations!</h2>


        <p className="text-[#313131] text-left mb-6">You have Edited rule successfully</p>


       <div className="flex justify-center mb-6">
            <img src={thumbsup} loading="lazy" className="w-40"/>
          </div>

        <p className="text-[#000000]">
          Visit Listing Screen for further Information
        </p>
      </div>
    </div>
  );
}
