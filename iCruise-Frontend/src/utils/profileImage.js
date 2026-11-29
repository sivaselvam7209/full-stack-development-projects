const BASE = import.meta.env.VITE_API_BASE_URL || "";

// A stored profile photo path ("uploads/profiles/…") → its URL. Same rule as
// the admin / partner top bar, so it works both against the API directly and
// behind the Docker nginx proxy (/api/uploads/…).
export const profileImageUrl = (path) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${BASE.replace(/\/+$/, "")}/${String(path).replace(/^\/+/, "")}`;
};

// What a profile photo may be (the server checks the same, up to 5 MB)
export const PROFILE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

// Fired when the traveler changes their photo, so every avatar on screen updates
export const PROFILE_PHOTO_EVENT = "icruise:profile-photo";
