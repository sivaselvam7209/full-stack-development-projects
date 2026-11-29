// // import { useEffect, useState } from "react";
// // import { useLocation } from "react-router-dom";
// // import { HiMiniBell, HiMiniFunnel } from "react-icons/hi2";
// // import { Trash2, Plus, X, Search } from "lucide-react";
// // import { AnimatePresence,motion } from "framer-motion";
// // import Sidebar from "@/components/Sidebar";
// // import Topbar from "@/components/Topbar";
// // import CruiseModal from "./AddEditList";
// // import { FaRegEdit } from "react-icons/fa";
// // import DeleteModal from "./DeleteList";
// // import SuccessModal from "@/components/SuccessModal";
// // import { Button } from "@/components/ui/button";
// // import ThumbsUpImg from "@/assets/LoginThumbs.png";
// // import PoppersImg from "../../assets/congrats-login.png";

// // /* ---------------- CELEBRATION ILLUSTRATION ---------------- */
// // const CelebrationThumbsUp = () => (
// //   <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">

// //     {/* Popper image — oversized so it bursts beyond the circle */}
// //     <img
// //       src={PoppersImg}
// //       alt=""
// //       aria-hidden="true"
// //       className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
// //       style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
// //     />

// //     {/* Thumbs up image */}
// //     <motion.img
// //       src={ThumbsUpImg}
// //       alt="Thumbs up"
// //       className="relative z-20 w-20 h-20 object-contain"
// //       initial={{ scale: 0, rotate: -20 }}
// //       animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
// //       transition={{
// //         scale: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
// //         rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
// //         y: { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
// //       }}
// //     />
// //   </div>
// // );

// // /* ---------------- MAIN COMPONENT ---------------- */
// // export default function Listings() {
// //   const location = useLocation();

// //   const [listings, setListings] = useState([]);
// //   const [openModal, setOpenModal] = useState(false);
// //   const [openDelete, setOpenDelete] = useState(false);
// //   const [selectedId, setSelectedId] = useState(null);
// //   const [editData, setEditData] = useState(null);
// //   const [openSidebar, setOpenSidebar] = useState(false);
// //   const [openSuccessModal, setOpenSuccessModal] = useState(false);
// //   const [showLoginSuccess, setShowLoginSuccess] = useState(
// //     () => location.state?.showSuccess === true
// //   );

// //   const deleteCruise = async (id) => {
// //     try {
// //       await fetch(`https://69b0ebc3adac80b427c366be.mockapi.io/listing/${id}`, {
// //         method: "DELETE",
// //       });
// //       setListings((prev) => prev.filter((item) => item.id !== id));
// //     } catch (error) {
// //       console.log(error);
// //     }
// //   };

// //   useEffect(() => {
// //     fetch("https://69b0ebc3adac80b427c366be.mockapi.io/listing")
// //       .then((res) => res.json())
// //       .then((data) => setListings(data))
// //       .catch((err) => console.log(err));
// //   }, []);

// //   return (
// //     <div className="flex min-h-screen bg-gray-50">

// //       {/* Sidebar — desktop */}
// //       <div className="hidden md:block">
// //         <Sidebar />
// //       </div>

// //       {/* Sidebar — mobile overlay */}
// //       {openSidebar && (
// //         <div className="fixed inset-0 z-50 flex">
// //           <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
// //           <div className="relative z-50">
// //             <Sidebar />
// //           </div>
// //         </div>
// //       )}

// //       <div className="flex-1">
// //         <Topbar setOpenSidebar={setOpenSidebar} />

        

// //           <AnimatePresence mode="wait">
// //             {showLoginSuccess && location.pathname === "/dashboard" ? (

// //               /* SUCCESS CARD */
// //               <motion.div
// //                 key="success-card"
// //                 initial={{ opacity: 0, y: -16 }}
// //                 animate={{ opacity: 1, y: 0 }}
// //                 exit={{ opacity: 0, y: -16 }}
// //                 transition={{ duration: 0.35, ease: "easeOut" }}
// //                 className="relative bg-white rounded-2xl shadow-sm p-8 text-center max-w-2xl mx-auto"
// //               >
// //                 {/* Close button */}
// //                 <button
// //                   onClick={() => setShowLoginSuccess(false)}
// //                   className="absolute top-4 right-4 flex items-center justify-center w-8 h-8 rounded-full bg-red-100 hover:bg-red-200 transition-colors"
// //                 >
// //                   <X size={15} className="text-red-500" />
// //                 </button>

// //                 <h2 className="text-2xl font-extrabold text-gray-900 mb-1">
// //                   Congratulations!
// //                 </h2>
// //                 <p className="text-sm text-gray-500 mb-6">
// //                   You have Successfully Logged in.
// //                 </p>

// //                 <CelebrationThumbsUp />

// //                 <p className="text-sm font-medium text-gray-700 mt-6">
// //                   Visit Listings Screen for further Information
// //                 </p>
// //               </motion.div>

// //             ) : (

// //               /* LISTINGS TABLE */
// //               <motion.div
// //                 key="listings-table"
// //                 initial={{ opacity: 0 }}
// //                 animate={{ opacity: 1 }}
// //                 transition={{ duration: 0.25 }}
// //                 className="bg-white rounded-lg p-4 md:p-6"
// //               >
              

// //      <div className="flex items-center justify-between text-[#212832] mb-8">

  
// //   <div className="flex text-sm gap-8 ">
// //     <button className="font-medium text-black cursor-pointer">Active Cruises</button>
// //     <button className="cursor-pointer">Upcoming Sailings</button>
// //     <button className="cursor-pointer">Total Bookings</button>
// //     <button className="cursor-pointer">Revenue</button>
// //   </div>

  
// //   <HiMiniBell size={28} className="text-[#292D32]" />

