import { Dialog } from "@headlessui/react";
import { X } from "lucide-react";
import { useEffect, useState } from "react";

const amenitiesList = [
  "TV",
  "Wi-fi",
  "Air Conditioning",
  "Sea Balcony View",
  "Room Service",
];

export default function CabinForm({ open, setOpen, initialData, onSave, cruises=[],  cabinOptions = [], deckOptions=[],}) {
  const isEdit = Boolean(initialData);

  const [form, setForm] = useState({
    cruise: "",
    cabinType: "",
    deckType: "",
    capacity: 2,
    description: "",
    amenities: [],
    basePrice: 1150,
    totalPrice: 1250,
    totalCabins: 20,
    availableCabins: 12,
    status: "Active",
  });

  useEffect(() => {
    if (initialData) {
      setForm((prev) => ({ ...prev, ...initialData }));
    }
  }, [initialData]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleAmenity = (item) => {
    setForm((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(item)
        ? prev.amenities.filter((a) => a !== item)
        : [...prev.amenities, item],
    }));
  };

  const handleSubmit = () => {
     if(!form.cruise){
                    alert("Please Choose Cruise");
                    return;
                  }
    const payload={
      cruise:Number(form.cruise),
      cabin_type:form.cabinType,
      deck:form.deckType,
      capacity:Number(form.capacity),
      description:form.description,
      aminites:form.amenities,
      baseprice:Number(form.basePrice),
      totalprice:Number(form.totalPrice),
      totalcabins:Number(form.totalCabins),
      availablecabins:Number(form.availableCabins),
      status:form.status
    }

    onSave(payload);
    setOpen(false);
  };

  return (
    <Dialog open={open} onClose={() => setOpen(false)} className="relative z-50">
      <div className="fixed inset-0 bg-black/40" />

      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="w-full max-w-4xl bg-white rounded-2xl shadow-xl">

          {/* Header */}
          <div className="flex justify-between items-center px-6 py-4 border-b">
            <h2 className="text-lg font-semibold">
              {isEdit ? "Edit Cabin" : "Add New Cabin"}
            </h2>
            <X onClick={() => setOpen(false)} className="cursor-pointer" />
          </div>

          {/* Body */}
          <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">

            {/* Row 1 */}
            <div className="grid grid-cols-3 gap-4">
              <Field label="Choose Cruise">
                <select
                  className="input"
                  value={form.cruise}
                  onChange={(e) => handleChange("cruise", e.target.value)}
                >
                  <option>Choose Cruise</option>
                  {cruises.map((cruise)=>(
                    <option key={cruise.id} value={cruise.id}>
                      {cruise.cruiseName}
                    </option>
                  ))}

                </select>

              </Field>
            </div>

            <div className="grid grid-cols-3 gap-4">

              <Field label="Cabin Type">
                <select
                  className="input"
                  value={form.cabinType}
                  onChange={(e) => handleChange("cabinType", e.target.value)}
                >
                   <option value="">Choose Cabin</option>
                  {cabinOptions.map((cabin)=>(
                    <option key={cabin.id} value={cabin.cabinName}>
                      {cabin.cabinName}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Deck Type">
                <select
                  className="input"
                  value={form.deckType}
                  onChange={(e) => handleChange("deckType", e.target.value)}
                >
                  <option value="">Choose Deck</option>
                  {deckOptions.map((deck)=>(
                    <option key={deck.id} value={deck.Name}>
                      {deck.Name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {/* Capacity */}
            <div className="grid grid-cols-3 gap-4">
              <Field label="Capacity">
                <input
                  type="number"
                  className="input"
                  value={form.capacity}
                  onChange={(e) => handleChange("capacity", e.target.value)}
                />
              </Field>
            </div>

            {/* Description */}
            <Field label="Description">
              <textarea
                className="input h-24"
                value={form.description}
                onChange={(e) => handleChange("description", e.target.value)}
              />
            </Field>

            {/* Amenities */}
            <div>
              <p className="label">Amenities</p>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {amenitiesList.map((item) => (
                  <label key={item} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.amenities.includes(item)}
                      onChange={() => toggleAmenity(item)}
                    />
                    {item}
                  </label>
                ))}
              </div>
            </div>

            {/* Pricing */}
            <div>
              <p className="label mb-2">Pricing</p>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Base Price">
                  <input
                    className="input"
                    value={form.basePrice}
                    onChange={(e) => handleChange("basePrice", e.target.value)}
                  />
                </Field>

                <Field label="Total Price">
                  <input
                    className="input"
                    value={form.totalPrice}
                    onChange={(e) => handleChange("totalPrice", e.target.value)}
                  />
                </Field>
              </div>
            </div>

            {/* Availability */}
            <div>
              <p className="label mb-2">Availability</p>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Total Cabins">
                  <input
                    className="input"
                    value={form.totalCabins}
                    onChange={(e) => handleChange("totalCabins", e.target.value)}
                  />
                </Field>

                <Field label="Available">
                  <input
                    className="input"
                    value={form.availableCabins}
                    onChange={(e) =>
                      handleChange("availableCabins", e.target.value)
                    }
                  />
                </Field>
              </div>
            </div>

            {/* Status */}
            <div>
              <p className="label mb-2">Status</p>
              <div className="flex gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={form.status === "Active"}
                    onChange={() => handleChange("status", "Active")}
                  />
                  Active
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={form.status === "Inactive"}
                    onChange={() => handleChange("status", "Inactive")}
                  />
                  Inactive
                </label>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 px-6 py-4 border-t">
            <button
              onClick={() => setOpen(false)}
              className="px-4 py-2 border rounded-lg"
            >
              Cancel
            </button>

            <button
              onClick={handleSubmit}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg"
            >
             Save Cabin
            </button>
          </div>
        </Dialog.Panel>
      </div>

      {/* Styles */}
      <style>
        {`
          .label {
            font-size: 13px;
            font-weight: 500;
            color: #374151;
          }

          .input {
            width: 100%;
            border: 1px solid #e5e7eb;
            padding: 10px 12px;
            border-radius: 10px;
            font-size: 14px;
            margin-top: 6px;
            outline: none;
          }

          .input:focus {
            border-color: #3b82f6;
            box-shadow: 0 0 0 2px #dbeafe;
          }
        `}
      </style>
    </Dialog>
  );
}

/* Reusable Field Wrapper */
function Field({ label, children }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
