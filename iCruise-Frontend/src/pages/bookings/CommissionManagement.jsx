import { useState, useEffect, useRef } from "react";
import { Search, Plus } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import EditCommission from "./EditCommission";
import AddCommission from "./AddCommission";
import SuccessPage from "./SuccessPage";
import EditSuccess from "./EditSuccess"
import MobileRefundCard from "@/components/mobile_screens/MobileRefundCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const SEARCH_FIELDS = [
  { kind: "Partner", get: (r) => r.partner_name },
  { kind: "Cruise", get: (r) => r.cruise_name },
];

const BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function RevenueList({ highlightCruise = "" }) {
  const isPartner = sessionStorage.getItem("icruise_role") === "partner";

  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [openSuccess, setOpenSuccess] = useState(false);
  const [editSuccessOpen, setEditSuccessOpen] = useState(false);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRule, setSelectedRule] = useState(null);
  const [activeHighlight, setActiveHighlight] = useState(highlightCruise);
  const highlightRef = useRef(null);

  const loadRules = async () => {
    setLoading(true);
    try {
      const url = isPartner ? `${BASE}/partner/commission-rules` : `${BASE}/commissions/rules`;
      const res  = await fetch(url, { credentials: "include" });
      const data = await res.json();
      setRules(Array.isArray(data) ? data : []);
    } catch {
      setRules([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRules(); }, []);

  // Clear the highlight after 3 seconds
  useEffect(() => {
    setActiveHighlight(highlightCruise);
    if (highlightCruise) {
      const timer = setTimeout(() => setActiveHighlight(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightCruise]);

  // When a cruise is highlighted (after approval redirect), scroll to it
  useEffect(() => {
    if (!highlightCruise || loading) return;
    const match = rules.find((r) =>
      (r.cruise_name || "").toLowerCase() === highlightCruise.toLowerCase()
    );
    if (match) {
      setTimeout(() => {
        highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 300);
    }
  }, [highlightCruise, loading, rules]);

  const filteredRules = rules.filter((r) => {
    const q = search.toLowerCase();
    return (
      (r.partner_name || "").toLowerCase().includes(q) ||
      (r.cruise_name  || "").toLowerCase().includes(q)
    );
  });

  const getStyle = (status) => {
    switch (status) {
      case "Processing":
        return "bg-[#FFF5CA] text-[#FED11D]";
      case "Inactive":
      case "Not Requested":
        return "bg-[#FDE4E4] text-[#EF4444]";
      case "Active":
        return "bg-[#DFFFF4] text-[#10B981]";
      default:
        return "";
    }
  };



  return (
    <div className="bg-white rounded-xl shadow-sm">
      <div className="p-6">

        <div className="flex items-start justify-between mb-6">
  <div>
    <h1 className="text-2xl font-semibold">
      Commission Management
    </h1>
    <p className="text-[#8B8B8B]">
      Define and manage partner commission rules per cruise or per booking
    </p>
  </div>

  {!isPartner && (
    <button onClick={() => setAddOpen(true)}
    className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm h-fit">
      <Plus size={16} /> Add Rule
    </button>
  )}
</div>
        <div className="flex items-center gap-4 bg-white p-4 rounded-xl shadow-sm mb-6">
          <SearchSuggest value={search} onChange={setSearch} rows={rules} fields={SEARCH_FIELDS} className="w-full min-w-0">
            {(input) => (
              <div className="flex items-center w-full bg-gray-100 px-3 py-2 rounded-lg">
                <Search size={18}  />
                <input
                  type="text"
                  aria-label="Search commission rules"
                  placeholder="Search by Partner Name / Cruise Name..."
                  className="bg-transparent outline-none text-sm ml-2 w-full text-[#8C94A3]"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  {...input}
                />
              </div>
            )}
          </SearchSuggest>


        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">


          <div className="hidden md:block overflow-x-auto max-h-[300px]">
            <table className="w-full text-sm">
              <thead className="text-[#000000] border-b">
                <tr>
                  <th className="text-left py-3">Partner Name</th>
                  <th className="text-left py-3">Rule Type</th>
                  <th className="text-left py-3">Cruise Name</th>
                  <th className="text-left py-3">Commission</th>
                  <th className="text-left py-3">Status</th>
                  <th className="text-left py-3">Actions</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-6 text-gray-400">Loading…</td></tr>
                ) : filteredRules.map((item) => {
                  const isHighlighted = activeHighlight &&
                    (item.cruise_name || "").toLowerCase() === activeHighlight.toLowerCase();
                  return (
                  <tr
                    key={item.id}
                    ref={isHighlighted ? highlightRef : null}
                    className={`border-b last:border-none hover:bg-gray-50 transition-colors ${
                      isHighlighted ? "bg-blue-50 ring-2 ring-blue-400 ring-inset" : ""
                    }`}
                  >
                    <td className="py-3"><HighlightText text={item.partner_name} query={search} /></td>
                    <td>{item.rule_type}</td>
                    <td><HighlightText text={item.cruise_name || "All Cruises"} query={search} /></td>
                    <td>
                      {item.commission_type === "flat"
                        ? `$${item.flat_amount ?? 0} / booking`
                        : `${item.commission_percentage}%`}
                    </td>

                     <td>
                      <span className={`px-3 py-1 text-xs rounded-md font-medium ${getStyle(
                          item.is_active ? "Active" : "Inactive"
                        )}`}>
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {!isPartner && (
                        <button className="p-2 hover:bg-gray-100 rounded-lg" onClick={() => { setSelectedRule(item); setOpen(true); }}>
                          <FaRegEdit size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>

            {!loading && filteredRules.length === 0 && (
              <p className="text-center py-6 text-gray-400">
                No commission rules found
              </p>
            )}
          </div>

          {/* Mobile cards — shown only below md */}
          <div className="block md:hidden space-y-3 max-h-[420px] overflow-y-auto">
            {loading ? (
              <p className="text-center py-6 text-gray-400">Loading…</p>
            ) : filteredRules.length === 0 ? (
              <p className="text-center py-6 text-gray-400">No commission rules found</p>
            ) : (
              filteredRules.map((item) => (
                <MobileRefundCard
                  key={item.id}
                  item={item}
                  highlight={search}
                  showEdit={!isPartner}
                  commissionDisplay={
                    item.commission_type === "flat"
                      ? `$${item.flat_amount ?? 0} / booking`
                      : `${item.commission_percentage}%`
                  }
                  onEdit={(rule) => { setSelectedRule(rule); setOpen(true); }}
                />
              ))
            )}
          </div>
        </div>
      </div>

     <EditCommission
  isOpen={open}
  rule={selectedRule}
  onClose={() => setOpen(false)}
  onSuccess={() => {
    setOpen(false);
    setEditSuccessOpen(true);
    loadRules();
  }}
/>


<AddCommission
  isOpen={addOpen}
  existingRules={rules}
  onClose={() => setAddOpen(false)}
  onSuccess={() => {
    setAddOpen(false);     // close modal
    setOpenSuccess(true);  // open success page
    loadRules();
  }}
/>
<SuccessPage
  open={openSuccess}
  onClose={() => setOpenSuccess(false)}
/>

<EditSuccess
  open={editSuccessOpen}
  onClose={() => setEditSuccessOpen(false)}
/>
    </div>
  );
}
