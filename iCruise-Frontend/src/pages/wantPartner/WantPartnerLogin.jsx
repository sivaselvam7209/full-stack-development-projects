// import { useState, useEffect } from "react";
// import { useNavigate } from "react-router-dom";

// import closeLoginImg from "../../assets/close-login.png";
// import congratsLoginImg from "../../assets/congrats-login.png";
import { COUNTRY_PHONE_CODE } from "../../utils/phoneCountries";

// export default function WantPartnerLoginWithModal() {
//   const [openModal, setOpenModal] = useState(false);
//   const navigate = useNavigate();
//   // add this  state
//   const [error, setError] = useState("");
//   const [formData, setFormData] = useState({
//   agencyName: "",
//   agencyAddress: "",
//   ownerLastName: "",
//   state: "",
//   postCode: "",
//   agencyEmail: "",
//   ownerFirstName: "",
//   ownerEmail: "",
//   country: "",
//   phone: "",
//   region: "",
// });
//   // Optional: prevent background scroll when modal is open
//   useEffect(() => {
//     document.body.style.overflow = openModal ? "hidden" : "auto";
//   }, [openModal]);

//   const handleChange = (e) => {
//   const { name, value } = e.target;
//   setFormData({ ...formData, [name]: value });
// };

//     const goHome = () => {
//     document.body.style.overflow = "auto"; // remove any scroll lock
//     setOpenModal(false);                   // close modal
//     navigate("/");                         // go to home
//     window.scrollTo({ top: 0, behavior: "smooth" }); // scroll to top
//   };

//   const handleSubmit=async ()=>{
//     try{
//       setError("");
//       const payload={ region_name: formData.region,

//       agency_name: formData.agencyName,
//       agency_email: formData.agencyEmail,
//       agency_address: formData.agencyAddress,

//       owner_first_name: formData.ownerFirstName,
//       owner_last_name: formData.ownerLastName,
//       owner_email: formData.ownerEmail,

//       state: formData.state,
//       country: formData.country,
//       post_code: formData.postCode,
//       phone: formData.phone,

//       // confirmation_accepted: "pending"
//     }
//     const response=await fetch("http://127.0.0.1:8000/vendor/partner-agency/request",{
//       method:"POST",
//       headers:{"Content-Type": "application/json",},
//       body:JSON.stringify(payload),
//     });
//     const data = await response.json();
//     if (response.ok){
//       // errData.detail || errData.message || "Submission failed";  last updated this
//        setOpenModal(true); 
//     }
//     else{
//       alert("Submission failed. Please check your details and try again.");
//     }
//     }
//     catch (error) {
//     console.error(error);
//     alert("Server not responding. Please try again later.");
//   }
//   };

//   return (
//     <>
//       {/* Main Form Section */}
//       <section className={`w-full bg-[#FFFFFF] px-12 pt-6 pb-12 md:px-24 md:pt-6 md:pb-16 ${openModal ? "pointer-events-none" : ""}`}>

//         {/* Title */}
//         <h2 className="text-xl md:text-2xl font-semibold mb-2 text-[#000000]">
//           Become a Partner
//         </h2>

//         <p className="text-sm text-[#030229] mb-6">
//           Please select in which region your agency is based
//         </p>

//         {/* Radio Buttons */}
//         <div className="flex gap-6 mb-8">
//           <label className="flex items-center gap-2 text-sm text-[#000000] cursor-pointer">
//             <input
//               type="radio"
//               name="region"
//               value="dubai"
//               onChange={handleChange}
//               className="w-4 h-4 border-2 border-[#2563EB] text-[#2563EB] rounded-full focus:outline-[#2563EB]"
//               style={{ accentColor: "#2563EB" }}
//             />
//             Dubai
//           </label>

//           <label className="flex items-center gap-2 text-sm text-[#000000] cursor-pointer">
//             <input
//               type="radio"
//               name="region"
//               value="miami"
//               onChange={handleChange}
//               className="w-4 h-4 border-2 border-[#2563EB] text-[#2563EB] rounded-full focus:outline-[#2563EB]"
//               style={{ accentColor: "#2563EB" }}
//             />
//             Miami
//           </label>
//         </div>  

//         {/* Form */}
//         <div className="grid md:grid-cols-2 gap-6">

//           {/* LEFT SIDE */}
//           <div className="space-y-4">

//             <div>
//               <label className="text-sm text-[#030229]">Agency Name</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="agencyName"
//                 value={formData.agencyName}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Agency Address</label>
//               <input
//                 type="text"
//                 name="agencyAddress"
//                 value={formData.agencyAddress}
//                 onChange={handleChange}
//                 placeholder="Kumar"
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Owner Last Name</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="ownerLastName"
//                 value={formData.ownerLastName}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">State</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="state"
//                 value={formData.state}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Post Code</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="postCode"
//                 value={formData.postCode}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//           </div>

//           {/* RIGHT SIDE */}
//           <div className="space-y-4">

//             <div>
//               <label className="text-sm text-[#030229]">Agency Email</label>
//               <input
//                 type="email"
//                 placeholder="Kumar"
//                 name="agencyEmail"
//                 value={formData.agencyEmail}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Owner First Name</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="ownerFirstName"
//                 value={formData.ownerFirstName}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Owner Email</label>
//               <input
//                 type="email"
//                 placeholder="Kumar"
//                 name="ownerEmail"
//                 value={formData.ownerEmail}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Country</label>
//               <select className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               name="country"
//               value={formData.country}
//               onChange={handleChange}>
                
//                 <option>Egypt</option>
//                 <option>UAE</option>
//                 <option>USA</option>
//               </select>
//             </div>

//             <div>
//               <label className="text-sm text-[#030229]">Phone</label>
//               <input
//                 type="text"
//                 placeholder="Kumar"
//                 name="phone"
//                 value={formData.phone}
//                 onChange={handleChange}
//                 className="w-full mt-1 border border-gray-200 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
//               />
//             </div>

//           </div>

//         </div>

//         {/* Checkbox */}
//         <div className="flex items-start gap-2 mt-6">
//           <input type="checkbox" className="mt-1 accent-blue-600" />
//           <p className="text-sm text-[#030229]">
//             I hereby confirm my registration as an iCruise Partner Agency.
//           </p>
//         </div>

//         {/* Buttons */}
//         <div className="flex flex-col sm:flex-row justify-end gap-4 mt-8 font-bold">

//           <button className="w-full sm:w-auto px-6 py-2 rounded-lg border-2 border-[#2563EB]  text-[#2563EB] hover:bg-blue-50 transition">
//             Cancel
//           </button>
//            {/* Error Message
//            {error && (
//            <p className="text-red-500 text-sm mt-4">
//            {error}
//            </p>
//             )} */}
//           <button
//             onClick={handleSubmit}
//             className="w-full sm:w-auto px-10 md:px-20 lg:px-36 py-2 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white hover:opacity-90 transition"
//           >
//             Submit Details
//           </button>

//         </div>

//       </section>

//       {/* Modal Overlay */}
//       {openModal && (
//         <div className="fixed inset-0 flex items-center justify-center bg-black/60 z-50 p-4">