// // </div>

      
// //       <div className="mb-6">
// //         <h1 className="text-2xl font-semibold">Cruise Listings</h1>
// //         <p className="text-[#8B8B8B]">
// //           Manage and view all available cruise packages
// //         </p>

// //       </div>

      
// //       <div className="flex items-center justify-between bg-[#F8F8F8] p-4 rounded-lg">

// //         <div className="flex items-center px-3 py-2 rounded-lg w-96">
// //           <Search size={18} className="text-gray-400" />
// //           <input
// //             type="text"
// //             placeholder="Search by cruise name, route, ID.."
// //             className="ml-2 text-[#8C94A3] outline-none w-full"
// //           />
// //         </div>

// //         <button className="flex text-[#4B4B4B] items-center gap-2 px-4 py-2 rounded-lg">
// //           <HiMiniFunnel className="text-[#2563EB]" size={18} />
// //           Filters
// //         </button>

// //       </div>
// //   <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
// //                   <h3 className="font-semibold text-lg">All Listings</h3>
// //                   <button
// //                     onClick={() => {
// //                       setEditData(null);
// //                       setOpenModal(true);
// //                     }}
// //                     className="flex cursor-pointer items-center justify-center gap-2 bg-[#2563EB] text-white text-xs sm:text-sm px-4 py-2 rounded-lg"
// //                   >
// //                     <Plus size={16} />
// //                     Add New Cruise
// //                   </button>
// //                 </div>
// //                 <div className="overflow-x-auto">
// //                   <table className="w-full text-sm min-w-[600px]">
// //                     <thead className="text-xs font-semibold">
// //                       <tr>
// //                         <th className="text-left py-3">Cruise Name</th>
// //                         <th className="text-left">Destination</th>
// //                         <th className="text-left">Duration</th>
// //                         <th className="text-left">Status</th>
// //                         <th className="text-left">Actions</th>
// //                       </tr>
// //                     </thead>
// //                     <tbody>
// //                       {listings.map((item) => (
// //                         <tr key={item.id} className="border-b text-xs md:text-sm">
// //                           <td className="py-4">{item.cruiseName}</td>
// //                           <td>{item.Destination}</td>
// //                           <td>{item.Duration} Days</td>
// //                           <td>
// //                             <span
// //                               className={`px-2 py-1 rounded text-xs ${
// //                                 item.Status
// //                                   ? "bg-[#2563EB] text-[#E8E8E8]"
// //                                   : "bg-[#E8E8E8] text-[#3C3C3C]"
// //                               }`}
// //                             >
// //                               {item.Status ? "Active" : "In active"}
// //                             </span>
// //                           </td>
// //                           <td className="flex gap-3 py-4">
// //                             <FaRegEdit
// //                               onClick={() => {
// //                                 setEditData(item);
// //                                 setOpenModal(true);
// //                               }}
// //                               size={16}
// //                               className="text-[#0F172A] cursor-pointer"
// //                             />
// //                             <Trash2
// //                               size={16}
// //                               className="text-red-500 cursor-pointer"
// //                               onClick={() => {
// //                                 setSelectedId(item.id);
// //                                 setOpenDelete(true);
// //                               }}
// //                             />
// //                           </td>
// //                         </tr>
// //                       ))}
// //                     </tbody>
// //                   </table>
// //                 </div>

// //                 <DeleteModal
// //                   open={openDelete}
// //                   setOpen={setOpenDelete}
// //                   onDelete={() => {
// //                     deleteCruise(selectedId);
// //                     setOpenDelete(false);
// //                   }}
// //                 />
// //                 <CruiseModal
// //                   open={openModal}
// //                   setOpen={setOpenModal}
// //                   editData={editData}
// //                   setOpenSuccessModal={setOpenSuccessModal}
// //                 />
// //                 <SuccessModal
// //                   open={openSuccessModal}
// //                   setOpen={setOpenSuccessModal}
// //                 />
// //               </motion.div>
// //             )}
// //           </AnimatePresence>

        
// //       </div>
// //     </div>
// //   );
// // }

// import { useEffect, useState } from "react";
// import { useLocation } from "react-router-dom";
// import { HiMiniBell, HiMiniFunnel } from "react-icons/hi2";
// import { Trash2, Plus, X, Search } from "lucide-react";
// import { motion, AnimatePresence } from "framer-motion";
// import Sidebar from "@/components/Sidebar";
// import Topbar from "@/components/Topbar";
// import CruiseModal from "./AddEditList";
// import { FaRegEdit } from "react-icons/fa";
// import DeleteModal from "./DeleteList";
// import SuccessModal from "@/components/SuccessModal";
// import { Button } from "@/components/ui/button";
// import ThumbsUpImg from "@/assets/LoginThumbs.png";
// import PoppersImg from "../../assets/congrats-login.png";
 
// /* ---------------- CELEBRATION ILLUSTRATION ---------------- */
// const CelebrationThumbsUp = () => (
//   <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">
 
//     {/* Popper image — oversized so it bursts beyond the circle */}
//     <img
//       src={PoppersImg}
//       alt=""
//       aria-hidden="true"
//       className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
//       style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
//     />
 
//     {/* Thumbs up image */}
//     <motion.img
//       src={ThumbsUpImg}
//       alt="Thumbs up"
//       className="relative z-20 w-20 h-20 object-contain"
//       initial={{ scale: 0, rotate: -20 }}
//       animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
//       transition={{
//         scale: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
//         rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
//         y: { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
//       }}
//     />
//   </div>
// );
 
// /* ---------------- MAIN COMPONENT ---------------- */
// export default function Listings() {
//   const location = useLocation();
 
//   const [listings, setListings] = useState([]);
//   const [openModal, setOpenModal] = useState(false);
//   const [openDelete, setOpenDelete] = useState(false);
//   const [selectedId, setSelectedId] = useState(null);
//   const [editData, setEditData] = useState(null);
//   const [openSidebar, setOpenSidebar] = useState(false);
//   const [openSuccessModal, setOpenSuccessModal] = useState(false);
//   const [showLoginSuccess, setShowLoginSuccess] = useState(
//     () => location.state?.showSuccess === true
//   );
 
