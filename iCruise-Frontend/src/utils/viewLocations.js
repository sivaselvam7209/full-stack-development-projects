// A cabin type's View / Location choices (Add/Edit Cruise form) for travelers.
// The standard ones have Arabic here; one a partner added is live-translated.
export const VIEW_LOCATION_AR = {
  "Interior":    "داخلية",
  "Window View": "إطلالة من نافذة",
  "Ocean View":  "إطلالة على البحر",
  "River View":  "إطلالة على النهر",
  "Balcony":     "شرفة",
  "Forward":     "مقدمة السفينة",
  "Midship":     "وسط السفينة",
  "Aft":         "مؤخرة السفينة",
};

export const viewLocationAr = (name) => VIEW_LOCATION_AR[name] || name;