//           <div className="bg-white w-full max-w-md rounded-3xl p-6 md:p-8 relative text-center shadow-xl">

//            {/* Close Button */}
//             <button
//               onClick={() => setOpenModal(false)}
//               className="absolute top-8 right-5 hover:opacity-80"
//               aria-label="Close Modal"
//             >
//               <img
//                 src={closeLoginImg}
//                 alt="Close"
//                 className="w-6 h-6" // adjust size as needed
//               />
//             </button>

//             {/* Content */}
//             <h2 className="text-2xl md:text-3xl font-semibold mb-2 text-left">
//               Congratulations!
//             </h2>

//             <p className="text-[#313131] mb-6 text-sm md:text-base text-left">
//               Your Request is submitted. Admin will look into it and reach you via email.
//             </p>

//             <div className="w-28 h-28 md:w-32 md:h-32 rounded-full flex items-center justify-center mx-auto mb-3 select-none">
//               <img src={congratsLoginImg} alt="Congratulations" className="w-16 h-16 md:w-[300px] md:h-[110px]" />
//             </div>

//             <p className="font-semibold mb-6 mt-6">
//               Thank you for Choosing iCruise
//             </p>

//             <button
//               onClick={goHome}
//               className="w-full md:w-auto px-20 py-3 rounded-lg bg-[#3869EB] text-white hover:bg-[#3869EB] transition"
//             >
//               Go to Home
//             </button>

//           </div>
//         </div>
//       )}
//     </>
//   );
// }


import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

import closeLoginImg from "../../assets/close-login.png";
import congratsLoginImg from "../../assets/congrats-login.png";

// Country code → expected local digit count (same map as signup)
const CC_DIGITS = {
  "1":10,"7":10,"20":10,"27":9,"30":10,"31":9,"32":9,"33":9,"34":9,
  "36":9,"39":10,"40":10,"41":9,"43":10,"44":10,"45":8,"46":9,"47":8,
  "48":9,"49":11,"51":9,"52":10,"54":10,"55":11,"56":9,"57":10,"58":10,
  "60":9,"61":9,"62":10,"63":10,"64":9,"65":8,"66":9,"81":10,"82":10,
  "84":9,"86":11,"90":10,"91":10,"92":10,"93":9,"94":9,"95":9,"98":10,
  "212":9,"213":9,"216":8,"218":9,"234":10,"249":9,"251":9,"254":9,
  "255":9,"256":9,"260":9,"263":9,"351":9,"352":9,"353":9,"355":9,
  "356":8,"357":8,"358":9,"359":9,"370":8,"371":8,"372":7,"380":9,
  "381":9,"385":9,"386":8,"387":8,"420":9,"421":9,"880":10,"886":9,
  "960":7,"961":8,"962":9,"963":9,"964":10,"965":8,"966":9,"967":9,
  "968":8,"970":9,"971":9,"972":9,"973":8,"974":8,"977":10,"994":9,
  "995":9,"996":9,"998":9,
};

// Fallback country list (used only if the DB API is unreachable)
const WORLD_COUNTRIES_FALLBACK = [
  "Afghanistan","Albania","Algeria","Andorra","Angola","Antigua and Barbuda",
  "Argentina","Armenia","Australia","Austria","Azerbaijan","Bahamas","Bahrain",
  "Bangladesh","Barbados","Belarus","Belgium","Belize","Benin","Bhutan","Bolivia",
  "Bosnia and Herzegovina","Botswana","Brazil","Brunei","Bulgaria","Burkina Faso",
  "Burundi","Cabo Verde","Cambodia","Cameroon","Canada","Central African Republic",
  "Chad","Chile","China","Colombia","Comoros","Congo","Costa Rica","Croatia","Cuba",
  "Cyprus","Czech Republic","Denmark","Djibouti","Dominica","Dominican Republic",
  "Ecuador","Egypt","El Salvador","Equatorial Guinea","Eritrea","Estonia","Eswatini",
  "Ethiopia","Fiji","Finland","France","Gabon","Gambia","Georgia","Germany","Ghana",
  "Greece","Grenada","Guatemala","Guinea","Guinea-Bissau","Guyana","Haiti","Honduras",
  "Hungary","Iceland","India","Indonesia","Iran","Iraq","Ireland","Israel","Italy",
  "Jamaica","Japan","Jordan","Kazakhstan","Kenya","Kiribati","Kuwait","Kyrgyzstan",
  "Laos","Latvia","Lebanon","Lesotho","Liberia","Libya","Liechtenstein","Lithuania",
  "Luxembourg","Madagascar","Malawi","Malaysia","Maldives","Mali","Malta",
  "Marshall Islands","Mauritania","Mauritius","Mexico","Micronesia","Moldova",
  "Monaco","Mongolia","Montenegro","Morocco","Mozambique","Myanmar","Namibia","Nauru",
  "Nepal","Netherlands","New Zealand","Nicaragua","Niger","Nigeria","North Korea",
  "North Macedonia","Norway","Oman","Pakistan","Palau","Palestine","Panama",
  "Papua New Guinea","Paraguay","Peru","Philippines","Poland","Portugal","Qatar",
  "Romania","Russia","Rwanda","Saint Kitts and Nevis","Saint Lucia",
  "Saint Vincent and the Grenadines","Samoa","San Marino","Sao Tome and Principe",
  "Saudi Arabia","Senegal","Serbia","Seychelles","Sierra Leone","Singapore",
  "Slovakia","Slovenia","Solomon Islands","Somalia","South Africa","South Korea",
  "South Sudan","Spain","Sri Lanka","Sudan","Suriname","Sweden","Switzerland","Syria",
  "Taiwan","Tajikistan","Tanzania","Thailand","Timor-Leste","Togo","Tonga",
  "Trinidad and Tobago","Tunisia","Turkey","Turkmenistan","Tuvalu","Uganda","Ukraine",
  "United Arab Emirates","United Kingdom","United States","Uruguay","Uzbekistan",
  "Vanuatu","Vatican City","Venezuela","Vietnam","Yemen","Zambia","Zimbabwe",
].sort();

// ── Levenshtein distance for fuzzy state matching ───────────────────────────
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1]
        : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
  return dp[m][n];
}

function findClosestState(input, states) {
  if (!states.length) return null;
  const inp = input.toLowerCase().trim();
  // 1. Exact match
  if (states.includes(inp)) return { name: inp, distance: 0 };
  // 2. Substring match — input is contained in a state name or vice versa
  for (const s of states) {
    if (s.includes(inp) || inp.includes(s)) return { name: s, distance: 1 };
  }
  // 3. Levenshtein fuzzy match — threshold scales with word length
  let best = null, bestDist = Infinity;
  for (const s of states) {
    const d = levenshtein(inp, s);
    if (d < bestDist) { bestDist = d; best = s; }
  }
  const threshold = inp.length <= 4 ? 2 : inp.length <= 7 ? 3 : 4;
  return bestDist <= threshold ? { name: best, distance: bestDist } : null;
}

