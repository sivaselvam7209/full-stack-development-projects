import { useState, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { FaRegEdit } from "react-icons/fa";
import { MdGroups2 } from "react-icons/md";
import {
  FaCrown, FaShip, FaStar, FaHeart, FaBolt,
  FaUsers, FaUser, FaMountain, FaUmbrella, FaUmbrellaBeach,
  FaMusic, FaCamera, FaLeaf, FaSnowflake, FaSun,
  FaBriefcase, FaGem, FaGraduationCap, FaFish, FaCompass,
  FaAnchor, FaWineGlass, FaUtensils, FaDumbbell, FaPaw,
  FaGift, FaBaby, FaLock, FaGlobe, FaPalette, FaPersonHiking,
} from "react-icons/fa6";
import TravelModal from "./TravelModal";
import SuccessPage from "./SuccessPage";
import MobileSettingsListCard from "@/components/mobile_screens/MobileSettingsListCard";

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

const DEFAULT_ICON = <FaStar className="text-gray-400" />;

const ICON_MAP = {
  // Luxury / VIP
  luxury:       <FaCrown />,   premium:     <FaCrown />,
  elite:        <FaCrown />,   royal:       <FaCrown />,
  crown:        <FaCrown />,   vip:         <FaGem />,
  gem:          <FaGem />,

  // Family / Groups
  family:       <MdGroups2 />, group:       <FaUsers />,
  groups:       <MdGroups2 />, team:        <FaUsers />,
  friends:      <FaUsers />,   social:      <FaUsers />,
  outing:       <FaUsers />,   corporate:   <FaBriefcase />,

  // Solo
  solo:         <FaUser />,    single:      <FaUser />,

  // Romance / Heart
  romantic:     <FaHeart />,   romance:     <FaHeart />,
  honeymoon:    <FaHeart />,   couple:      <FaHeart />,
  couples:      <FaHeart />,   wedding:     <FaHeart />,
  anniversary:  <FaHeart />,   love:        <FaHeart />,
  heart:        <FaHeart />,

  // Adventure / Outdoor
  adventure:    <FaMountain />, mountain:   <FaMountain />,
  hiking:       <FaPersonHiking />, expedition: <FaCompass />,
  explorer:     <FaCompass />, safari:      <FaCompass />,
  backpacking:  <FaPersonHiking />,

  // Nature / Eco
  nature:       <FaLeaf />,    jungle:      <FaLeaf />,
  forest:       <FaLeaf />,    eco:         <FaLeaf />,
  wildlife:     <FaPaw />,     pet:         <FaPaw />,
  spring:       <FaLeaf />,    autumn:      <FaLeaf />,
  blossom:      <FaLeaf />,

  // Relaxation / Wellness
  relaxation:   <FaUmbrellaBeach />, relax: <FaUmbrellaBeach />,
  wellness:     <FaBolt />,    spa:         <FaBolt />,
  meditation:   <FaBolt />,    detox:       <FaBolt />,

  // Fitness / Sports
  fitness:      <FaDumbbell />, sport:      <FaDumbbell />,
  sports:       <FaDumbbell />, gym:        <FaDumbbell />,

  // Beach / Tropical
  beach:        <FaUmbrellaBeach />, tropical: <FaSun />,
  island:       <FaShip />,    summer:      <FaSun />,
  desert:       <FaSun />,     sunshine:    <FaSun />,
  seasonal:     <FaSun />,     sun:         <FaSun />,

  // Winter / Arctic
  arctic:       <FaSnowflake />, winter:    <FaSnowflake />,
  snow:         <FaSnowflake />,

  // Water / Sea
  sailing:      <FaAnchor />,  sail:        <FaAnchor />,
  yacht:        <FaShip />,    ship:        <FaShip />,
  cruise:       <FaShip />,    ocean:       <FaShip />,
  river:        <FaShip />,    sea:         <FaShip />,
  diving:       <FaFish />,    fishing:     <FaFish />,
  snorkeling:   <FaFish />,    fish:        <FaFish />,
  anchor:       <FaAnchor />,  boat:        <FaShip />,

  // Culture / Heritage
  cultural:     <FaGlobe />,   culture:     <FaGlobe />,
  heritage:     <FaGlobe />,   historical:  <FaGlobe />,
  ancient:      <FaGlobe />,   wonders:     <FaGlobe />,
  religious:    <FaGlobe />,   globe:       <FaGlobe />,

  // Food & Dining
  food:         <FaUtensils />, dining:     <FaUtensils />,
  culinary:     <FaUtensils />, chef:       <FaUtensils />,
  restaurant:   <FaUtensils />, wine:       <FaWineGlass />,
  nightlife:    <FaWineGlass />,

  // Music / Entertainment
  music:        <FaMusic />,   party:       <FaMusic />,
  festival:     <FaMusic />,   carnival:    <FaStar />,
  entertainment:<FaStar />,

  // Photography / Art
  photography:  <FaCamera />,  photo:       <FaCamera />,
  instagram:    <FaCamera />,  camera:      <FaCamera />,
  art:          <FaPalette />, creative:    <FaPalette />,
  painting:     <FaPalette />,

  // Education
  educational:  <FaGraduationCap />, education: <FaGraduationCap />,
  learning:     <FaGraduationCap />, science:   <FaGraduationCap />,
  school:       <FaGraduationCap />,

  // Business / Work
  business:     <FaBriefcase />, work:      <FaBriefcase />,
  remote:       <FaBriefcase />, office:    <FaBriefcase />,

  // Celebration
  birthday:     <FaGift />,    celebration: <FaGift />,
  gift:         <FaGift />,    anniversary: <FaHeart />,

  // Kids / Senior
  kids:         <FaBaby />,    children:    <FaBaby />,
  baby:         <FaBaby />,    senior:      <FaUser />,

  // Private / Lock
  private:      <FaLock />,    charter:     <FaLock />,
  exclusive:    <FaLock />,

  // Defaults
  shopping:     <FaStar />,    star:        <FaStar />,
  bolt:         <FaBolt />,    budget:      <FaStar />,
  fun:          <FaStar />,    function:    <FaBriefcase />,
};

function IconCell({ icon, name }) {
  if (icon?.startsWith("/uploads/") || icon?.startsWith("/api/uploads/")) {
    // Normalise: strip leading /api so ${BASE_URL}${path} resolves correctly
    const iconPath = icon.startsWith("/api/") ? icon.slice(4) : icon;
    return (
      <img
        src={`${BASE_URL}${iconPath}`}
        alt="icon"
        className="w-8 h-8 object-cover rounded"
        onError={(e) => { e.currentTarget.style.display = "none"; }}
      />
    );
  }
  const iconKey = icon?.toLowerCase() || "";
  const nameKey = (name || "").toLowerCase();
  const matched =
    ICON_MAP[iconKey] ??
    Object.entries(ICON_MAP).find(([k]) => nameKey.includes(k))?.[1] ??
    DEFAULT_ICON;
  return <span className="text-lg">{matched}</span>;
}

// ── Validation ────────────────────────────────────────────────────

const NAME_MIN = 3, NAME_MAX = 100;

function hasSequentialLetters(v) {
  const s = v.toLowerCase().replace(/[^a-z]/g, "");
  for (let i = 0; i <= s.length - 4; i++) {
    if (
      s.charCodeAt(i + 1) - s.charCodeAt(i) === 1 &&
      s.charCodeAt(i + 2) - s.charCodeAt(i + 1) === 1 &&
      s.charCodeAt(i + 3) - s.charCodeAt(i + 2) === 1
    ) return true;
  }
  return false;
}

function hasRepeatedChars(v) {
  return /(.)\1{2,}/i.test(v);
}

function validateName(v) {
  if (!v?.trim()) return "Style name is required";
  if (!/^[A-Za-z0-9 &]+$/.test(v)) return "Only letters, numbers, spaces and & are allowed";
  if (!/[A-Za-z]/.test(v)) return "Name must contain at least one letter";
  if (/^[0-9 ]+$/.test(v.trim())) return "Name cannot be numbers only";
  if (hasRepeatedChars(v)) return "Name cannot have 3 or more repeated characters";
  if (hasSequentialLetters(v)) return "Please enter a valid name (e.g. avoid abcdef)";
  if (v.trim().length < NAME_MIN) return `Name must be at least ${NAME_MIN} characters`;
  if (v.trim().length > NAME_MAX) return `Name must be at most ${NAME_MAX} characters`;
  return "";
}

// ── Component ─────────────────────────────────────────────────────

export default function TravelList({ onClose, onNext, onBack, isFirst }) {
  const [openForm, setOpenForm]         = useState(false);
  const [openSuccess, setOpenSuccess]   = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [travel, setTravel]             = useState([]);
  const [editData, setEditData]         = useState(null);
  const [loading, setLoading]           = useState(false);
  const [form, setForm]                 = useState({ name: "", status: "Active" });
  const [nameError, setNameError]       = useState("");
  const [iconFile, setIconFile]         = useState(null);

  const fetchTravelStyles = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/travel-styles?skip=0&limit=100`, {
        headers: { accept: "application/json" }, credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();
      setTravel(data.map((item) => ({
        id:     item.id,
        name:   item.name,
        icon:   item.icon || null,
        status: item.is_active ? "Active" : "Inactive",
      })));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchTravelStyles(); }, []);

  // Show ALL travel styles (active + inactive) so inactive ones remain visible
  const activeItems = travel;

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This action cannot be undone.`)) return;
    try {
      const res = await fetch(`${BASE_URL}/travel-styles/${item.id}`, {
        method: "DELETE",
        headers: { accept: "application/json" },
        credentials: "include",
      });
      // 204 No Content = success
      if (res.status !== 204 && !res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || "Failed to delete."); }
      await fetchTravelStyles();
    } catch (err) { alert(err.message || "Failed to delete."); }
  };

  const handleAdd = () => {
    setEditData(null);
    setForm({ name: "", status: "Active" });
    setNameError("");
    setIconFile(null);
    setOpenForm(true);
  };

  const handleEdit = (item) => {
    setEditData(item);
    setForm({ name: item.name, status: item.status, existingIcon: item.icon });
    setNameError("");
    setIconFile(null);
    setOpenForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ne = validateName(form.name);
    if (ne) { setNameError(ne); return; }

    const payload = {
      name:      form.name.trim(),
      is_active: form.status === "Active",
    };

    try {
      let res;
      if (editData) {
        res = await fetch(`${BASE_URL}/travel-styles/${editData.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", accept: "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch(`${BASE_URL}/travel-styles`, {
          method: "POST",
          headers: { "Content-Type": "application/json", accept: "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        });
      }

      if (!res.ok) {
        const err = await res.json();
        alert(err?.detail?.[0]?.msg || err?.detail || "Something went wrong.");
        return;
      }

      const saved = await res.json();
      const styleId = editData ? editData.id : saved.id;  // always use known id on edit

      // upload icon if file selected
      if (iconFile) {
        const fd = new FormData();
        fd.append("icon", iconFile);
        const iconRes = await fetch(`${BASE_URL}/travel-styles/${styleId}/upload-icon`, {
          method: "POST", credentials: "include", body: fd,
        });
        if (!iconRes.ok) {
          const e = await iconRes.json().catch(() => ({}));
          alert(e.detail || "Icon upload failed. Please try again.");
        }
      }

      setSuccessMessage(editData ? "Travel style updated successfully." : "Travel style added successfully.");
      setOpenForm(false);
      setOpenSuccess(true);
      fetchTravelStyles();
    } catch (err) {
      console.error(err);
      alert("Network error. Please try again.");
    }
  };

  return (
    <div className="p-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h3 className="font-semibold text-xl">Travel Styles</h3>
          <button onClick={handleAdd} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm cursor-pointer">
            <Plus size={16} /> Add Travel Style
          </button>
        </div>

        <div className="hidden md:block overflow-x-auto border border-gray-100 rounded-xl">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
          ) : (
            <table className="w-full text-sm min-w-[550px]">
              <thead className="bg-gray-50">
                <tr className="text-xs font-semibold text-gray-600 uppercase tracking-wide text-left">
                  <th className="px-4 py-3">Style Name</th>
                  <th className="px-4 py-3">Icon</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeItems.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-gray-400">No travel styles found.</td></tr>
                ) : activeItems.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium">{item.name}</td>
                    <td className="px-4 py-3"><IconCell icon={item.icon} name={item.name} /></td>
                    <td className="px-4 py-3">
                      <span className={`px-4 py-1.5 rounded-md text-xs font-semibold ${item.status === "Active" ? "bg-blue-600 text-white" : "bg-gray-300 text-gray-600"}`}>
                        {item.status === "Active" ? "Active" : "In active"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => handleEdit(item)} className="text-blue-600 hover:text-blue-800">
                          <FaRegEdit size={16} />
                        </button>
                        <button onClick={() => handleDelete(item)} className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-400 rounded p-1" title="Delete">
                          <Trash2 size={16} className="text-red-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="block md:hidden">
          {loading ? (
            <div className="py-12 text-center text-gray-400 text-sm">Loading...</div>
          ) : activeItems.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">No travel styles found.</div>
          ) : (
            activeItems.map((item) => (
              <MobileSettingsListCard
                key={item.id}
                title={item.name}
                secondaryLabel="Icon"
                secondaryValue={<IconCell icon={item.icon} name={item.name} />}
                status={item.status === "Active" ? "Active" : "Inactive"}
                onEdit={() => handleEdit(item)}
                onDelete={() => handleDelete(item)}
                deleteTitle="Delete"
              />
            ))
          )}
        </div>

      <div className="flex justify-end gap-4 mt-6">
        <button onClick={onBack} className="border border-[#2563EB] text-[#2563EB] px-4 py-2 rounded-lg text-sm">Back</button>
        <button onClick={onNext} className="bg-[#2563EB] text-white px-4 py-2 rounded-lg text-sm">Next</button>
      </div>

      <TravelModal
        open={openForm}
        onClose={() => setOpenForm(false)}
        editData={editData}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        nameError={nameError}
        onNameChange={(v) => { setForm((f) => ({ ...f, name: v })); setNameError(validateName(v)); }}
        iconFile={iconFile}
        setIconFile={setIconFile}
      />

      <SuccessPage open={openSuccess} onClose={() => setOpenSuccess(false)} title="Congratulations!" message={successMessage} />
    </div>
  );
}
