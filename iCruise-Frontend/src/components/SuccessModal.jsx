import { Dialog } from "@headlessui/react";
import { X } from "lucide-react";
import thumbsup from "../assets/thumbsup.png";

export default function SuccessModal({
  open,
  setOpen,
  title = "Congratulations!",
  message = "Your Cruise Line has been Added successfully.",
  note = "Visit Listings Screen for further Information",
  buttonText = "Go to Listings Screen",
}) {
  return (
    <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">

      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm"></div>

      <div className="fixed inset-0 flex items-center justify-center p-4">

        <Dialog.Panel className="bg-white w-full max-w-[420px] max-h-[90vh] overflow-y-auto rounded-2xl p-6 sm:p-8 relative">


          <button
            onClick={() => setOpen(false)}
            className="absolute right-4 top-4 sm:right-5 sm:top-5 p-2 -m-2 text-red-400 cursor-pointer"
          >
            <X size={18} />
          </button>

          <h2 className="text-2xl text-[#313131] font-semibold mb-2">
            {title}
          </h2>

          <p className="text-[#313131] font-normal mb-6">
            {message}
          </p>


          <div className="flex justify-center mb-6">
            <img src={thumbsup} loading="lazy" className="w-40"/>
          </div>

          <p className="text-sm text-center font-normal mb-6">
            {note}
          </p>

          <button
            onClick={() => setOpen(false)}
            className="bg-[#3869EB] text-white mx-auto block px-6 py-2 rounded-lg"
          >
            {buttonText}
          </button>

        </Dialog.Panel>

      </div>

    </Dialog>
  );
}