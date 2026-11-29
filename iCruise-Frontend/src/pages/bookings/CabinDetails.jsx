import { useState, useEffect } from "react";
import { Search, Plus } from "lucide-react";
import DeleteCabin from "./DeleteCabin";
import CabinForm from "./CabinForm";
import SuccessModal from "./SuccessPopup";
import DeleteModal from "./DeleteCbin_Success";
import MobileCabinCard from "@/components/mobile_screens/MobileCabinCard";
import SearchSuggest from "@/components/SearchSuggest";
import HighlightText from "@/components/HighlightText";

// What the search looks in — also what it suggests while typing
const CABIN_SEARCH_FIELDS = [
  { kind: "Cabin type", get: (c) => c.cabin_type },
  { kind: "Deck", get: (c) => c.deck },
  { kind: "Amenity", get: (c) => String(c.amenities || "").split(",").map((a) => a.trim()) },
];


const BASE = import.meta.env.VITE_API_BASE_URL || "";


export default function CabinDetails() {
  const [search, setSearch] = useState("");
  const [cabins, setCabins] = useState([]);
  const [cruises, setCruises] = useState([]);

  const [successContent, setSuccessContent] = useState({
    title: "",
    message: "",
  });

  const [selectedId, setSelectedId] = useState(null);
  const [openEdit, setOpenEdit] = useState(false);
  const [openAdd, setOpenAdd] = useState(false);
  const [openSuccessModal, setOpenSuccessModal] = useState(false);
  const [selectedCabin, setSelectedCabin] = useState(null); // this for edit cabin
  const [openDelete, setOpenDelete] = useState(false);
  const [openDeleteSuccess, setOpenDeleteSuccess] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");
  const [deckOptions, setDeckOptions] = useState([]); // this for drop down option
  const [cabinOptions, setCabinOptions] = useState([]); // this for drop down option

  // =========== Cabin Details & Management ===========
  const fetchCabins = async () => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to load cabin details");
      }
      const data = await res.json();
      setCabins(data);
    } catch (error) {
      console.error("Failed to fetch cabin details:", error);
    }
  };

  // =========== cabin-type dropdown options ===========
  const fetchcabinsselect = async () => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/cabin`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to load cabin options");
      }
      const data = await res.json();
      setCabinOptions(data);
    } catch (error) {
      console.error("Failed to fetch cabin options:", error);
    }
  };

  // =========== deck dropdown options ===========
  const fetchdeck = async () => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/deck`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to load decks");
      }
      const data = await res.json();
      setDeckOptions(data);
    } catch (error) {
      console.error("Failed to fetch decks:", error);
    }
  };

  // =========== cruise dropdown options ===========
  const fetchcruises = async () => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/cruises`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to load cruises");
      }
      const data = await res.json();
      setCruises(data);
    } catch (error) {
      console.error("Failed to fetch cruises:", error);
    }
  };

  useEffect(() => {
    fetchCabins();
    fetchcruises();
    fetchcabinsselect();
    fetchdeck();
  }, []);

  // =========== add a new cabin type ===========
  const addthecabins = async (CabinData) => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/add_create_amnite`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(CabinData),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to add the cabin");
      }
      await fetchCabins();

      setSuccessContent({
        title: "Congratulations!",
        message: "Your new cabin has been added successfully.",
      });
      setOpenSuccessModal(true);
    } catch (error) {
      console.error("Failed to add cabin:", error);
    }
  };

  const editcabins = async (cabinId, updatedCabin) => {
    try {
      const res = await fetch(
        `${BASE}/cabin_aminites/update_aminites/${cabinId}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(updatedCabin),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to edit the cabin");
      }

      await fetchCabins();

      setSuccessContent({
        title: "Congratulations!",
        message: "Your cabin details have been edited successfully.",
      });

      setOpenSuccessModal(true);
      setOpenEdit(false);
    } catch (error) {
      console.error("Failed to edit cabin details:", error);
    }
  };

  const deleteCabin = async (id) => {
    try {
      const res = await fetch(`${BASE}/cabin_aminites/delete/${id}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to delete the cabin");
      }
      setCabins((prev) => prev.filter((item) => item.id !== id));
      setOpenDeleteSuccess(true);
    } catch (error) {
      console.error("Failed to delete cabin:", error);
    }
  };

  const filteredCabins = cabins.filter((item) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      (item.cabin_type || "").toLowerCase().includes(q) ||
      (item.deck || "").toLowerCase().includes(q) ||
      (item.amenities || "").toLowerCase().includes(q) ||
      String(item.baseprice || "").toLowerCase().includes(q);

    const matchesStatus =
      !statusFilter ||
      statusFilter === "All" ||
      String(item.cruise_id) === String(statusFilter);

    return matchesSearch && matchesStatus;
  });

  const getStatusStyle = (status) => {
    switch (status) {
      case "Active":
        return "bg-[#DFFFF4] text-[#10B981]";
      case "Inactive":
        return "bg-[#E8E8E8] text-[#3C3C3C]";
      default:
        return "";
    }
  };

  return (
    <div className="mb-8">
      <h2 className="text-2xl font-bold mb-2">
        Cabin Details & Management
      </h2>
      <p className="text-[#8B8B8B] mb-6">
        Manage Cabins & all its details
      </p>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-white p-4 rounded-xl shadow-sm mb-6">
        <SearchSuggest value={search} onChange={setSearch} rows={cabins} fields={CABIN_SEARCH_FIELDS} className="w-full min-w-0">
          {(input) => (
            <div className="flex items-center w-full bg-gray-100 px-3 py-2 rounded-lg">
              <Search size={18} className="shrink-0" />
              <input
                type="text"
                aria-label="Search cabins"
                placeholder="Search by cabin type / deck / amenity..."
                className="bg-transparent outline-none text-sm ml-2 w-full min-w-0 text-[#8C94A3]"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                {...input}
              />
            </div>
          )}
        </SearchSuggest>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[#6B7280] whitespace-nowrap">Choose Cruise:</span>
          <select
            className="border text-[#2563EB] rounded-lg px-3 py-2 text-sm outline-none border-[#2563EB]"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All" className="text-[#000000]">All</option>
            {cruises.map((cruise) => (
              <option key={cruise.id} value={String(cruise.id)}>
                {cruise.cruiseName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold mb-4">Cabin Details ({filteredCabins.length})</h2>
          <button
            onClick={() => {
              setSelectedCabin(null);
              setOpenAdd(true);
            }}
            className="flex cursor-pointer items-center gap-2 bg-[#2563EB] text-white text-sm px-4 py-2 rounded-lg"
          >
            <Plus size={16} />
            Add Cabin Type
          </button>
        </div>
        {/* Desktop table — hidden on mobile */}
        <div className="hidden md:block overflow-x-auto max-h-[300px]">
          <table className="w-full text-sm">
            <thead className="text-[#000000] border-b">
              <tr>
                <th className="text-left py-3">Cabin Type</th>
                <th className="text-left py-3">Deck</th>
                <th className="text-left py-3">Capacity</th>
                <th className="text-left py-3">Amenities</th>
                <th className="text-left py-3">Price(From)</th>
                <th className="text-left py-3">Status</th>
                <th className="text-left py-3">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredCabins.map((item, index) => (
                <tr
                  key={item.id || index}
                  className="border-b last:border-none hover:bg-gray-50"
                >
                  <td className="py-3"><HighlightText text={item.cabin_type} query={search} /></td>
                  <td><HighlightText text={item.deck} query={search} /></td>
                  <td>{item.capacity}</td>
                  <td><HighlightText text={item.amenities} query={search} /></td>
                  <td>${item.baseprice}</td>
                  <td>
                    <span
                      className={`px-3 py-1 text-xs rounded-md font-medium ${getStatusStyle(
                        item.status
                      )}`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3">
                      <button
                        onClick={() => {
                          setSelectedCabin(item);
                          setOpenEdit(true);
                        }}
                        className="text-[#10B981] cursor-pointer"
                      >
                        Edit
                      </button><span className="text-[#7E7E7E]">|</span>
                      <button
                        onClick={() => { setSelectedId(item.id); setOpenDelete(true); }}
                        className="text-[#EF4444] cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredCabins.length === 0 && (
            <p className="text-center py-6 text-gray-400">
              No cabins found
            </p>
          )}
        </div>

        {/* Mobile cards — shown only on mobile */}
        <div className="block md:hidden space-y-3">
          {filteredCabins.length === 0 ? (
            <p className="text-center py-6 text-gray-400">No cabins found</p>
          ) : (
            filteredCabins.map((item, index) => (
              <MobileCabinCard
                key={item.id || index}
                item={item}
                highlight={search}
                onEdit={(cabin) => {
                  setSelectedCabin(cabin);
                  setOpenEdit(true);
                }}
                onDelete={(id) => {
                  setSelectedId(id);
                  setOpenDelete(true);
                }}
              />
            ))
          )}
        </div>
      </div>

      <CabinForm
        open={openEdit}
        setOpen={setOpenEdit}
        initialData={selectedCabin}
        cruises={cruises}
        cabinOptions={cabinOptions}
        deckOptions={deckOptions}
        onSave={(updatedCabin) => {
          editcabins(selectedCabin.id, updatedCabin);
        }}
      />
      <CabinForm
        open={openAdd}
        setOpen={setOpenAdd}
        initialData={null}
        cruises={cruises}
        cabinOptions={cabinOptions}
        deckOptions={deckOptions}
        onSave={(newCabin) => {
          addthecabins(newCabin);
        }}
      />
      <DeleteCabin
        open={openDelete}
        setOpen={setOpenDelete}
        onDelete={() => { deleteCabin(selectedId); setOpenDelete(false); }}
      />
      <SuccessModal
        open={openSuccessModal}
        setOpen={setOpenSuccessModal}
        title={successContent.title}
        message={successContent.message}
      />
      <DeleteModal
        open={openDeleteSuccess}
        setOpen={setOpenDeleteSuccess}
      />
    </div>
  );
}
