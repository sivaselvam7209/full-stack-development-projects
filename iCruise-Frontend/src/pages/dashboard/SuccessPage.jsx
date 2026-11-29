import { X } from "lucide-react";
import thumbsup from "../../assets/thumbsup.png";
import closeIcon from "../../assets/close-login.png"

export default function SuccessPage({ open, onClose, title, message }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-8 w-full max-w-md text-center relative shadow-lg">

<img src={closeIcon} onClick={onClose} 
          className="absolute top-6 right-4 cursor-pointer text-red-400"
        />

        
        <h2 className="text-xl text-left text-[#313131] font-bold mb-2">{title}</h2>

        
        <p className="text-[#313131] text-left mb-6">{message}</p>


       <div className="flex justify-center mb-6">
            <img src={thumbsup} className="w-40"/>
          </div>

        <p className="text-[#000000]">
          Visit Smart trip planner for further Information
        </p>
      </div>
    </div>
  );
}