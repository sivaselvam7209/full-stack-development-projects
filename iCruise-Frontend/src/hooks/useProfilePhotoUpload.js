import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  PROFILE_PHOTO_EVENT, PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_TYPES,
} from "../utils/profileImage";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

// Change the signed-in traveler's profile photo (the same upload the admin /
// partner top bar uses). `choose()` opens the file picker; spread `inputProps`
// on a hidden <input>. A saved photo is announced with PROFILE_PHOTO_EVENT, so
// every avatar on screen (top bar, Profile tab) updates at once.
export default function useProfilePhotoUpload() {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choose = () => {
    if (busy) return;
    setError("");
    inputRef.current?.click();
  };

  const onChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";   // so picking the same file again still works
    if (!file) return;
    if (!PROFILE_PHOTO_TYPES.includes(file.type)) { setError(t("dt_photo_type_err")); return; }
    if (file.size > PROFILE_PHOTO_MAX_BYTES) { setError(t("dt_photo_size_err")); return; }
    setError("");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${BASE}/auth/me/upload-photo`, { method: "POST", credentials: "include", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.profile_image) throw new Error(data.detail || "upload failed");
      window.dispatchEvent(new CustomEvent(PROFILE_PHOTO_EVENT, { detail: data.profile_image }));
    } catch {
      setError(t("dt_photo_upload_err"));
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    error,
    choose,
    // visually hidden but not display:none — some mobile browsers won't open a
    // picker for a display:none input
    inputProps: {
      ref: inputRef, type: "file", accept: PROFILE_PHOTO_TYPES.join(","), onChange,
      className: "sr-only", tabIndex: -1, "aria-hidden": true,
    },
  };
}