//   const deleteCruise = async (id) => {
//     try {
//       await fetch(`https://69b0ebc3adac80b427c366be.mockapi.io/listing/${id}`, {
//         method: "DELETE",
//       });
//       setListings((prev) => prev.filter((item) => item.id !== id));
//     } catch (error) {
//       console.log(error);
//     }
//   };
//   useEffect(() => {
//     fetch("https://69b0ebc3adac80b427c366be.mockapi.io/listing")
//       .then((res) => res.json())
//       .then((data) => setListings(data))
//       .catch((err) => console.log(err));
//   }, []);
 
//   return (
//     <div className="flex min-h-screen bg-gray-50">
 
//       {/* Sidebar — desktop */}
//       <div className="hidden md:block">
//         <Sidebar />
//       </div>
 
//       {/* Sidebar — mobile overlay */}
//       {openSidebar && (
//         <div className="fixed inset-0 z-50 flex">
//           <div className="fixed inset-0 bg-black/40" onClick={() => setOpenSidebar(false)} />
//           <div className="relative z-50">
//             <Sidebar />
//           </div>
//         </div>
//       )}
 
//       <div className="flex-1">
//         <Topbar setOpenSidebar={setOpenSidebar} />
 
 
 
//         <AnimatePresence mode="wait">
//           {showLoginSuccess && location.pathname === "/dashboard" ? (
 
//             /* SUCCESS CARD */
//             <motion.div
//               key="success-card"
//               initial={{ opacity: 0, y: -16 }}
//               animate={{ opacity: 1, y: 0 }}
//               exit={{ opacity: 0, y: -16 }}
//               transition={{ duration: 0.35, ease: "easeOut" }}
//               className="relative bg-white rounded-2xl shadow-sm p-8 text-center max-w-2xl mx-auto"
//             >
//               {/* Close button */}
//               <button
//                 onClick={() => setShowLoginSuccess(false)}
//                 className="absolute top-4 right-4 flex items-center justify-center w-8 h-8 rounded-full bg-red-100 hover:bg-red-200 transition-colors"
//               >
//                 <X size={15} className="text-red-500" />
//               </button>
 
//               <h2 className="text-2xl font-extrabold text-gray-900 mb-1">
//                 Congratulations!
//               </h2>
//               <p className="text-sm text-gray-500 mb-6">
//                 You have Successfully Logged in.
//               </p>
 
//               <CelebrationThumbsUp />
 
//               <p className="text-sm font-medium text-gray-700 mt-6">
//                 Visit Listings Screen for further Information
//               </p>
//             </motion.div>
 
//           ) : (
 
//             /* LISTINGS TABLE */
//             <motion.div
//               key="listings-table"
//               initial={{ opacity: 0 }}
//               animate={{ opacity: 1 }}
//               transition={{ duration: 0.25 }}
//               className="bg-white rounded-lg p-4 md:p-6"
//             >
 
 
//               <div className="flex items-center justify-between text-[#212832] mb-8">
 
 
//                 <div className="flex text-sm gap-8 ">
//                   <button className="font-medium text-black cursor-pointer">Active Cruises</button>
//                   <button className="cursor-pointer">Upcoming Sailings</button>
//                   <button className="cursor-pointer">Total Bookings</button>
//                   <button className="cursor-pointer">Revenue</button>
//                 </div>
 
 
//                 <HiMiniBell size={28} className="text-[#292D32]" />
 
//               </div>
 
 
//               <div className="mb-6">
//                 <h1 className="text-2xl font-semibold">Cruise Listings</h1>
//                 <p className="text-[#8B8B8B]">
//                   Manage and view all available cruise packages
//                 </p>
 
//               </div>
 
 
//               <div className="flex items-center justify-between bg-[#F8F8F8] p-4 rounded-lg">
 
//                 <div className="flex items-center px-3 py-2 rounded-lg w-96">
//                   <Search size={18} className="text-gray-400" />
//                   <input
//                     type="text"
//                     placeholder="Search by cruise name, route, ID.."
//                     className="ml-2 text-[#8C94A3] outline-none w-full"
//                   />
//                 </div>
 
//                 <button className="flex text-[#4B4B4B] items-center gap-2 px-4 py-2 rounded-lg">
//                   <HiMiniFunnel className="text-[#2563EB]" size={18} />
//                   Filters
//                 </button>
 
//               </div>
//               <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
//                 <h3 className="font-semibold text-lg">All Listings</h3>
//                 <button
//                   onClick={() => {
//                     setEditData(null);
//                     setOpenModal(true);
//                   }}
//                   className="flex cursor-pointer items-center justify-center gap-2 bg-[#2563EB] text-white text-xs sm:text-sm px-4 py-2 rounded-lg"
//                 >
//                   <Plus size={16} />
//                   Add New Cruise
//                 </button>
//               </div>
//               <div className="overflow-x-auto">
//                 <table className="w-full text-sm min-w-[600px]">
//                   <thead className="text-xs font-semibold">
//                     <tr>
//                       <th className="text-left py-3">Cruise Name</th>
//                       <th className="text-left">Destination</th>
//                       <th className="text-left">Duration</th>
//                       <th className="text-left">Status</th>
//                       <th className="text-left">Actions</th>
//                     </tr>
//                   </thead>
//                   <tbody>
//                     {listings.map((item) => (
//                       <tr key={item.id} className="border-b text-xs md:text-sm">
//                         <td className="py-4">{item.cruiseName}</td>
//                         <td>{item.Destination}</td>
//                         <td>{item.Duration} Days</td>
//                         <td>
//                           <span
//                             className={`px-2 py-1 rounded text-xs ${item.Status
//                                 ? "bg-[#2563EB] text-[#E8E8E8]"
//                                 : "bg-[#E8E8E8] text-[#3C3C3C]"
//                               }`}
//                           >
//                             {item.Status ? "Active" : "In active"}
//                           </span>
//                         </td>
//                         <td className="flex gap-3 py-4">
//                           <FaRegEdit
//                             onClick={() => {
//                               setEditData(item);
//                               setOpenModal(true);
//                             }}
//                             size={16}
//                             className="text-[#0F172A] cursor-pointer"
//                           />
//                           <Trash2
//                             size={16}
//                             className="text-red-500 cursor-pointer"
//                             onClick={() => {
//                               setSelectedId(item.id);
//                               setOpenDelete(true);
//                             }}
//                           />
//                         </td>
//                       </tr>
//                     ))}
//                   </tbody>
//                 </table>
//               </div>
 