// ── Centralised state validation logic ──────────────────────────────────────
// Returns { error, warning, suggestion }
// Large lists (>10 states): strict — wrong state = hard error that blocks submit
// Small lists (≤10 states): lenient — API naming may differ, only warn
function checkStateMatch(rawInput, states) {
  if (!states.length) return { error: "", warning: "", suggestion: "" };
  const inp = rawInput.toLowerCase().trim();
  if (states.includes(inp)) return { error: "", warning: "", suggestion: "" };

  const close = findClosestState(inp, states);
  const isSmallList = states.length <= 10;

  if (close && close.distance <= 1) {
    // 1-char typo → hard error + auto-fix button (strict for all list sizes)
    const display = close.name.replace(/\b\w/g, c => c.toUpperCase());
    return { error: `Did you mean "${display}"?`, warning: "", suggestion: close.name };
  }

  if (isSmallList) {
    // ≤10 states → API data may be incomplete/use different language → soft warning only
    const display = close ? close.name.replace(/\b\w/g, c => c.toUpperCase()) : "";
    return {
      error: "",
      warning: close
        ? `"${rawInput}" not found — did you mean "${display}"?`
        : `"${rawInput}" could not be verified for this region. You can still submit.`,
      suggestion: close ? close.name : "",
    };
  }

  // >10 states (India, US, etc.) → strict: reject wrong-country states
  if (close) {
    const display = close.name.replace(/\b\w/g, c => c.toUpperCase());
    return { error: `"${rawInput}" is not valid. Did you mean "${display}"?`, warning: "", suggestion: close.name };
  }
  return {
    error: `"${rawInput}" is not a recognised state/province for this country.`,
    warning: "",
    suggestion: "",
  };
}

// ── Country name → ISO 2-letter code for postcode API ───────────────────────
const COUNTRY_ISO = {
  "Afghanistan":"AF","Albania":"AL","Algeria":"DZ","Argentina":"AR","Armenia":"AM",
  "Australia":"AU","Austria":"AT","Azerbaijan":"AZ","Bahrain":"BH","Bangladesh":"BD",
  "Belgium":"BE","Brazil":"BR","Bulgaria":"BG","Canada":"CA","Chile":"CL","China":"CN",
  "Colombia":"CO","Croatia":"HR","Cyprus":"CY","Czech Republic":"CZ","Denmark":"DK",
  "Ecuador":"EC","Egypt":"EG","Estonia":"EE","Finland":"FI","France":"FR",
  "Germany":"DE","Greece":"GR","Guatemala":"GT","Hungary":"HU","Iceland":"IS",
  "India":"IN","Indonesia":"ID","Iran":"IR","Iraq":"IQ","Ireland":"IE","Israel":"IL",
  "Italy":"IT","Japan":"JP","Jordan":"JO","Kazakhstan":"KZ","Kenya":"KE","Kuwait":"KW",
  "Latvia":"LV","Lebanon":"LB","Lithuania":"LT","Luxembourg":"LU","Malaysia":"MY",
  "Mexico":"MX","Moldova":"MD","Morocco":"MA","Netherlands":"NL","New Zealand":"NZ",
  "Nigeria":"NG","Norway":"NO","Oman":"OM","Pakistan":"PK","Peru":"PE",
  "Philippines":"PH","Poland":"PL","Portugal":"PT","Qatar":"QA","Romania":"RO",
  "Russia":"RU","Saudi Arabia":"SA","Serbia":"RS","Singapore":"SG","Slovakia":"SK",
  "Slovenia":"SI","South Africa":"ZA","South Korea":"KR","Spain":"ES","Sri Lanka":"LK",
  "Sweden":"SE","Switzerland":"CH","Taiwan":"TW","Thailand":"TH","Tunisia":"TN",
  "Turkey":"TR","Ukraine":"UA","United Arab Emirates":"AE","United Kingdom":"GB",
  "United States":"US","Uruguay":"UY","Uzbekistan":"UZ","Venezuela":"VE",
  "Vietnam":"VN","Yemen":"YE","Zimbabwe":"ZW",
};

// Country-specific postal code format rules (local validation — no external API needed)
const POSTCODE_PATTERNS = {
  "IN": { regex: /^\d{6}$/, label: "6 digits (e.g. 638706)" },
  "US": { regex: /^\d{5}(-\d{4})?$/, label: "5 digits (e.g. 12345)" },
  "GB": { regex: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i, label: "e.g. SW1A 1AA" },
  "AU": { regex: /^\d{4}$/, label: "4 digits (e.g. 2000)" },
  "CA": { regex: /^[A-Z]\d[A-Z]\s?\d[A-Z]\d$/i, label: "e.g. K1A 0B1" },
  "DE": { regex: /^\d{5}$/, label: "5 digits (e.g. 10115)" },
  "FR": { regex: /^\d{5}$/, label: "5 digits (e.g. 75001)" },
  "CN": { regex: /^\d{6}$/, label: "6 digits" },
  "JP": { regex: /^\d{3}-?\d{4}$/, label: "7 digits (e.g. 1000001)" },
  "BR": { regex: /^\d{5}-?\d{3}$/, label: "e.g. 01310-100" },
  "EG": { regex: /^\d{5}$/, label: "5 digits (e.g. 11511)" },
  "SA": { regex: /^\d{5}$/, label: "5 digits" },
  "PK": { regex: /^\d{5}$/, label: "5 digits" },
  "BD": { regex: /^\d{4}$/, label: "4 digits" },
  "NL": { regex: /^\d{4}\s?[A-Z]{2}$/i, label: "e.g. 1234 AB" },
  "SE": { regex: /^\d{5}$/, label: "5 digits" },
  "NO": { regex: /^\d{4}$/, label: "4 digits" },
  "DK": { regex: /^\d{4}$/, label: "4 digits" },
  "CH": { regex: /^\d{4}$/, label: "4 digits" },
  "AT": { regex: /^\d{4}$/, label: "4 digits" },
  "BE": { regex: /^\d{4}$/, label: "4 digits" },
  "PL": { regex: /^\d{2}-?\d{3}$/, label: "e.g. 00-001" },
  "PT": { regex: /^\d{4}-?\d{3}$/, label: "e.g. 1000-001" },
  "ES": { regex: /^\d{5}$/, label: "5 digits" },
  "IT": { regex: /^\d{5}$/, label: "5 digits" },
  "RU": { regex: /^\d{6}$/, label: "6 digits" },
  "MX": { regex: /^\d{5}$/, label: "5 digits" },
  "ZA": { regex: /^\d{4}$/, label: "4 digits" },
  "NG": { regex: /^\d{6}$/, label: "6 digits" },
  "KE": { regex: /^\d{5}$/, label: "5 digits" },
  "SG": { regex: /^\d{6}$/, label: "6 digits" },
  "MY": { regex: /^\d{5}$/, label: "5 digits" },
  "TH": { regex: /^\d{5}$/, label: "5 digits" },
  "ID": { regex: /^\d{5}$/, label: "5 digits" },
  "PH": { regex: /^\d{4}$/, label: "4 digits" },
  "VN": { regex: /^\d{6}$/, label: "6 digits" },
  "KR": { regex: /^\d{5}$/, label: "5 digits" },
  "TR": { regex: /^\d{5}$/, label: "5 digits" },
  "UA": { regex: /^\d{5}$/, label: "5 digits" },
  "IR": { regex: /^\d{10}$/, label: "10 digits" },
  "IQ": { regex: /^\d{5}$/, label: "5 digits" },
  "LK": { regex: /^\d{5}$/, label: "5 digits" },
  "NP": { regex: /^\d{5}$/, label: "5 digits" },
  "MA": { regex: /^\d{5}$/, label: "5 digits" },
  "TN": { regex: /^\d{4}$/, label: "4 digits" },
  "DZ": { regex: /^\d{5}$/, label: "5 digits" },
  "GR": { regex: /^\d{5}$/, label: "5 digits" },
  "RO": { regex: /^\d{6}$/, label: "6 digits" },
  "HU": { regex: /^\d{4}$/, label: "4 digits" },
  "CZ": { regex: /^\d{3}\s?\d{2}$/, label: "5 digits (e.g. 110 00)" },
  "SK": { regex: /^\d{3}\s?\d{2}$/, label: "5 digits" },
  "FI": { regex: /^\d{5}$/, label: "5 digits" },
  "IE": { regex: /^[A-Z]\d{2}\s?[A-Z0-9]{4}$/i, label: "e.g. D02 X285" },
  // Countries with no postal codes — skip validation
  "AE": null,
  "QA": null,
  "KW": null,
  "BH": null,
  "OM": null,
};

