/**
 * PartnerCruiseRequestModal
 * The partner's Add / Edit Cruise form. It is the same form the admin uses
 * (pages/dashboard/AddEditList.jsx) in "partner" mode: instead of saving
 * straight to the listings it submits an add / edit request to
 * /partner/cruise-requests/* for the admin to review.
 */
import CruiseModal from "@/pages/dashboard/AddEditList";

export default function PartnerCruiseRequestModal({ open, setOpen, editData, onRequestSubmitted }) {
  return (
    <CruiseModal
      mode="partner"
      open={open}
      setOpen={setOpen}
      editData={editData}
      onRequestSubmitted={onRequestSubmitted}
    />
  );
}
