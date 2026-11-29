import ArabicDatePicker from "../../components/ArabicDatePicker";

// Was a native <input type="date"> — its calendar popup is rendered by the
// browser/OS as a floating overlay outside the page's layout, so on a narrow
// screen it can render partly or fully off-screen with no way for our CSS to
// constrain it. Swapped for the same self-built, viewport-safe calendar used
// elsewhere in the app.
export default function DateFilter({ onDateChange, initialDate = "" }) {
  return (
    <ArabicDatePicker
      value={initialDate}
      onChange={(iso) => onDateChange?.(iso)}
      placeholder="Pick Date"
      className="w-[160px] border border-blue-600 px-4 py-2 rounded-lg text-sm bg-white text-gray-600"
    />
  );
}
