import React, {useEffect} from "react";
import { RiHourglassLine } from "react-icons/ri";
import { FaRegCheckCircle, FaRegCheckSquare } from "react-icons/fa";
import { LuMapPinned } from "react-icons/lu";

export default function RefundStatus({ isOpen, onClose, openSuccessModal }) {
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        onClose();
        openSuccessModal();
      }, 2000);

      return () => clearTimeout(timer);
    }
  }, [isOpen]);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">

      <div className="bg-white w-full max-w-[800px] max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-8 shadow-lg">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-lg font-semibold text-[#111827]">
            Refund Status
          </h2>

        </div>
        <div>
          <h3 className=" font-semibold mb-4 text-[#111827]">
            Timeline
          </h3>
          <div className="space-y-4">
              <div className="flex items-center text-[#277EFF] ms-6 gap-3">
               <FaRegCheckSquare  className="w-4 h-4" />
                <span className="text-[#000000] text-base">
                 Refund Initiated
                </span>
              </div>
              <div className="flex items-center text-[#277EFF] ms-6 gap-3">
               <LuMapPinned className="w-4 h-4" />
                <span className="text-[#000000] text-base">
                Refund Approved
                </span>
              </div>
              <div className="flex items-center ms-6 text-[#277EFF] gap-3">
               <FaRegCheckCircle  className="w-4 h-4" />
                <span className="text-[#000000] text-base">
                Refund Processing
                </span>
              </div>
          <div className="flex items-center ms-6 gap-3 text-[#277EFF]">
               <FaRegCheckCircle  className="w-4 h-4" />
                <span className="text-[#000000] text-base">
                Completed - (Processing)
                </span>
              </div>
          </div>
        </div>
        <div className="mt-6 flex items-center gap-3">
          <span className="text-[#030229] font-medium">Status:</span>
          <span className="flex items-center gap-2 px-4 py-1 rounded-full bg-[#DBE7FB] text-[#277EFF] text-sm font-medium">
            <RiHourglassLine className="w-4 h-4" />
            Processing
          </span>
        </div>
      </div>
    </div>
  );
}
