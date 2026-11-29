import { useState, useRef, useEffect, lazy, Suspense } from "react";
const CruiseMappingTable = lazy(() => import("./Cruise_mapping_table"));
import { Link, useNavigate } from "react-router-dom";
import icruiseLogo from "../assets/icruise-logo.png";
import dropdownIcon from "../assets/dropdown.png";
import langArrow from "../assets/lang-arrow.png";
import langIcon from "../assets/lang-icon.png";
import logoutIcon from "../assets/logout.png";
import { useTranslation } from "react-i18next";
import { arDest, arCruiseLine } from "../utils/arMaps";

export default function Header() {

  const [menuOpen, setMenuOpen] = useState(false);
  const [showDebugTable, setShowDebugTable] = useState(false);
  const [cruiseOpen, setCruiseOpen] = useState(false);
  const [destOpen, setDestOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [cruises, setCruises] = useState([]);
  const [error, setError] = useState(false);
  const [mobileCruiseOpen, setMobileCruiseOpen] = useState(false);
  const [mobileDestOpen, setMobileDestOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const dropdownRef = useRef(null);
  const cruiseRef = useRef(null);
  const destRef = useRef(null);
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const navigate = useNavigate();

  // Dashboard button: go straight to the traveller dashboard if logged in,
  // otherwise send to login and return to the dashboard after signing in.
  const goToDashboard = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/me`, { credentials: "include" });
      if (res.ok) {
        navigate("/dashboardTraveller");
        return;
      }
    } catch { /* fall through to login */ }
    navigate("/login?redirect=" + encodeURIComponent("/dashboardTraveller"));
  };

  // Login/Signup only make sense for a guest — hide them once a session is
  // active, and re-check on tab focus so they come back right after logout
  // or when the session expires.
  useEffect(() => {
    const checkSession = () => {
      fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/me`, { credentials: "include" })
        .then((r) => setIsLoggedIn(r.ok))
        .catch(() => setIsLoggedIn(false));
    };
    checkSession();
    window.addEventListener("focus", checkSession);
    return () => window.removeEventListener("focus", checkSession);
  }, []);

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_BASE_URL}/cruises/public`, { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to fetch");
        return r.json();
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setCruises(data);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        setError(true);
      });
  }, []);

    useEffect(()=>{
      document.dir=i18n.language=== "ar"?"rtl" :"ltr";
    },[i18n.language])

    // The footer's "Cruises" link opens this same dropdown.
    useEffect(() => {
      const openCruises = () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setCruiseOpen(true);
      };
      window.addEventListener("open-cruises-dropdown", openCruises);
      return () => window.removeEventListener("open-cruises-dropdown", openCruises);
    }, []);
     
    useEffect(() => {
        const handleClickOutside = (event) => {
          if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
            setLangOpen(false);
          }
           if (cruiseRef.current && !cruiseRef.current.contains(event.target)) {
              setCruiseOpen(false);
            }

            if (destRef.current && !destRef.current.contains(event.target)) {
              setDestOpen(false);
            }

                };
                document.addEventListener("mousedown", handleClickOutside);
                return () => document.removeEventListener("mousedown", handleClickOutside);
              }, []);


  return (
    <>
    <header className="w-full bg-white border-b border-gray-200 relative">

      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-10 flex items-center justify-between h-[70px]">

        {/* Logo */}
        <div className="flex items-center gap-2">

          <img src={icruiseLogo} alt="logo" className="h-8 md:h-10 w-auto" />

          <div className="flex flex-col leading-none">
            <span className="text-[16px] md:text-[18px] font-semibold text-[#2563EB]">
              {t("iCruiseEgypt")}
            </span>

            <span
              className="text-[11px] md:text-[13px] text-[#404040] pt-2 cursor-pointer hover:text-blue-500 select-none"
              title="Debug: View cruise mappings"
              onClick={() => setShowDebugTable(true)}
            >
              {t("AI-Powered")}
            </span>
          </div>

        </div>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-10 text-[15px] text-[#212832]">

          <Link to="/" className=" ">
            {t("Home")}
          </Link>

          <button
            type="button"
            onClick={goToDashboard}
            className="cursor-pointer bg-transparent border-none p-0 text-[15px] text-[#212832] font-normal outline-none focus-visible:ring-2 focus-visible:ring-[#0160B5] rounded"
          >
            {t("Dashboard")}
          </button>
      {/* Cruises part */}
          <div className="relative" ref={cruiseRef}>

          <button
            type="button"
            tabIndex={0}
            className="flex items-center gap-1 cursor-pointer bg-transparent focus:outline-none focus:ring-2 focus:ring-[#0160B5] rounded px-1"
            onClick={() => setCruiseOpen(prev => !prev)}
            onKeyDown={(e) => { if (e.key === "Escape") setCruiseOpen(false); }}
            aria-haspopup="true"
            aria-expanded={cruiseOpen}
          >
            {t("Cruises")}
           <img
              src={dropdownIcon}
              alt=""
              className={`w-3 h-2 transform transition-transform duration-200 ${
                cruiseOpen ? "rotate-180" : "rotate-0"
              }`}
            />
          </button>

          {cruiseOpen && (
            <div className={`absolute top-11 w-[700px] max-w-[calc(100vw-2rem)] bg-[#B6C3D3] rounded-md shadow-lg p-8 z-50 ${isAr ? "right-0" : "left-0"}`}>
              {error ? (
                <p className="text-sm text-red-600 text-start py-4 font-medium">
                  {isAr ? "فشل تحميل الرحلات البحرية. يرجى المحاولة مرة أخرى لاحقاً." : "Failed to load cruises. Please try again later."}
                </p>
              ) : cruises.length === 0 ? (
                <p className="text-sm text-gray-500 text-start py-4">
                  {isAr ? "لا توجد رحلات متاحة حالياً." : "No cruises available yet."}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 text-gray-800">
                  {(() => {
                    const groups = cruises.reduce((acc, c) => {
                      const key = c.cruise_line || "Other";
                      if (!acc[key]) acc[key] = [];
                      acc[key].push(c);
                      return acc;
                    }, {});
                    return Object.entries(groups).map(([line, items]) => (
                      <div key={line} className="text-start">
                        <h3 className="font-semibold mb-3 text-[#0160B5] text-start">
                          {isAr ? (items[0]?.cruise_line_ar || arCruiseLine(line)) : line}
                        </h3>
                        <ul className="space-y-3 text-sm">
                          {items.map((c) => (
                            <li key={c.id} className="text-start">
                              <Link
                                to={`/explore?cruise=${c.id}`}
                                onClick={() => setCruiseOpen(false)}
                                className="block cursor-pointer hover:text-[#0160B5] transition-colors text-start"
                              >
                                <span className="font-medium block">
                                  {isAr ? (c.name_ar || c.name) : c.name}
                                </span>
                                {c.destination && (
                                  <span className="block text-[11px] text-gray-500 mt-0.5 text-start">
                                    {isAr ? (c.destination_ar || arDest(c.destination)) : c.destination}
                                  </span>
                                )}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
          )}

        </div>

            {/* Destination dropdown */}
            <div className="relative" ref={destRef}>

              {/* Menu Button */}
              <button
                type="button"
                tabIndex={0}
                className="flex items-center gap-1 cursor-pointer bg-transparent focus:outline-none focus:ring-2 focus:ring-[#0160B5] rounded px-1"
                onClick={() => setDestOpen(prev => !prev)}
                onKeyDown={(e) => { if (e.key === "Escape") setDestOpen(false); }}
                aria-haspopup="true"
                aria-expanded={destOpen}
              >
                {t("Destinations")}
                <img
                  src={dropdownIcon}
                  alt=""
                  className={`w-3 h-2 transform transition-transform duration-200 ${
                    destOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Dropdown */}
              {destOpen && (
                <div className={`absolute top-11 z-50 ${isAr ? "right-0" : "left-0"}`}>
                  <div className="bg-white rounded-xl shadow-lg border border-gray-100 min-w-[200px] overflow-hidden">
                    {(() => {
                      const destMap = new Map();
                      cruises.forEach(c => {
                        if (c.destination && !destMap.has(c.destination)) {
                          destMap.set(c.destination, c.destination_ar || arDest(c.destination));
                        }
                      });
                      return destMap.size > 0
                        ? [...destMap.entries()].map(([dest, destAr]) => (
                            <Link
                              key={dest}
                              to={`/explore?destination=${encodeURIComponent(dest)}`}
                              onClick={() => setDestOpen(false)}
                              className="block px-5 py-3 text-sm text-gray-700 cursor-pointer hover:bg-[#0160B5] hover:text-white transition-colors text-start font-medium"
                            >
                              {isAr ? destAr : dest}
                            </Link>
                          ))
                        : (
                          <div className="px-5 py-3 text-sm text-gray-400 text-start">
                            {isAr ? "لا توجد وجهات بعد" : "No destinations yet"}
                          </div>
                        );
                    })()}
                  </div>
                </div>
              )}

            </div>

          <Link to="/about" className=" ">
            {t("About Us")}
          </Link>

          <a href="#footer-contact" className=" ">
            {t("Contact")}
          </a>

        </nav>

        {/* Right Section */}
        <div className="flex items-center gap-3 md:gap-4">

        {/* Language Section */}
          <div className="hidden lg:flex relative" ref={dropdownRef}>
            <button
              type="button"
              className="flex items-center gap-1 text-[#212832] cursor-pointer select-none bg-transparent focus:outline-none focus:ring-2 focus:ring-[#0160B5] rounded px-1"
              onClick={() => setLangOpen(!langOpen)}
              onKeyDown={(e) => { if (e.key === "Escape") setLangOpen(false); }}
              aria-haspopup="true"
              aria-expanded={langOpen}
            >
              <img src={langIcon} alt="" className="w-3 h-3" />
              <span className="text-sm font-medium tracking-wide">
                EN <span className="text-gray-400">|</span> AR
              </span>
              <img
                src={langArrow}
                alt=""
                className={`w-3 h-2 transform transition-transform duration-200 ${
                  langOpen ? "rotate-180" : "rotate-0"
                }`}
              />
            </button>

            {langOpen && (
              <div className="absolute top-full mt-3 left-1/2 -translate-x-1/2 w-36 bg-white border border-gray-200 rounded-xl shadow-lg z-50">
                <div
                  className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-white border-l border-t border-gray-200 rotate-45"
                  style={{ zIndex: 1 }}
                />
                <ul className="flex flex-col py-1 relative z-10">
                  {[
                    { code: "en", label: "EN - ENGLISH" },
                    { code: "ar", label: "AR - ARABIC" },
                  ].map((lang) => (
                    <li
                      key={lang.code}
                      className={`px-4 py-2.5 text-sm cursor-pointer hover:bg-[#D9E7F9] transition-colors first:rounded-t-xl last:rounded-b-xl ${
                        i18n.language === lang.code
                          ? "bg-[#D9E7F9] text-[#0160B5] font-semibold"
                          : "text-gray-700"
                      }`}
                      onClick={() => {
                        i18n.changeLanguage(lang.code);
                        setLangOpen(false);
                      }}
                    >
                      {lang.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Login / Signup — a logged-in user has no use for these, so they stay out of the
              way. The slot is still there to hover over: moving the cursor over it briefly
              reveals the buttons with a pulsing zoom so the area doesn't look broken/empty. */}
          <div className={`group flex items-center gap-3 md:gap-4 ${isLoggedIn ? "" : "contents"}`}>
            <div className="hidden sm:flex">
              <Link
                to="/login"
                className={`flex items-center gap-2 border border-gray-300 px-3 md:px-4 py-2 rounded-md text-sm text-gray-700 hover:border-[#0160B5] hover:text-[#0160B5] transition ${
                  isLoggedIn ? "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-hover:animate-zoom-pulse" : ""
                }`}
              >
                <img src={logoutIcon} alt="" className="w-4 h-4" />
                {t("Login")}
              </Link>
            </div>

            <div>
              <Link
                to="/signup"
                className={`bg-[#0160B5] text-white px-3 md:px-4 py-2 rounded-md text-sm hover:bg-[#0149a0] transition ${
                  isLoggedIn ? "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-hover:animate-zoom-pulse" : ""
                }`}
              >
                {t("Signup")}
              </Link>
            </div>
          </div>

          {/* Mobile Menu Icon */}
         <button
            type="button"
            className="lg:hidden flex flex-col justify-center items-center w-8 h-8 gap-[5px]"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Menu"
            aria-expanded={menuOpen}
          >
            <span className="block w-6 h-[2px] bg-gray-800"></span>
            <span className="block w-6 h-[2px] bg-gray-800"></span>
            <span className="block w-6 h-[2px] bg-gray-800"></span>
          </button>

        </div>

      </div>

      {/* Mobile / Tablet Menu */}
      {menuOpen && (

        <div className="lg:hidden bg-white border-t border-gray-200 shadow-md">

          <div className="flex flex-col px-6 py-4 gap-4 text-[#212832]">

            <Link to="/" className=" ">
              {t("Home")}
            </Link>

            <button
              type="button"
              onClick={() => { setMenuOpen(false); goToDashboard(); }}
              className="text-start cursor-pointer bg-transparent border-none p-0 text-[#212832] outline-none"
            >
              {t("Dashboard")}
            </button>

            <div
              className="flex items-center gap-2 cursor-pointer"
              onClick={() => setMobileCruiseOpen((p) => !p)}
            >
              {t("Cruises")}
              <img
                src={dropdownIcon}
                alt=""
                className={`w-3 h-2 transform transition-transform duration-200 ${
                  mobileCruiseOpen ? "rotate-180" : "rotate-0"
                }`}
              />
            </div>

            {mobileCruiseOpen && (
              <div className="pl-4 flex flex-col gap-2 border-l border-gray-200">
                <Link
                  to="/explore"
                  onClick={() => { setMenuOpen(false); setMobileCruiseOpen(false); }}
                  className="text-sm font-semibold text-[#0160B5] hover:text-[#0149a0] transition-colors"
                >
                  {t("Explore Cruises")}
                </Link>
                {error ? (
                  <p className="text-xs text-red-500 font-medium">
                    {isAr ? "فشل تحميل الرحلات البحرية." : "Failed to load cruises."}
                  </p>
                ) : cruises.length > 0 && (
                  <div className="flex flex-col gap-2 mt-1">
                    {cruises.map((c) => (
                      <Link
                        key={c.id}
                        to={`/explore?cruise=${c.id}`}
                        onClick={() => { setMenuOpen(false); setMobileCruiseOpen(false); }}
                        className="text-xs text-gray-600 hover:text-[#0160B5] transition-colors"
                      >
                        {isAr ? (c.name_ar || c.name) : c.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div
              className="flex items-center gap-2 cursor-pointer"
              onClick={() => setMobileDestOpen((p) => !p)}
            >
              {t("Destinations")}
              <img
                src={dropdownIcon}
                alt=""
                className={`w-3 h-2 transform transition-transform duration-200 ${
                  mobileDestOpen ? "rotate-180" : "rotate-0"
                }`}
              />
            </div>

            {mobileDestOpen && (
              <div className="pl-4 flex flex-col gap-2 border-l border-gray-200">
                {error ? (
                  <p className="text-xs text-red-500 font-medium">
                    {isAr ? "فشل تحميل الوجهات." : "Failed to load destinations."}
                  </p>
                ) : (() => {
                  const destMap = new Map();
                  cruises.forEach(c => {
                    if (c.destination && !destMap.has(c.destination)) {
                      destMap.set(c.destination, c.destination_ar || arDest(c.destination));
                    }
                  });
                  return destMap.size > 0 ? (
                    <div className="flex flex-col gap-2 mt-1">
                      {[...destMap.entries()].map(([dest, destAr]) => (
                        <Link
                          key={dest}
                          to={`/explore?destination=${encodeURIComponent(dest)}`}
                          onClick={() => { setMenuOpen(false); setMobileDestOpen(false); }}
                          className="text-xs text-gray-600 hover:text-[#0160B5] transition-colors"
                        >
                          {isAr ? destAr : dest}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400">
                      {isAr ? "لا توجد وجهات متاحة حالياً." : "No destinations available yet."}
                    </p>
                  );
                })()}
              </div>
            )}

            <Link to="/about" className=" ">
              {t("About Us")}
            </Link>

            <a href="#footer-contact" className=" ">
              {t("Contact")}
            </a>

            {!isLoggedIn && (
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-center gap-2 border border-gray-300 px-4 py-2.5 rounded-md text-sm text-gray-700 hover:border-[#0160B5] hover:text-[#0160B5] transition"
              >
                <img src={logoutIcon} alt="" className="w-4 h-4" />
                {t("Login")}
              </Link>
            )}

            <div className="pt-2 border-t border-gray-200">
              <p className="text-xs text-gray-400 mb-2">Language</p>
              <div className="flex flex-col gap-1">
                {[
                  { code: "en", label: "EN - ENGLISH" },
                  { code: "ar", label: "AR - ARABIC" },
                ].map((lang) => (
                  <div
                    key={lang.code}
                    onClick={() => { i18n.changeLanguage(lang.code); setMenuOpen(false); }}
                    className={`px-3 py-2 text-sm rounded cursor-pointer ${
                      i18n.language === lang.code
                        ? "bg-[#D9E7F9] text-[#0160B5] font-semibold"
                        : "text-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    {lang.label}
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>

      )}

    </header>

    {/* Temporary cruise mapping table — debug/testing */}
    {showDebugTable && (
      <Suspense fallback={null}>
        <CruiseMappingTable onClose={() => setShowDebugTable(false)} />
      </Suspense>
    )}
    </>
  );
}