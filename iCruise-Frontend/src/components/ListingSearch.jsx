import { useMemo } from "react";
import { Search, X } from "lucide-react";
import SearchSuggest from "@/components/SearchSuggest";
import { buildEntries, matchesListing, suggest } from "@/utils/listingSearch";

/**
 * Cruise listing search with suggestions (admin and partner listings).
 *
 * As you type, it suggests the cruise names, destinations, starting points,
 * ports and IDs of the listings that match, with how many cruises each one
 * finds (see SearchSuggest for the list itself). Picking a suggestion
 * searches for it.
 *
 * items: listing rows ({ id, cruiseName, Destination, starting_point, cruisePort[] })
 * value / onChange: the search text, owned by the page (filter rows with
 *   matchesListing from utils/listingSearch)
 */

const KIND_LABEL = { name: "Cruise", destination: "Destination", start: "Starting point", port: "Port", id: "ID" };

export default function ListingSearch({ items, value, onChange, placeholder = "Search by cruise name, route, ID.." }) {
  const options = useMemo(
    () => buildEntries(items || []).map((entry) => ({ ...entry, kindLabel: KIND_LABEL[entry.kind] })),
    [items]
  );
  const countFor = (entry) => (items || []).filter((item) => matchesListing(item, entry.query)).length;

  return (
    <SearchSuggest
      value={value}
      onChange={onChange}
      options={options}
      suggest={suggest}
      countFor={countFor}
      countNoun="cruise"
      className="w-full sm:w-96 min-w-0"
    >
      {(input) => (
        <div className="flex items-center px-3 py-2 rounded-lg w-full min-w-0">
          <Search size={18} className="text-gray-400 shrink-0" />
          <input
            type="text"
            aria-label="Search cruises"
            placeholder={placeholder}
            className="ml-2 text-[#8C94A3] outline-none w-full min-w-0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            {...input}
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="Clear search"
              className="shrink-0 p-1 -mr-1 rounded text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}
    </SearchSuggest>
  );
}