// Country name → dial code (used to auto-prefix phone field)

// Validate phone — country-aware: known country → local digits only; Others → full +code required
const validatePartnerPhone = (val, dialCode) => {
  const v = val.trim();
  if (!v) return "Phone is required.";

  if (dialCode) {
    // Known country: user may enter with or without the +code prefix
    const codeOnly = dialCode.replace("+", "");
    const stripped = v.replace(/[\s\-()]/g, "");
    let localDigits = stripped;
    if (stripped.startsWith(codeOnly)) localDigits = stripped.slice(codeOnly.length);
    else if (stripped.startsWith("+" + codeOnly)) localDigits = stripped.slice(codeOnly.length + 1);
    if (!/^\d+$/.test(localDigits)) return "Phone must contain digits only.";
    // Try to find expected length in CC_DIGITS (try 3, 2, 1 digit prefixes)
    for (const len of [3, 2, 1]) {
      const key = codeOnly.slice(0, len) || codeOnly;
      if (CC_DIGITS[key] !== undefined) {
        const expected = CC_DIGITS[key];
        if (localDigits.length !== expected)
          return `Phone must have exactly ${expected} digits after the country code (+${codeOnly}). You entered ${localDigits.length}.`;
        return "";
      }
    }
    // CC_DIGITS doesn't have this code — basic length check
    if (localDigits.length < 6 || localDigits.length > 12) return "Phone number must be between 6 and 12 digits.";
    return "";
  }

  // No known country (Others or not selected) — full +code required
  if (!v.startsWith("+")) return "Phone must start with country code (e.g. +91 9876543210).";
  const digits = v.slice(1).replace(/[\s\-()]/g, "");
  if (!/^\d+$/.test(digits)) return "Phone must contain digits only after the country code.";
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    if (CC_DIGITS[code] !== undefined) {
      const local = digits.slice(len);
      const expected = CC_DIGITS[code];
      if (local.length !== expected)
        return `Phone for +${code} must have exactly ${expected} digits after the country code (you entered ${local.length}).`;
      return "";
    }
  }
  if (digits.length < 7 || digits.length > 15) return "Phone number must be between 7 and 15 digits.";
  return "";
};

