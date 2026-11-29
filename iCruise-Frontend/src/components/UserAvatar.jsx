import { useState } from "react";
import { Camera } from "lucide-react";

// First letters of the first two words of a name ("Gowtham Mohan" → "GM",
// Arabic names too); "?" when there's no name yet.
const initialsOf = (name) => {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words.slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase();
};

function AvatarFace({ name, src, size, className }) {
  const [broken, setBroken] = useState(false);
  const box = { width: size, height: size };
  const ring = "rounded-full shrink-0 ring-2 ring-white shadow-sm";
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name || ""}
        style={box}
        className={`${ring} object-cover bg-gray-100 ${className}`}
        onError={() => setBroken(true)}
      />
    );
  }
  // No photo (or it failed to load): initials, drawn here — no outside service
  return (
    <span
      role="img"
      aria-label={name || ""}
      style={{ ...box, fontSize: Math.max(10, Math.round(size * 0.4)) }}
      className={`${ring} inline-flex items-center justify-center bg-gradient-to-br from-[#3869EB] to-[#6C4CE0] text-white font-semibold leading-none select-none ${className}`}
    >
      {initialsOf(name)}
    </span>
  );
}

// Round profile picture: the photo when there is one, otherwise initials.
// Keyed on the photo so a new one gets a fresh load (and error) state.
export default function UserAvatar({ name, src, size = 32, className = "" }) {
  return <AvatarFace key={src || "initials"} name={name} src={src} size={size} className={className} />;
}

// The avatar as a "change photo" button: camera badge, a shade on hover, and a
// spinner while the new photo uploads.
export function EditableAvatar({ name, src, size = 48, busy = false, onClick, label }) {
  const badge = Math.max(18, Math.round(size * 0.36));
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      title={label}
      className="relative shrink-0 rounded-full group cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3869EB] focus-visible:ring-offset-2"
    >
      <UserAvatar name={name} src={src} size={size} />
      <span className="absolute inset-0 rounded-full bg-black/0 group-hover:bg-black/20 transition-colors" />
      <span
        style={{ width: badge, height: badge }}
        className="absolute -bottom-0.5 -end-0.5 rounded-full bg-[#3869EB] text-white ring-2 ring-white flex items-center justify-center shadow"
      >
        <Camera size={Math.round(badge * 0.55)} />
      </span>
      {busy && (
        <span className="absolute inset-0 rounded-full bg-black/45 flex items-center justify-center">
          <span className="w-1/3 h-1/3 border-2 border-white border-t-transparent rounded-full animate-spin" />
        </span>
      )}
    </button>
  );
}
