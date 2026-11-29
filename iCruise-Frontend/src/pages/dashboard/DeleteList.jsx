// // import { Dialog } from "@headlessui/react";
// // import { X } from "lucide-react";

// // export default function DeleteModal({ open, setOpen, onDelete }) {
// //   return (
// //     <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">

// //       <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />

      
// //       <div className="fixed inset-0 flex items-center justify-center p-4">

// //         <Dialog.Panel className="bg-white w-[420px] rounded-2xl p-8 shadow-xl relative text-center">

          
// //           <button
// //             onClick={() => setOpen(false)}
// //             className="cursor-pointer absolute top-4 right-4 text-gray-400 hover:text-gray-600"
// //           >
// //             <X size={18} />
// //           </button>

         
// //           <div className="flex justify-center mb-4">
// //             <div className="bg-red-600 text-white w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold">
// //               !
// //             </div>
// //           </div>

        
// //           <h2 className="text-lg font-semibold mb-2">
// //             Delete Cruise?
// //           </h2>

        
// //           <p className="text-sm text-gray-500 mb-6">
// //             Are you sure you want to delete the cruise from records?
// //             This action can not be undone.
// //           </p>

        
// //           <div className="flex justify-center gap-4">

// //             <button
// //               onClick={() => setOpen(false)}
// //               className="px-6 py-2 border border-red-400 text-red-500 rounded-lg cursor-pointer hover:bg-red-50"
// //             >
// //               Cancel
// //             </button>

// //             <button
// //               onClick={onDelete}
// //               className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
// //             >
// //               Delete Cruise
// //             </button>

// //           </div>

// //         </Dialog.Panel>
// //       </div>

// //     </Dialog>
// //   );
// // }

// import { Dialog } from "@headlessui/react";
// import { X } from "lucide-react";
 
// export default function DeleteModal({ open, setOpen, onDelete }) {
//   return (
//     <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">
 
//       <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
 
     
//       <div className="fixed inset-0 flex items-center justify-center p-4">
 
//         <Dialog.Panel className="bg-white w-[420px] rounded-2xl p-8 shadow-xl relative text-center">
 
         
//           <button
//             onClick={() => setOpen(false)}
//             className="cursor-pointer absolute top-4 right-4 text-gray-400 hover:text-gray-600"
//           >
//             <X size={18} />
//           </button>
 
         
//           <div className="flex justify-center mb-4">
//             <div className="bg-red-600 text-white w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold">
//               !
//             </div>
//           </div>
 
       
//           <h2 className="text-lg font-semibold mb-2">
//             Delete Cruise?
//           </h2>
 
       
//           <p className="text-sm text-gray-500 mb-6">
//             Are you sure you want to delete the cruise from records?
//             This action can not be undone.
//           </p>
 
       
//           <div className="flex justify-center gap-4">
 
//             <button
//               onClick={() => setOpen(false)}
//               className="px-6 py-2 border border-red-400 text-red-500 rounded-lg cursor-pointer hover:bg-red-50"
//             >
//               Cancel
//             </button>
 
//             <button
//               onClick={onDelete}
//               className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
//             >
//               Delete Cruise
//             </button>
 
//           </div>
 
//         </Dialog.Panel>
//       </div>
 
//     </Dialog>
//   );
// }


import { Dialog } from "@headlessui/react";
import { X } from "lucide-react";
 
export default function DeleteModal({
  open,
  setOpen,
  onDelete,
  isPartner = false,
  title,
  description,
  buttonText,
}) {
  // Optional overrides; with none passed this renders exactly the original
  // "Delete Cruise?" dialog, so existing callers are unaffected.
  const modalTitle = title || (isPartner ? "Delete Partner?" : "Delete Cruise?");
  const modalDesc =
    description ||
    (isPartner
      ? "Are you sure you want to delete the partner from records? This action can not be undone."
      : "Are you sure you want to delete the cruise from records? This action can not be undone.");
  const modalBtn = buttonText || (isPartner ? "Delete Partner" : "Delete Cruise");

  return (
    <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">
 
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
 
     
      <div className="fixed inset-0 flex items-center justify-center p-4">
 
        <Dialog.Panel className="bg-white w-full max-w-[420px] rounded-2xl p-6 sm:p-8 shadow-xl relative text-center max-h-[90vh] overflow-y-auto">


          <button
            onClick={() => setOpen(false)}
            className="cursor-pointer absolute top-4 right-4 text-gray-400 hover:text-gray-600"
          >
            <X size={18} />
          </button>


          <div className="flex justify-center mb-4">
            <div className="bg-red-600 text-white w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold">
              !
            </div>
          </div>


          <h2 className="text-lg font-semibold mb-2">
            {modalTitle}
          </h2>


          <p className="text-sm text-gray-500 mb-6">
            {modalDesc}
          </p>


          <div className="flex flex-col sm:flex-row justify-center gap-3 sm:gap-4">

            <button
              onClick={() => setOpen(false)}
              className="px-6 py-2 border border-red-400 text-red-500 rounded-lg cursor-pointer hover:bg-red-50"
            >
              Cancel
            </button>

            <button
              onClick={onDelete}
              className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
            >
              {modalBtn}
            </button>

          </div>

        </Dialog.Panel>
      </div>

    </Dialog>
  );
}
 
 