export default function WantPartnerLoginWithModal() {
  const [openModal, setOpenModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState({});
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    agencyName: "",
    agencyAddress: "",
    ownerLastName: "",
    state: "",
    postCode: "",
    agencyEmail: "",
    ownerFirstName: "",
    ownerEmail: "",
    country: "",
    otherCountry: "",
    phone: "",
    confirmRegistration: false,
  });

  // Live state/province list for the selected country (fetched from API)
  const availableStatesRef = useRef([]);
  const [availableStates, setAvailableStates] = useState([]);
  const [stateLoading, setStateLoading] = useState(false);
  const [suggestedState, setSuggestedState] = useState("");   // fuzzy-match suggestion
  const [stateWarning, setStateWarning]   = useState("");    // soft warning (doesn't block submit)
  const [countryOptions, setCountryOptions] = useState(WORLD_COUNTRIES_FALLBACK);
  const [customPhoneCodes, setCustomPhoneCodes] = useState(() => {
    try { return JSON.parse(localStorage.getItem("partner_custom_phone_codes") || "{}"); }
    catch { return {}; }
  });

  // Postal code live validation
  const [postcodeStatus, setPostcodeStatus] = useState("");   // "valid"|"invalid"|"checking"|""

  const updateAvailableStates = (states) => {
    availableStatesRef.current = states;
    setAvailableStates(states);
  };

  // Fetch country list from DB on mount (includes all 195 + any custom ones added)
  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_BASE_URL}/countries`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (Array.isArray(data) && data.length > 0) setCountryOptions(data); })
      .catch(() => {}); // fallback list stays if API unreachable
  }, []);

  // Persist custom phone codes in localStorage
  useEffect(() => {
    localStorage.setItem("partner_custom_phone_codes", JSON.stringify(customPhoneCodes));
  }, [customPhoneCodes]);

  // Re-validate state whenever the fetched states list changes (e.g. country switched)
  useEffect(() => {
    if (!formData.state) return;
    const inp = formData.state.toLowerCase().trim();
    if (availableStatesRef.current.length === 0) {
      setErrors(prev => ({ ...prev, state: "" }));
      setSuggestedState("");
      setStateWarning("");
      return;
    }
    const result = checkStateMatch(formData.state, availableStatesRef.current);
    setSuggestedState(result.suggestion);
    setStateWarning(result.warning);
    setErrors(prev => ({ ...prev, state: result.error }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableStates]);

  // Re-validate postal code whenever country changes (local format validation only)
  useEffect(() => {
    if (!formData.postCode) return;
    const localErr = validateField("postCode", formData.postCode);
    setErrors(prev => ({ ...prev, postCode: localErr }));
    setPostcodeStatus(localErr ? "" : "valid");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.country, formData.otherCountry]);

  const fetchStates = async (countryName) => {
    if (!countryName || countryName === "Others") {
      updateAvailableStates([]);
      return;
    }
    setStateLoading(true);
    try {
      const res = await fetch("https://countriesnow.space/api/v0.1/countries/states", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: countryName }),
      });
      const data = await res.json();
      if (!data.error && data.data?.states?.length > 0) {
        updateAvailableStates(data.data.states.map(s => s.name.toLowerCase()));
      } else {
        updateAvailableStates([]);
      }
    } catch {
      updateAvailableStates([]);   // API unreachable — allow any state
    } finally {
      setStateLoading(false);
    }
  };

  // Optional: prevent background scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = openModal ? "hidden" : "auto";
  }, [openModal]);

  // Validates a single field in real-time
  const validateField = (name, value) => {
    switch (name) {
      case "otherCountry": {
        if (formData.country !== "Others") return "";
        const v = value.trim();
        if (!v) return "Please enter your country name.";
        if (/[@#$%^!*+=[\]{};:"<>?|\\0-9]/.test(v))
          return "Country name can only contain letters and spaces.";
        if (v.length < 2) return "Country name must be at least 2 characters.";
        if (/(.)\1{2,}/.test(v))
          return "Country name appears invalid — repeated characters are not allowed.";
        return "";
      }
      case "agencyName": {
        const v = value.trim();
        if (!v) return "Agency Name is required.";
        if (/^\d/.test(v)) return "Agency Name cannot start with a number.";
        if (/[@#$%^!*+=[\]{};:"<>?|\\]/.test(v))
          return "Agency Name contains invalid characters (no @, #, $, %, etc.).";
        if (value.length >= 100) return "Maximum 100 characters reached for Agency Name.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(v))
          return "Agency Name appears invalid — sequential letters (e.g. abcd) are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|vuts|wvut|xwvu|yxwv|zyxw/i.test(v))
          return "Agency Name appears invalid — sequential letters are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(v))
          return "Agency Name appears invalid — keyboard patterns are not allowed.";
        if (/(.)\1{2,}/.test(v))
          return "Agency Name appears invalid — repeated characters (e.g. kkkkk) are not allowed.";
        return "";
      }
      case "agencyAddress": {
        const trimmed = value.trim();
        if (!trimmed) return "Agency Address is required.";
        if (trimmed.length < 10) return "Address must be at least 10 characters.";
        if (!trimmed.includes(" ")) return "Please enter a complete address (e.g., 123 Main Street).";
        if (!/\d/.test(trimmed)) return "Address must include a street/building number (e.g., 123 Main Street).";
        if (/[@#$%^!*+=[\]{};:"<>?|\\]/.test(trimmed))
          return "Address contains invalid characters.";
        if (/(.)\1{2,}/.test(trimmed))
          return "Address appears invalid — repeated characters (e.g. kkkk) are not allowed.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(trimmed))
          return "Address appears invalid — sequential letters (e.g. abcd, efgh, jklmn) across the alphabet are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|vuts|wvut|xwvu|yxwv|zyxw/i.test(trimmed))
          return "Address appears invalid — sequential letters are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(trimmed))
          return "Address appears invalid — keyboard patterns are not allowed.";
        if (trimmed.length > 255) return "Address must not exceed 255 characters.";
        return "";
      }
      case "ownerLastName": {
        const v = value.trim();
        if (!v) return "Owner Last Name is required.";
        if (/[@#$%^!*+=[\]{};:"<>?|\\0-9]/.test(v))
          return "Owner Last Name can only contain letters.";
        if (v.length < 2) return "Owner Last Name must be at least 2 characters.";
        if (value.length >= 100) return "Maximum 100 characters reached for Last Name.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(v))
          return "Last Name appears invalid — sequential letters (e.g. abcdefgh) are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|kjin|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|utsrm|vuts|wvut|xwvu|yxwv|zyxw/i.test(v))
          return "Last Name appears invalid — sequential letters are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(v))
          return "Last Name appears invalid — keyboard patterns are not allowed.";
        if (/(.)\1{2,}/.test(v))
          return "Last Name appears invalid — repeated characters are not allowed.";
        return "";
      }
      case "state": {
        const v = value.trim();
        if (!v) return "State / Province is required.";
        if (/[@#$%^!*+=[\]{};:"<>?|\\0-9]/.test(v))
          return "State can only contain letters.";
        if (v.length < 2) return "State must be at least 2 characters.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(v))
          return "State appears invalid — sequential letters (e.g. abcd) are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|vuts|wvut|xwvu|yxwv|zyxw/i.test(v))
          return "State appears invalid — sequential letters are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(v))
          return "State appears invalid — keyboard patterns are not allowed.";
        if (/(.)\1{2,}/.test(v))
          return "State appears invalid — repeated characters (e.g. kkkkk) are not allowed.";
        // Live check using shared checkStateMatch helper
        if (availableStatesRef.current.length > 0) {
          const result = checkStateMatch(v, availableStatesRef.current);
          setSuggestedState(result.suggestion);
          setStateWarning(result.warning);
          if (result.error) return result.error;
        }
        return "";
      }
      case "postCode": {
        const stripped = value.replace(/\s/g, "");
        if (!stripped) return "Post Code is required.";
        if (!/^[A-Za-z0-9\-]+$/.test(stripped))
          return "Post Code must contain only letters, numbers, spaces, or hyphens.";
        if (stripped.length < 3) return "Post Code must be at least 3 characters.";
        if (stripped.length > 10) return "Post Code must not exceed 10 characters.";
        // Country-specific format check (local — no API call needed)
        const activeCountry = formData.country !== "Others" ? formData.country : formData.otherCountry;
        const iso = COUNTRY_ISO[activeCountry];
        if (iso && iso in POSTCODE_PATTERNS) {
          const rule = POSTCODE_PATTERNS[iso];
          if (rule === null) return "";  // country has no postal codes
          if (!rule.regex.test(value.trim()))
            return `Invalid post code for ${activeCountry}. Expected format: ${rule.label}.`;
        }
        return "";
      }
      case "agencyEmail": {
        const v = value.trim();
        if (!v) return "Agency Email is required.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
          return "Agency Email must be a valid email (e.g. name@gmail.com).";
        const [localPart] = v.split("@");
        if (formData.ownerEmail && v.toLowerCase() === formData.ownerEmail.trim().toLowerCase())
          return "Agency Email cannot be the same as Owner Email.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(localPart))
          return "Agency Email appears invalid — sequential letters in email address are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|vuts|wvut|xwvu|yxwv|zyxw/i.test(localPart))
          return "Agency Email appears invalid — sequential letters in email address are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(localPart))
          return "Agency Email appears invalid — keyboard patterns in email address are not allowed.";
        if (/(.)\1{3,}/.test(localPart))
          return "Agency Email appears invalid — too many repeated characters (e.g. kkkk) are not allowed.";
        return "";
      }
      case "ownerFirstName": {
        const v = value.trim();
        if (!v) return "Owner First Name is required.";
        if (/[@#$%^!*+=[\]{};:"<>?|\\0-9]/.test(v))
          return "Owner First Name can only contain letters.";
        if (v.length < 2) return "Owner First Name must be at least 2 characters.";
        if (value.length >= 100) return "Maximum 100 characters reached for First Name.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(v))
          return "First Name appears invalid — sequential letters (e.g. abcdefgh) are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|kjin|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|utsrm|vuts|wvut|xwvu|yxwv|zyxw/i.test(v))
          return "First Name appears invalid — sequential letters are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(v))
          return "First Name appears invalid — keyboard patterns are not allowed.";
        if (/(.)\1{2,}/.test(v))
          return "First Name appears invalid — repeated characters are not allowed.";
        return "";
      }
      case "ownerEmail": {
        const v = value.trim();
        if (!v) return "Owner Email is required.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
          return "Owner Email must be a valid email (e.g. name@gmail.com).";
        const [localPart, domain] = v.split("@");
        const domainParts = domain.split(".");
        const tld = domainParts[domainParts.length - 1];
        const domainName = domainParts[0];
        if (/^\d+$/.test(domainName))
          return "Email domain cannot be numeric (e.g. @123.com is not allowed).";
        if (!/^[a-zA-Z]{2,}$/.test(tld))
          return "Email must have a valid extension (e.g. .com, .net, .org).";
        if (formData.agencyEmail && v.toLowerCase() === formData.agencyEmail.trim().toLowerCase())
          return "Owner Email cannot be the same as Agency Email.";
        if (/abcd|bcde|cdef|defg|efgh|fghi|ghij|hijk|ijkl|jklm|klmn|lmno|mnop|nopq|opqr|pqrs|qrst|rstu|stuv|tuvw|uvwx|vwxy|wxyz/i.test(localPart))
          return "Owner Email appears invalid — sequential letters in email address are not allowed.";
        if (/dcba|edcb|fedc|gfed|hgfe|ihgf|jihg|lkji|mlkj|nmlk|onml|ponm|qpon|rqpo|srqp|tsrq|vuts|wvut|xwvu|yxwv|zyxw/i.test(localPart))
          return "Owner Email appears invalid — sequential letters in email address are not allowed.";
        if (/qwerty|asdfg|zxcvb/i.test(localPart))
          return "Owner Email appears invalid — keyboard patterns in email address are not allowed.";
        if (/(.)\1{3,}/.test(localPart))
          return "Owner Email appears invalid — too many repeated characters (e.g. kkkk) are not allowed.";
        return "";
      }
      case "country":
        if (!value) return "Please select a country.";
        return "";
      case "phone": {
        const activeCountry = formData.country !== "Others" ? formData.country : formData.otherCountry;
        const dialCode = COUNTRY_PHONE_CODE[activeCountry] || customPhoneCodes[activeCountry] || null;
        return validatePartnerPhone(value, dialCode);
      }
      case "confirmRegistration":
        if (!value) return "You must confirm your registration.";
        return "";
      default:
        return "";
    }
  };

  const validate = () => {
    const fields = [
      "agencyName", "agencyAddress", "ownerLastName", "state",
      "postCode", "agencyEmail", "ownerFirstName", "ownerEmail", "country", "phone",
    ];
    const newErrors = {};
    fields.forEach((field) => {
      const err = validateField(field, formData[field]);
      if (err) newErrors[field] = err;
    });
    if (formData.country === "Others") {
      const err = validateField("otherCountry", formData.otherCountry);
      if (err) newErrors.otherCountry = err;
    }
    if (!formData.confirmRegistration)
      newErrors.confirmRegistration = "You must confirm your registration.";
    return newErrors;
  };



  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const newValue = type === "checkbox" ? checked : value;

    if (name === "country") {
      // Auto-set phone prefix when country changes
      const dialCode = value !== "Others"
        ? (COUNTRY_PHONE_CODE[value] || customPhoneCodes[value] || "")
        : "";
      const currentPhone = formData.phone.trim();
      // Only auto-prefix if phone is empty or was already just a prefix
      const isBlankOrPrefix = !currentPhone || /^\+[\d\s]+$/.test(currentPhone);
      const newPhone = isBlankOrPrefix && dialCode ? `${dialCode} ` : formData.phone;

      setFormData(prev => ({ ...prev, country: value, otherCountry: "", phone: newPhone }));
      setErrors(prev => ({ ...prev, country: validateField("country", value), otherCountry: "", state: "", phone: "" }));
      updateAvailableStates([]);
      setSuggestedState("");
      setStateWarning("");
      setPostcodeStatus("");
      if (value !== "Others") fetchStates(value);
      return;
    }

    if (name === "otherCountry") {
      setFormData(prev => ({ ...prev, otherCountry: value }));
      const err = validateField("otherCountry", value);
      setErrors(prev => ({ ...prev, otherCountry: err, state: "" }));
      // Fetch states in real-time while user types (for live state validation)
      if (!err && value.trim().length >= 3) fetchStates(value.trim());
      return;
    }

    setFormData((prev) => ({ ...prev, [name]: newValue }));
    const fieldErr = validateField(name, newValue);
    setErrors((prev) => ({ ...prev, [name]: fieldErr }));
    // Update postcode status indicator based on local validation result
    if (name === "postCode") setPostcodeStatus(fieldErr ? "" : newValue.trim() ? "valid" : "");
    // When state changes, clear only the suggestion — warning is managed by validateField
    if (name === "state") setSuggestedState("");
  };

  const goHome = () => {
    document.body.style.overflow = "auto"; // remove any scroll lock
    setOpenModal(false);                   // close modal
    navigate("/");                         // go to home
    window.scrollTo({ top: 0, behavior: "smooth" }); // scroll to top
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validate();

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setLoading(true);
    setError("");

    const apiData = {
      agency_name: formData.agencyName,
      agency_address: formData.agencyAddress,
      owner_last_name: formData.ownerLastName,
      state: formData.state,
      post_code: formData.postCode,
      agency_email: formData.agencyEmail,
      owner_first_name: formData.ownerFirstName,
      owner_email: formData.ownerEmail,
      country: formData.country === "Others" ? formData.otherCountry : formData.country,
      phone: (() => {
        const activeCountry = formData.country !== "Others" ? formData.country : formData.otherCountry;
        const dialCode = COUNTRY_PHONE_CODE[activeCountry] || customPhoneCodes[activeCountry] || "";
        const ph = formData.phone.trim();
        if (dialCode && !ph.startsWith("+")) return `${dialCode}${ph}`;
        return ph;
      })(),
      confirmation: formData.confirmRegistration,
    };

    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/partner/apply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apiData),
      });

      if (response.ok) {
        setOpenModal(true);
        setFormData({
          agencyName: "",
          agencyAddress: "",
          ownerLastName: "",
          state: "",
          postCode: "",
          agencyEmail: "",
          ownerFirstName: "",
          ownerEmail: "",
          country: "",
          otherCountry: "",
          phone: "",
          confirmRegistration: false,
        });
      } else {
        const errorText = await response.text();
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.detail && typeof errorData.detail === "object" && errorData.detail.field) {
            // 409 field-specific conflict (duplicate agency/owner email)
            setErrors((prev) => ({ ...prev, [errorData.detail.field]: errorData.detail.message }));
          } else if (errorData.detail) {
            const msg = Array.isArray(errorData.detail)
              ? errorData.detail.map((err) => err.msg || JSON.stringify(err)).join(", ")
              : typeof errorData.detail === "string"
                ? errorData.detail
                : JSON.stringify(errorData.detail);
            setError(msg);
          } else if (errorData.message) {
            setError(errorData.message);
          } else {
            setError(`Server error: ${response.status}`);
          }
        } catch {
          setError(errorText || `HTTP ${response.status}`);
        }
      }
    } catch (err) {
      console.error("Network error:", err);
      setError("Network error. Please make sure the backend is running.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Main Form Section */}
      <section className={`w-full bg-[#FFFFFF] px-12 pt-2 pb-12 md:px-24 md:pt-2 md:pb-16 ${openModal ? "pointer-events-none" : ""}`}>

        {/* Title */}
        <h2 className="text-xl md:text-2xl font-semibold mb-1 text-[#000000]">
          Become a Partner
        </h2>
        <p className="text-sm text-[#030229] mb-4">Fill the below details.</p>

        {/* Error Message */}
        {error && (
          <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded-md text-sm">
            {error}
          </div>
        )}

        {/* Radio Buttons */}
         {/*<div className="flex gap-6 mb-8">
          <label className="flex items-center gap-2 text-sm text-[#000000] cursor-pointer">
            <input
              type="radio"
              name="region"
              className="w-4 h-4 border-2 border-[#2563EB] text-[#2563EB] rounded-full focus:outline-[#2563EB]"
              style={{ accentColor: "#2563EB" }}
            />
            Dubai
          </label>

          <label className="flex items-center gap-2 text-sm text-[#000000] cursor-pointer">
            <input
              type="radio"
              name="region"
              className="w-4 h-4 border-2 border-[#2563EB] text-[#2563EB] rounded-full focus:outline-[#2563EB]"
              style={{ accentColor: "#2563EB" }}
            />
            Miami
          </label>
        </div>   */}

        {/* Form */}
        <form onSubmit={handleSubmit}>
          {/* One grid in reading order: phones show one field per row in this
              order; tablets/desktops pair them two per row. Country comes before
              State, Post Code and Phone — it loads the states, sets the post code
              format and the phone's country code. ("dense" lets State sit next to
              Country while the full-width Other Country row is shown.) */}
          <div className="grid grid-cols-1 md:grid-cols-2 md:grid-flow-row-dense gap-x-6 gap-y-4">
            <div>
              <label className="text-sm text-[#030229]">Agency Name <span className="text-red-500">*</span></label>
              <input type="text" name="agencyName" tabIndex={1} maxLength={100}
                value={formData.agencyName} onChange={handleChange} placeholder="Stackly"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.agencyName ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.agencyName && <p className="text-red-500 text-xs mt-1">{errors.agencyName}</p>}
            </div>

            <div>
              <label className="text-sm text-[#030229]">Agency Email <span className="text-red-500">*</span></label>
              <input type="text" name="agencyEmail" tabIndex={2}
                value={formData.agencyEmail} onChange={handleChange} placeholder="example@gmail.com"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.agencyEmail ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.agencyEmail && <p className="text-red-500 text-xs mt-1">{errors.agencyEmail}</p>}
            </div>

            <div className="md:col-span-2">
              <label className="text-sm text-[#030229]">Agency Address <span className="text-red-500">*</span></label>
              <input type="text" name="agencyAddress" tabIndex={3} maxLength={255}
                value={formData.agencyAddress} onChange={handleChange} placeholder="nethaji Road,coimbatore 641 641"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.agencyAddress ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.agencyAddress && <p className="text-red-500 text-xs mt-1">{errors.agencyAddress}</p>}
            </div>

            <div>
              <label className="text-sm text-[#030229]">Owner First Name <span className="text-red-500">*</span></label>
              <input type="text" name="ownerFirstName" tabIndex={4} maxLength={100}
                value={formData.ownerFirstName} onChange={handleChange} placeholder="Vin"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.ownerFirstName ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.ownerFirstName && <p className="text-red-500 text-xs mt-1">{errors.ownerFirstName}</p>}
            </div>

            <div>
              <label className="text-sm text-[#030229]">Owner Last Name <span className="text-red-500">*</span></label>
              <input type="text" name="ownerLastName" tabIndex={5} maxLength={100}
                value={formData.ownerLastName} onChange={handleChange} placeholder="Diesel"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.ownerLastName ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.ownerLastName && <p className="text-red-500 text-xs mt-1">{errors.ownerLastName}</p>}
            </div>

            <div className="md:col-span-2">
              <label className="text-sm text-[#030229]">Owner Email <span className="text-red-500">*</span></label>
              <input type="text" name="ownerEmail" tabIndex={6}
                value={formData.ownerEmail} onChange={handleChange} placeholder="example@gmail.com"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.ownerEmail ? "border-red-400" : "border-gray-200"}`}
              />
              {errors.ownerEmail && <p className="text-red-500 text-xs mt-1">{errors.ownerEmail}</p>}
            </div>

            <div>
              <label className="text-sm text-[#030229]">Country <span className="text-red-500">*</span></label>
              <select name="country" tabIndex={7} value={formData.country} onChange={handleChange}
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.country ? "border-red-400" : "border-gray-200"}`}
              >
                <option value="">Select Country</option>
                {countryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                <option value="Others">Others (not listed)</option>
              </select>
              {errors.country && <p className="text-red-500 text-xs mt-1">{errors.country}</p>}
            </div>

            {/* Other Country — shown only when "Others" is selected */}
            {formData.country === "Others" && (
              <div className="md:col-span-2">
                <label className="text-sm text-[#030229]">Other Country <span className="text-red-500">*</span></label>
                <input type="text" name="otherCountry" tabIndex={8}
                  value={formData.otherCountry} onChange={handleChange}
                  placeholder="Type your country name..."
                  className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.otherCountry ? "border-red-400" : "border-gray-200"}`}
                  onBlur={() => {
                    const val = formData.otherCountry.trim();
                    const err = validateField("otherCountry", val);
                    if (!err && val.length >= 2) {
                      const trimmed = val.replace(/\b\w/g, c => c.toUpperCase());
                      // Save to DB — visible to all users on all devices
                      fetch(`${import.meta.env.VITE_API_BASE_URL}/countries`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name: trimmed }),
                      })
                        .then(r => r.ok ? r.json() : null)
                        .then(() => {
                          // Re-fetch updated list from DB
                          fetch(`${import.meta.env.VITE_API_BASE_URL}/countries`)
                            .then(r => r.ok ? r.json() : null)
                            .then(data => { if (Array.isArray(data)) setCountryOptions(data); })
                            .catch(() => {});
                        })
                        .catch(() => {
                          // API unreachable — add locally only
                          setCountryOptions(prev => prev.includes(trimmed) ? prev : [...prev, trimmed].sort());
                        });
                      // Extract and store dial code from phone field if already entered
                      const ph = formData.phone.trim();
                      if (ph.startsWith("+")) {
                        const digits = ph.slice(1).replace(/[\s\-()]/g, "");
                        for (const len of [3, 2, 1]) {
                          const code = digits.slice(0, len);
                          if (CC_DIGITS[code] !== undefined) {
                            setCustomPhoneCodes(prev => ({ ...prev, [trimmed]: `+${code}` }));
                            break;
                          }
                        }
                      }
                      // Auto-select the country in the dropdown and close the text input
                      setFormData(prev => ({ ...prev, country: trimmed, otherCountry: "" }));
                      setErrors(prev => ({ ...prev, country: "", otherCountry: "" }));
                    }
                  }}
                />
                <p className="text-[10px] text-blue-500 mt-1">Type your country name and click away — it will be added to the list.</p>
                {errors.otherCountry && <p className="text-red-500 text-xs mt-1">{errors.otherCountry}</p>}
              </div>
            )}

            <div>
              <label className="text-sm text-[#030229]">
                State / Province <span className="text-red-500">*</span>
                {stateLoading && <span className="text-blue-500 text-[10px] ml-2 animate-pulse">Fetching states...</span>}
                {!stateLoading && availableStates.length > 0 && <span className="text-green-600 text-[10px] ml-2">✓ {availableStates.length} states loaded</span>}
              </label>
              <input type="text" name="state" tabIndex={9}
                value={formData.state} onChange={handleChange}
                placeholder="State or Province"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${
                  errors.state ? "border-red-400"
                  : availableStates.length > 0 && formData.state && !errors.state && !stateWarning ? "border-green-400"
                  : stateWarning ? "border-orange-400"
                  : "border-gray-200"
                }`}
              />
              {errors.state && (
                <div className="mt-1">
                  <p className="text-red-500 text-xs">{errors.state}</p>
                  {suggestedState && (
                    <button type="button"
                      onClick={() => {
                        const corrected = suggestedState.replace(/\b\w/g, c => c.toUpperCase());
                        setFormData(prev => ({ ...prev, state: corrected }));
                        setErrors(prev => ({ ...prev, state: "" }));
                        setSuggestedState("");
                        setStateWarning("");
                      }}
                      className="mt-1 text-xs bg-blue-50 border border-blue-300 text-blue-700 px-2 py-0.5 rounded hover:bg-blue-100 cursor-pointer">
                      ✓ Use "{suggestedState.replace(/\b\w/g, c => c.toUpperCase())}"
                    </button>
                  )}
                </div>
              )}
              {/* Soft warning — doesn't block submit */}
              {!errors.state && stateWarning && (
                <div className="mt-1">
                  <p className="text-orange-500 text-xs">{stateWarning}</p>
                  {suggestedState && (
                    <button type="button"
                      onClick={() => {
                        const corrected = suggestedState.replace(/\b\w/g, c => c.toUpperCase());
                        setFormData(prev => ({ ...prev, state: corrected }));
                        setStateWarning("");
                        setSuggestedState("");
                      }}
                      className="mt-1 text-xs bg-orange-50 border border-orange-300 text-orange-700 px-2 py-0.5 rounded hover:bg-orange-100 cursor-pointer">
                      ✓ Use "{suggestedState.replace(/\b\w/g, c => c.toUpperCase())}"
                    </button>
                  )}
                </div>
              )}
              {!errors.state && !stateWarning && formData.state && availableStates.length > 0 && (
                <p className="text-green-600 text-[10px] mt-1">✓ Valid state/province</p>
              )}
            </div>

            <div>
              <label className="text-sm text-[#030229]">
                Post Code <span className="text-red-500">*</span>
                {postcodeStatus === "checking" && <span className="text-blue-500 text-[10px] ml-2 animate-pulse">Verifying...</span>}
                {postcodeStatus.startsWith("valid") && <span className="text-green-600 text-[10px] ml-2">✓ Valid</span>}
                {postcodeStatus === "invalid" && <span className="text-red-500 text-[10px] ml-2">✗ Not found</span>}
              </label>
              <input type="text" name="postCode" tabIndex={10}
                value={formData.postCode} onChange={handleChange} placeholder="e.g. 411001"
                className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${
                  errors.postCode || postcodeStatus === "invalid" ? "border-red-400"
                  : postcodeStatus.startsWith("valid") ? "border-green-400"
                  : "border-gray-200"
                }`}
              />
              {postcodeStatus.startsWith("valid:") && (
                <p className="text-green-600 text-[10px] mt-1">✓ {postcodeStatus.slice(6)}</p>
              )}
              {errors.postCode && <p className="text-red-500 text-xs mt-1">{errors.postCode}</p>}
            </div>
            <div>
              <label className="text-sm text-[#030229]">Phone <span className="text-red-500">*</span></label>
              {(() => {
                const activeCountry = formData.country !== "Others" ? formData.country : formData.otherCountry;
                const dialCode = COUNTRY_PHONE_CODE[activeCountry] || customPhoneCodes[activeCountry] || "";
                return (
                  <>
                    <input type="text" name="phone" tabIndex={11} maxLength={20}
                      value={formData.phone} onChange={handleChange}
                      placeholder={dialCode ? `${dialCode} local number` : "e.g. +91 9876543210"}
                      className={`w-full mt-1 border rounded-md px-3 py-2 bg-gray-100 focus:outline-none ${errors.phone ? "border-red-400" : "border-gray-200"}`}
                    />
                    {dialCode
                      ? <p className="text-[10px] text-blue-500 mt-1">Country code {dialCode} auto-added. Just enter your local number.</p>
                      : <p className="text-[10px] text-gray-400 mt-1">Select a country first, or enter full number with country code (e.g. +91 9876543210)</p>
                    }
                  </>
                );
              })()}
              {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
            </div>
          </div>

          {/* Checkbox */}
          <div className="mt-6">
            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                name="confirmRegistration"
                tabIndex={12}
                checked={formData.confirmRegistration}
                onChange={handleChange}
                className="mt-1 accent-blue-600"
              />
              <p className="text-sm text-[#030229]">
                I hereby confirm my registration as an iCruise Partner Agency.
              </p>
            </div>
            {errors.confirmRegistration && (
              <p className="text-red-500 text-xs mt-1">{errors.confirmRegistration}</p>
            )}
          </div>

          {/* Buttons */}
          <div className="flex flex-col sm:flex-row justify-end gap-4 mt-8 font-bold">

            <button
              type="button"
              tabIndex={13}
              onClick={() => navigate("/")}
              className="w-full sm:w-auto px-6 py-2 rounded-lg border-2 border-[#2563EB]  text-[#2563EB] hover:bg-blue-50 transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              tabIndex={14}
              disabled={loading}
              className="w-full sm:w-auto px-10 md:px-20 lg:px-36 py-2 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white hover:opacity-90 transition disabled:opacity-50"
            >
              {loading ? "Submitting..." : "Submit Details"}
            </button>

          </div>
        </form>

      </section>

      {/* Modal Overlay */}
      {openModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/60 z-50 p-4">

          <div className="bg-white w-full max-w-md rounded-3xl p-6 md:p-8 relative text-center shadow-xl">

           {/* Close Button */}
            <button
              onClick={() => setOpenModal(false)}
              className="absolute top-8 right-5 hover:opacity-80"
              aria-label="Close Modal"
            >
              <img
                src={closeLoginImg}
                alt="Close"
                className="w-6 h-6" // adjust size as needed
              />
            </button>

            {/* Content */}
            <h2 className="text-2xl md:text-3xl font-semibold mb-2 text-left">
              Congratulations!
            </h2>

            <p className="text-[#313131] mb-6 text-sm md:text-base text-left">
              Your Request is submitted. Admin will look into it and reach you via email.
            </p>

            <div className="w-28 h-28 md:w-32 md:h-32 rounded-full flex items-center justify-center mx-auto mb-3 select-none">
              <img src={congratsLoginImg} alt="Congratulations" className="w-16 h-16 md:w-[300px] md:h-[110px]" />
            </div>

            <p className="font-semibold mb-6 mt-6">
              Thank you for Choosing iCruise
            </p>

            <button
              onClick={goHome}
              className="w-full md:w-auto px-20 py-3 rounded-lg bg-[#3869EB] text-white hover:bg-[#3869EB] transition"
            >
              Go to Home
            </button>

          </div>
        </div>
      )}
    </>
  );
}