//               <DeleteModal
//                 open={openDelete}
//                 setOpen={setOpenDelete}
//                 onDelete={() => {
//                   deleteCruise(selectedId);
//                   setOpenDelete(false);
//                 }}
//               />
//               <CruiseModal
//                 open={openModal}
//                 setOpen={setOpenModal}
//                 editData={editData}
//                 setOpenSuccessModal={setOpenSuccessModal}
//               />
//               <SuccessModal
//                 open={openSuccessModal}
//                 setOpen={setOpenSuccessModal}
//               />
//             </motion.div>
//           )}
//         </AnimatePresence>
 
 
//       </div>
//     </div>
//   );
// }

 
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { HiMiniFunnel } from "react-icons/hi2";
import { Trash2, Plus, X, Share2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import ListingSearch from "@/components/ListingSearch";
import HighlightText from "@/components/HighlightText";
import { matchesListing } from "@/utils/listingSearch";
import CruiseModal from "./AddEditList";
import { FaRegEdit } from "react-icons/fa";
import DeleteModal from "./DeleteList";
import SuccessModal from "@/components/SuccessModal";
import ThumbsUpImg from "@/assets/LoginThumbs.png";
import PoppersImg from "../../assets/congrats-login.png";
import SmartTripPlanner      from "./SmartTripPlanner";
import PriceOverrideModal    from "./PriceOverrideModal";
import RecommendationModal   from "./RecommendationModal";
import DiscountModal         from "./DiscountModal";
import MobileCruiseCard         from "@/components/mobile_screens/MobileCruiseCard";
import SailingDatesCell         from "@/components/SailingDatesCell";
import MobilePricingCard        from "@/components/mobile_screens/MobilePricingCard";
import MobileRecommendationCard from "@/components/mobile_screens/MobileRecommendationCard";
import MobileDiscountCard       from "@/components/mobile_screens/MobileDiscountCard";
import ExternalDistributionModal from "./ExternalDistributionModal";
 
/* ---------------- CELEBRATION ILLUSTRATION ---------------- */
const CelebrationThumbsUp = () => (
  <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">
    <img
      src={PoppersImg}
      alt=""
      aria-hidden="true"
      className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
      style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
    />
 
    <motion.img
      src={ThumbsUpImg}
      alt="Thumbs up"
      className="relative z-20 w-20 h-20 object-contain"
      initial={{ scale: 0, rotate: -20 }}
      animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
      transition={{
        scale: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        y: {
          duration: 1.4,
          repeat: Infinity,
          repeatDelay: 1.5,
          ease: "easeInOut",
          delay: 0.8,
        },
      }}
    />
  </div>
);
 
/* ---------------- MAIN COMPONENT ---------------- */
export default function Listings() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (sessionStorage.getItem("icruise_role") === "partner") {
      navigate("/partner/listing", { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll to a section when arriving from the Topbar search (state.scrollTo)
  useEffect(() => {
    const id = location.state?.scrollTo;
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => clearTimeout(t);
  }, [location.state]);

  const [listings, setListings] = useState([]);
  const [openModal, setOpenModal] = useState(false);
  const [openDelete, setOpenDelete] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editData, setEditData] = useState(null);
  const [openSidebar, setOpenSidebar] = useState(false);
  const [openSuccessModal, setOpenSuccessModal] = useState(false);
  const [showLoginSuccess, setShowLoginSuccess] = useState(
    () => location.state?.showSuccess === true
  );
  const [showSmartTrip, setShowSmartTrip] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // ── Price Override modal ──────────────────────────────────────────────────
  const [openPriceModal, setOpenPriceModal]           = useState(false);
  const [selectedPricingItem, setSelectedPricingItem] = useState(null);
  const [pricingRows, setPricingRows]                 = useState([]);

  // ── Recommendation modal ──────────────────────────────────────────────────
  const [openRecoModal, setOpenRecoModal]         = useState(false);
  const [selectedRecoItem, setSelectedRecoItem]   = useState(null);
  const [recoCruises, setRecoCruises]             = useState([]);

  // ── Discount management ───────────────────────────────────────────────────
  const [discountData, setDiscountData]           = useState([]);
  const [openDiscountModal, setOpenDiscountModal] = useState(false);
  const [selectedDiscount, setSelectedDiscount]   = useState(null);
  // Cruise whose shareable traveler link is being shown (null = popup closed)
  // Cruise whose External Distribution popup is open (share icon)
  const [distributionCruise, setDistributionCruise] = useState(null);

  // Shared by the desktop table row and the mobile card so expiry/status math
  // can't drift between the two views.
  const getDiscountRowInfo = (d) => {
    const today    = new Date(); today.setHours(0, 0, 0, 0);
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const isExpired  = d.end_date   && d.end_date.slice(0, 10)   < todayStr;
    // A discount whose window hasn't opened yet isn't actually giving anyone
    // a discount today — "N Days Remaining" (counted from end_date) would
    // wrongly imply it's already running and about to expire.
    const isUpcoming = d.start_date && d.start_date.slice(0, 10) > todayStr;
    const effectiveActive = !isExpired && !isUpcoming && d.status === "active";

    let daysRemaining = "None";
    if (isUpcoming) {
      const start = new Date(d.start_date); start.setHours(0, 0, 0, 0);
      const diff  = Math.ceil((start - today) / (1000 * 60 * 60 * 24));
      daysRemaining = diff === 1 ? "Starts Tomorrow" : `Starts in ${diff} Days`;
    } else if (d.end_date) {
      const end  = new Date(d.end_date); end.setHours(0, 0, 0, 0);
      const diff = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
      if (diff > 0) daysRemaining = `${diff} Days Remaining`;
      else if (diff === 0) daysRemaining = "Expires Today";
      else daysRemaining = "Expired";
    }

    const discountDisplay = Number(d.discount_amount) > 0
      ? `$${Number(d.discount_amount).toLocaleString()}`
      : `${d.discount ?? 0}%`;

    const daysRemainingClass =
      daysRemaining === "Expired" ? "text-red-500" :
      daysRemaining === "Expires Today" ? "text-orange-400" :
      isUpcoming ? "text-blue-500" : "text-gray-600";

    return { effectiveActive, isUpcoming, daysRemaining, discountDisplay, daysRemainingClass };
  };

  // Shared by the desktop table row and the mobile card so status math can't
  // drift between the two views — same approach as getDiscountRowInfo above.
  const getPricingRowInfo = (row) => {
    const today    = new Date(); today.setHours(0, 0, 0, 0);
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const hasOverride = row.has_override && row.override_type && row.override_amount != null;
    const isExpired  = hasOverride && row.end_date   && String(row.end_date).slice(0, 10)   < todayStr;
    // A future-dated override isn't in effect yet — there's nothing to count
    // down from until it actually starts, so show "Upcoming" instead of a
    // day countdown (and instead of "None", which would hide it entirely).
    const isUpcoming = hasOverride && row.start_date && String(row.start_date).slice(0, 10) > todayStr;
    const isLive     = hasOverride && !isExpired; // active or upcoming — still worth showing

    let daysRemaining = "None";
    if (isUpcoming) {
      daysRemaining = "Upcoming";
    } else if (isLive && row.end_date) {
      const end  = new Date(row.end_date); end.setHours(0, 0, 0, 0);
      const diff = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
      daysRemaining = diff > 0 ? `${diff} Days` : "Expires Today";
    }

    const sign = row.override_type === "increase" ? "+" : "-";
    const overrideDisplay = isLive ? `$${Number(row.override_amount).toLocaleString()}${sign}` : "None";
    const overrideColor   = !isLive ? "text-gray-400" : row.override_type === "increase" ? "text-green-600" : "text-red-500";

    const afterAmount = isLive
      ? Math.max(0, Number(row.base_price || 0) + (row.override_type === "increase" ? Number(row.override_amount) : -Number(row.override_amount)))
      : null;
    const afterOverrideDisplay = afterAmount != null ? `$${afterAmount.toLocaleString()}` : "None";

    const daysRemainingClass = isUpcoming ? "text-blue-500" : daysRemaining === "Expires Today" ? "text-orange-400" : "text-gray-600";

    return { isLive, isUpcoming, daysRemaining, daysRemainingClass, overrideDisplay, overrideColor, afterOverrideDisplay };
  };


  const loadDiscounts = async () => {
    try {
      const res  = await fetch(`${import.meta.env.VITE_API_BASE_URL}/discount/get_all`, { credentials: "include" });
      const data = await res.json();
      setDiscountData(Array.isArray(data) ? data : []);
    } catch {
      setDiscountData([]);
    }
  };

  const fetchCruises = useCallback(async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/cruises`, {
        method: "GET",
        credentials: "include",
      });

      const data = await res.json();
      console.log("cruise list:", data);

      if (res.status === 401) {
        alert("Session expired. Please log in again.");
        window.location.href = "/admin-partner-login";
        return;
      }

      if (!res.ok) {
        alert(data.detail || "Failed to fetch cruises");
        return;
      }

      setListings(Array.isArray(data) ? data : []);
    } catch (error) {
      console.log(error);
      alert("Server error while fetching cruises");
    }
  }, []);
 
  const handleEdit = async (id) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/cruises/${id}`, {
        method: "GET",
        credentials: "include",
      });
 
      const data = await res.json();
      console.log("single cruise:", data);

      if (res.status === 401) {
        alert("Session expired. Please log in again.");
        window.location.href = "/admin-partner-login";
        return;
      }

      if (!res.ok) {
        alert(data.detail || "Failed to fetch cruise details");
        return;
      }
 
      setEditData(data);
      setOpenModal(true);
    } catch (error) {
      console.log(error);
      alert("Server error while fetching cruise details");
    }
  };
 
  const deleteCruise = async (id) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/cruises/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
 
      const data = await res.json();
      console.log("delete response:", data);

      if (res.status === 401) {
        alert("Session expired. Please log in again.");
        window.location.href = "/admin-partner-login";
        return;
      }

      if (!res.ok) {
        alert(data.detail || "Failed to delete cruise");
        return;
      }
 
      setListings((prev) => prev.filter((item) => item.id !== id));
    } catch (error) {
      console.log(error);
      alert("Server error while deleting cruise");
    }
  };
 

  const loadPricingRows = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/price-overrides`, { credentials: "include" });
      if (!res.ok) return;
      setPricingRows(await res.json());
    } catch (_) {}
  };

  const loadRecoCruises = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/recommendations/cruises/all`, { credentials: "include" });
      if (!res.ok) {
        console.error("[RecoMgmt] HTTP", res.status, await res.text());
        return;
      }
      const json = await res.json();
      setRecoCruises(Array.isArray(json) ? json : []);
    } catch (e) {
      console.error("[RecoMgmt] fetch error:", e);
    }
  };

  useEffect(() => {
    fetchCruises();
    loadPricingRows();
    loadRecoCruises();
    loadDiscounts();
  }, [fetchCruises]);

  const filteredRows = listings.filter((item) => matchesListing(item, searchQuery));

  return (
    <div className="flex min-h-screen bg-gray-50">
      <div className="hidden lg:block">
        <Sidebar />
      </div>
 
      {openSidebar && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setOpenSidebar(false)}
          />
          <div className="relative z-50">
            <Sidebar onClose={() => setOpenSidebar(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <Topbar setOpenSidebar={setOpenSidebar} onLiveNotification={fetchCruises} />

        <AnimatePresence mode="wait">
          {showLoginSuccess && location.pathname === "/dashboard" ? (
            <motion.div
              key="success-card"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="relative bg-white rounded-2xl shadow-sm p-8 text-center max-w-2xl mx-auto"
            >
              <button
                onClick={() => setShowLoginSuccess(false)}
                className="absolute top-4 right-4 flex items-center justify-center w-8 h-8 rounded-full bg-red-100 hover:bg-red-200 transition-colors"
              >
                <X size={15} className="text-red-500" />
              </button>
 
              <h2 className="text-2xl font-extrabold text-gray-900 mb-1">
                Congratulations!
              </h2>
              <p className="text-sm text-gray-500 mb-6">
                You have Successfully Logged in.
              </p>
 
              <CelebrationThumbsUp />
 
              <p className="text-sm font-medium text-gray-700 mt-6">
                Visit Listings Screen for further Information
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="listings-table"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
              className="bg-white rounded-lg p-4 md:p-6"
            >
              <div className="mb-6">
                <h1 className="text-2xl font-semibold">Cruise Listings</h1>
                <p className="text-[#8B8B8B]">
                  Manage and view all available cruise packages
                </p>
              </div>
 
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-[#F8F8F8] p-4 rounded-lg gap-3">
                <ListingSearch items={listings} value={searchQuery} onChange={setSearchQuery} />

                <button className="flex text-[#4B4B4B] items-center gap-2 px-4 py-2 rounded-lg shrink-0 self-start sm:self-auto">
                  <HiMiniFunnel className="text-[#2563EB]" size={18} />
                  Filters
                </button>
              </div>
 
              <div id="sec-listings" className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4 scroll-mt-24">
                <h3 className="font-semibold text-lg">Add / Modify Cruise</h3>
                <button
                  onClick={() => {
                    setEditData(null);
                    setOpenModal(true);
                  }}
                  className="flex cursor-pointer items-center justify-center gap-2 bg-[#2563EB] text-white text-xs sm:text-sm px-4 py-2 rounded-lg"
                >
                  <Plus size={16} />
                  Add New Cruise
                </button>
              </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm min-w-[650px]">
                    <thead className="text-xs font-semibold bg-gray-50">
                      <tr>
                        <th className="text-left px-4 py-3">Cruise Name</th>
                        <th className="text-left px-4 py-3">Starting Point</th>
                        <th className="text-left px-4 py-3">Destination</th>
                        <th className="text-left px-4 py-3">Sailing</th>
                        <th className="text-left px-4 py-3">Base Price</th>
                        <th className="text-left px-4 py-3">Status</th>
                        <th className="text-left px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="text-center py-10 text-gray-400 text-sm">
                            No cruises found.
                          </td>
                        </tr>
                      ) : filteredRows.map((item) => (
                        <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors text-xs md:text-sm">
                          <td className="px-4 py-3 font-medium"><HighlightText text={item.cruiseName} query={searchQuery} /></td>
                          <td className="px-4 py-3 text-gray-600">{item.starting_point ? <HighlightText text={item.starting_point} query={searchQuery} /> : "—"}</td>
                          <td className="px-4 py-3 text-gray-600"><HighlightText text={item.Destination} query={searchQuery} /></td>
                          <td className="px-4 py-3 text-gray-600"><SailingDatesCell item={item} /></td>
                          <td className="px-4 py-3 text-gray-600">
                            {item.base_price ? `$${Number(item.base_price).toLocaleString()}` : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-3 py-1 rounded-md text-xs font-semibold ${
                              String(item.Status).toLowerCase() === "active"
                                ? "bg-[#2563EB] text-white"
                                : "bg-[#E8E8E8] text-[#3C3C3C]"
                            }`}>
                              {String(item.Status).toLowerCase() === "active" ? "Active" : "In active"}
                            </span>
                          </td>
                          <td className="flex gap-3 py-4">
                            <button
                              type="button"
                              onClick={() => setDistributionCruise(item)}
                              title="External distribution"
                              aria-label={`Share ${item.cruiseName} with distribution agencies`}
                              className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 rounded p-1"
                            >
                              <Share2 size={16} className="text-[#0F172A]" />
                            </button>
                            <button
                              tabIndex={0}
                              onClick={() => handleEdit(item.id)}
                              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleEdit(item.id); } }}
                              aria-label={`Edit ${item.cruiseName}`}
                              className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 rounded p-1"
                            >
                              <FaRegEdit size={16} className="text-[#0F172A]" />
                            </button>
                            <button
                              tabIndex={0}
                              onClick={() => { setSelectedId(item.id); setOpenDelete(true); }}
                              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedId(item.id); setOpenDelete(true); } }}
                              aria-label={`Delete ${item.cruiseName}`}
                              className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-400 rounded p-1"
                            >
                              <Trash2 size={16} className="text-red-500" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="block md:hidden">
                  {filteredRows.length === 0 ? (
                    <p className="text-center py-10 text-gray-400 text-sm">No cruises found.</p>
                  ) : (
                    filteredRows.map((item) => (
                      <MobileCruiseCard
                        key={item.id}
                        item={item}
                        onShare={setDistributionCruise}
                        onEdit={handleEdit}
                        highlight={searchQuery}
                        onDelete={(id) => { setSelectedId(id); setOpenDelete(true); }}
                      />
                    ))
                  )}
                </div>

              {/* Smart Trip Planner */}
              {showSmartTrip && (
                <div className="mt-6">
                  <SmartTripPlanner onClose={() => setShowSmartTrip(false)} />
                </div>
              )}

              <DeleteModal
                open={openDelete}
                setOpen={setOpenDelete}
                onDelete={() => {
                  deleteCruise(selectedId);
                  setOpenDelete(false);
                }}
              />

              <CruiseModal
                open={openModal}
                setOpen={setOpenModal}
                editData={editData}
                setOpenSuccessModal={setOpenSuccessModal}
                onSaved={() => { fetchCruises(); loadPricingRows(); loadRecoCruises(); loadDiscounts(); }}
              />

              <ExternalDistributionModal cruise={distributionCruise} onClose={() => setDistributionCruise(null)} />

              <SuccessModal
                open={openSuccessModal}
                setOpen={(val) => { setOpenSuccessModal(val); if (!val) fetchCruises(); }}
              />

              {/* ══ TABLE 2 — Cruise Pricing Management (real API) ══ */}
              <div id="sec-pricing" className="bg-white rounded-xl p-6 border border-gray-100 scroll-mt-24">
                <h3 className="font-semibold text-lg mb-4">Cruise Pricing Management</h3>
                <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
                  <table className="w-full text-sm min-w-[650px]">
                    <thead className="bg-gray-50">
                      <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                        <th className="px-4 py-3">Cruise Name</th>
                        <th className="px-4 py-3">Base Price</th>
                        <th className="px-4 py-3">Override</th>
                        <th className="px-4 py-3">Total Price</th>
                        <th className="px-4 py-3">Days Remaining</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pricingRows.length === 0 ? (
                        <tr><td colSpan={6} className="py-8 text-center text-gray-400 text-sm">No pricing data. Cruises need a base price set first.</td></tr>
                      ) : pricingRows.map(row => {
                        const info = getPricingRowInfo(row);
                        return (
                        <tr key={row.cruise_id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium">{row.cruise_name}</td>
                          <td className="px-4 py-3 text-gray-600">{row.base_price ? `$${Number(row.base_price).toLocaleString()}` : "—"}</td>
                          <td className="px-4 py-3 font-semibold">
                            {info.isLive
                              ? <span className={info.overrideColor}>{info.overrideDisplay}</span>
                              : <span className="text-gray-400">None</span>
                            }
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            {info.isLive
                              ? <span className={info.overrideColor}>{info.afterOverrideDisplay}</span>
                              : <span className="text-gray-400">None</span>
                            }
                          </td>
                          <td className={`px-4 py-3 ${info.daysRemainingClass}`}>{info.daysRemaining}</td>
                          <td className="px-4 py-3 flex items-center gap-3">
                            <button
                              onClick={() => {
                                setSelectedPricingItem({
                                  id: row.cruise_id,
                                  cruiseName: row.cruise_name,
                                  basePrice: row.base_price ? `$${Number(row.base_price).toLocaleString()}` : "—",
                                  overrideType: row.override_type,
                                  overrideAmount: row.override_amount,
                                  startDate: row.start_date,
                                  endDate: row.end_date,
                                });
                                setOpenPriceModal(true);
                              }}
                              className="text-[#0F172A] hover:text-[#2563EB] transition cursor-pointer">
                              <FaRegEdit size={16} />
                            </button>
                            {row.has_override && (
                              <button
                                onClick={async () => {
                                  await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/price-overrides/${row.cruise_id}`, { method: "DELETE", credentials: "include" });
                                  loadPricingRows();
                                }}
                                className="text-red-500 hover:text-red-700 transition">
                                <Trash2 size={16} />
                              </button>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="block md:hidden">
                  {pricingRows.length === 0 ? (
                    <p className="text-center py-8 text-gray-400 text-sm">No pricing data. Cruises need a base price set first.</p>
                  ) : (
                    pricingRows.map(row => {
                      const info = getPricingRowInfo(row);
                      return (
                      <MobilePricingCard
                        key={row.cruise_id}
                        row={row}
                        overrideDisplay={info.overrideDisplay}
                        overrideColor={info.overrideColor}
                        afterOverrideDisplay={info.afterOverrideDisplay}
                        daysRemainingLabel={info.daysRemaining}
                        daysRemainingClass={info.daysRemainingClass}
                        isLive={info.isLive}
                        onEdit={(r) => {
                          setSelectedPricingItem({
                            id: r.cruise_id,
                            cruiseName: r.cruise_name,
                            basePrice: r.base_price ? `$${Number(r.base_price).toLocaleString()}` : "—",
                            overrideType: r.override_type,
                            overrideAmount: r.override_amount,
                            startDate: r.start_date,
                            endDate: r.end_date,
                          });
                          setOpenPriceModal(true);
                        }}
                        onDeleteOverride={async (cruiseId) => {
                          await fetch(`${import.meta.env.VITE_API_BASE_URL}/admin/price-overrides/${cruiseId}`, { method: "DELETE", credentials: "include" });
                          loadPricingRows();
                        }}
                      />
                      );
                    })
                  )}
                </div>
              </div>

              {/* ══ TABLE 3 — Recommendation Management ══ */}
              <div id="sec-recommendations" className="bg-white rounded-xl p-6 border border-gray-100 scroll-mt-24">
                <h3 className="font-semibold text-lg mb-4">Recommendation Management</h3>
                <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
                  <table className="w-full text-sm min-w-[500px]">
                    <thead className="bg-gray-50">
                      <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                        <th className="px-4 py-3">Cruise Name</th>
                        <th className="px-4 py-3">Tags</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recoCruises.length === 0 ? (
                        <tr><td colSpan={4} className="py-8 text-center text-gray-400 text-sm">No cruises found.</td></tr>
                      ) : recoCruises.map(item => {
                        // Combine recommendation tags + active display sections into one tag list
                        const allTags = [
                          ...(item.tags || []),
                          item.show_recommended && "Recommended For You",
                          item.show_similar     && "Similar to Interests",
                          item.show_trending    && "Trending in Budget",
                        ].filter(Boolean);

                        return (
                          <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3 font-medium">{item.cruise_name}</td>
                            <td className="px-4 py-3 text-sm text-gray-600">
                              {allTags.length > 0 ? allTags.join(", ") : <span className="text-gray-400">None</span>}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-3 py-1 rounded-md text-xs font-semibold ${item.status === "active" ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-600"}`}>
                                {item.status === "active" ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => {
                                  setSelectedRecoItem({ ...item, cruiseName: item.cruise_name });
                                  setOpenRecoModal(true);
                                }}
                                className="text-[#0F172A] hover:text-[#2563EB] transition cursor-pointer">
                                <FaRegEdit size={16} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="block md:hidden">
                  {recoCruises.length === 0 ? (
                    <p className="text-center py-8 text-gray-400 text-sm">No cruises found.</p>
                  ) : (
                    recoCruises.map(item => {
                      const tags = [
                        ...(item.tags || []),
                        item.show_recommended && "Recommended For You",
                        item.show_similar     && "Similar to Interests",
                        item.show_trending    && "Trending in Budget",
                      ].filter(Boolean);
                      return (
                        <MobileRecommendationCard
                          key={item.id}
                          item={item}
                          tags={tags}
                          onEdit={(i) => {
                            setSelectedRecoItem({ ...i, cruiseName: i.cruise_name });
                            setOpenRecoModal(true);
                          }}
                        />
                      );
                    })
                  )}
                </div>
              </div>

              {/* ── New modals ── */}
              <PriceOverrideModal
                open={openPriceModal}
                setOpen={setOpenPriceModal}
                item={selectedPricingItem}
                onSaved={loadPricingRows}
              />
              <RecommendationModal
                open={openRecoModal}
                setOpen={setOpenRecoModal}
                item={selectedRecoItem}
                onSaved={(id, data) => {
                  setRecoCruises(prev => prev.map(c =>
                    c.id === id
                      ? {
                          ...c, ...data,
                          tags: [
                            data.tag_featured      && "Featured",
                            data.tag_high_priority && "High Priority",
                            data.tag_promotional   && "Promotional",
                          ].filter(Boolean),
                          status: data.status || c.status,
                        }
                      : c
                  ));
                  fetchCruises();
                }}
              />

              {/* ══ TABLE 4 — Discount Management ══ */}
              <div id="sec-discounts" className="bg-white rounded-xl p-6 border border-gray-100 scroll-mt-24">
                <h3 className="font-semibold text-lg mb-4">Discount Management</h3>
                <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
                  <table className="w-full text-sm min-w-[500px]">
                    <thead>
                      <tr className="bg-[#F8FAFC] text-[#64748B] text-xs uppercase">
                        <th className="px-4 py-3 text-left">Cruise Name</th>
                        <th className="px-4 py-3 text-left">Discount</th>
                        <th className="px-4 py-3 text-left">Days Remaining</th>
                        <th className="px-4 py-3 text-left">Status</th>
                        <th className="px-4 py-3 text-left">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {discountData.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-gray-400 text-sm">
                            No discount entries found.
                          </td>
                        </tr>
                      ) : (
                        discountData.map((d) => {
                          const { effectiveActive, isUpcoming, daysRemaining } = getDiscountRowInfo(d);

                          return (
                          <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3 font-medium text-gray-800">{d.cruise_name || "—"}</td>
                            <td className="px-4 py-3 text-gray-700">
                              {Number(d.discount_amount) > 0
                                ? `$${Number(d.discount_amount).toLocaleString()}`
                                : `${d.discount ?? 0}%`
                              }
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-sm">
                              {daysRemaining === "Expired"
                                ? <span className="text-red-500 font-medium">Expired</span>
                                : daysRemaining === "Expires Today"
                                  ? <span className="text-orange-400 font-medium">Expires Today</span>
                                  : isUpcoming
                                    ? <span className="text-blue-500 font-medium">{daysRemaining}</span>
                                    : <span>{daysRemaining}</span>
                              }
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-3 py-1 rounded-md text-xs font-semibold ${
                                effectiveActive
                                  ? "bg-blue-600 text-white"
                                  : isUpcoming
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-gray-200 text-gray-600"
                              }`}>
                                {effectiveActive ? "Active" : isUpcoming ? "Upcoming" : "Inactive"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => { setSelectedDiscount(d); setOpenDiscountModal(true); }}
                                className="text-[#0F172A] hover:text-[#2563EB] transition cursor-pointer"
                              >
                                <FaRegEdit size={16} />
                              </button>
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="block md:hidden">
                  {discountData.length === 0 ? (
                    <p className="text-center py-8 text-gray-400 text-sm">No discount entries found.</p>
                  ) : (
                    discountData.map((d) => {
                      const { effectiveActive, isUpcoming, daysRemaining, discountDisplay, daysRemainingClass } = getDiscountRowInfo(d);
                      return (
                        <MobileDiscountCard
                          key={d.id}
                          d={d}
                          discountDisplay={discountDisplay}
                          daysRemainingLabel={daysRemaining}
                          daysRemainingClass={daysRemainingClass}
                          isActive={effectiveActive}
                          isUpcoming={isUpcoming}
                          onEdit={(item) => { setSelectedDiscount(item); setOpenDiscountModal(true); }}
                        />
                      );
                    })
                  )}
                </div>
              </div>

              {openDiscountModal && selectedDiscount && (
                <DiscountModal
                  item={selectedDiscount}
                  onClose={() => setOpenDiscountModal(false)}
                  loadDiscounts={loadDiscounts}
                />
              )}

              {/* ══ TABLE 5 — Power BI Analytics Dashboard ══ */}

            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}