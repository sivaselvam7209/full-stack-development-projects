import icruiseLogo from "../assets/icruise-logo.png";
import callIcon from "../assets/call.png";
import mailIcon from "../assets/mail.png";
import chatIcon from "../assets/chat.png";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

export default function Footer() {
  const navigate = useNavigate();
  const {t,i18n}=useTranslation();
  const handleNavigate = (path) => {
  navigate(path);
  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, 100);
};

  // Home → traveller dashboard if logged in, else login then return there.
  const goToDashboard = async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/me`, { credentials: "include" });
      if (res.ok) { navigate("/dashboardTraveller"); return; }
    } catch { /* fall through to login */ }
    navigate("/login?redirect=" + encodeURIComponent("/dashboardTraveller"));
  };

  // Cruises → open the header's "Cruises" dropdown (same as the top-bar button).
  const openCruisesDropdown = () => {
    navigate("/");
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.dispatchEvent(new Event("open-cruises-dropdown"));
    }, 300);
  };

  // Contact → same as the top-bar Contact (scroll to the footer contact block).
  const goToContact = () => {
    document.getElementById("footer-contact")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Chat with SeShat → open the SeShat AI on the landing page.
  const openSeShat = () => {
    navigate("/", { state: { openSeShat: true } });
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 100);
  };

  // Focusable link styling (keyboard/Tab accessible)
  const linkCls =
    "text-start bg-transparent border-none p-0 cursor-pointer hover:text-[#0160B5] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0160B5] rounded";
  return (
    <footer className="w-full bg-[#0160B529] pt-10 md:pt-12 pb-6">

      {/* Main Footer */}
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8">

        {/* Logo Section */}
        <div className="lg:col-span-2">

          <div className="flex items-center gap-3 mb-4">
            <img src={icruiseLogo} alt="logo" className="h-8 md:h-10" />

            <div className="flex flex-col leading-none">
              <span className="text-base md:text-lg font-semibold text-[#0160B5]">
                {t("iCruiseEgypt")}
              </span>
              <span className="text-xs text-[#141414]">
                {t("AI-Powered")}
              </span>
            </div>
          </div>

          <p className="text-[#141414] max-w-[260px] text-sm md:text-base">
            {t("footer_tagline")}
          </p>

        </div>

        {/* Quick Links */}
        <div>
          <h4 className="font-semibold text-[#141414] mb-3 md:mb-4">
            {t("Quick Links")}
          </h4>

        <ul className="space-y-2 text-[#141414] text-sm md:text-base">
            <li>
              <button type="button" onClick={goToDashboard} className={linkCls}>
                {t("Home")}
              </button>
            </li>
            <li>
              <button type="button" onClick={openCruisesDropdown} className={linkCls}>
                {t("Cruises")}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => handleNavigate("/about")} className={linkCls}>
                {t("About Us")}
              </button>
            </li>
            <li>
              <button type="button" onClick={goToContact} className={linkCls}>
                {t("Contact")}
              </button>
            </li>
          </ul>
        </div>

        {/* For Partners */}
        <div>
          <h4 className="font-semibold text-[#141414] mb-3 md:mb-4">
            {t("For Partners")}
          </h4>

          <ul className="space-y-2 text-[#141414] text-sm md:text-base">
            <li>
              <button type="button" onClick={() => handleNavigate("/become-partner")} className={linkCls}>
                {t("Want to be a Partner")}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => handleNavigate("/admin-partner-login")} className={linkCls}>
                {t("Partner Login")}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => handleNavigate("/admin-partner-login")} className={linkCls}>
                {t("List Your Cruises")}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => handleNavigate("/admin-partner-login")} className={linkCls}>
                {t("Analytics")}
              </button>
            </li>
          </ul>
        </div>

        {/* Contact */}
        <div id="footer-contact">
          <h4 className="font-semibold text-[#141414] mb-3 md:mb-4">
            {t("Contact")}
          </h4>

          <div className="space-y-3 text-sm md:text-base text-[#141414]">

            <a
              href="tel:+2345678910"
              className="flex items-center gap-2 w-fit hover:text-[#0160B5] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0160B5] rounded"
            >
              <img src={callIcon} alt="" className="w-4 h-4" />
              +234 567 8910
            </a>

            <a
              href="mailto:icruiseegpt@icruise.com"
              className="flex items-center gap-2 w-fit hover:text-[#0160B5] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0160B5] rounded"
            >
              <img src={mailIcon} alt="" className="w-4 h-4" />
              icruiseegpt@icruise.com
            </a>

          </div>
        </div>

      </div>

      {/* Chat Card */}
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-20 mt-8 md:mt-10 flex justify-center md:justify-end">

        <div className="bg-gradient-to-r from-[#0160B5] via-[#40ACFF] to-[#0971B5] p-5 md:p-6 rounded-xl w-full sm:w-[320px]">

          <h3 className="text-[#FFFFFF] font-semibold text-base md:text-lg mb-2">
            {t("Need Help?")}
          </h3>

          <p className="text-[#FFFFFF] text-sm mb-4 opacity-90">
            {t("Chat Description")}
          </p>

          <button
            type="button"
            onClick={openSeShat}
            className="w-full flex items-center justify-center gap-2 bg-[#141414] text-[#FFFFFF] py-2 rounded-md text-sm cursor-pointer hover:bg-[#000] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0160B5]"
          >
            <img src={chatIcon} alt="" className="w-4 h-4" />
            {t("Chat Button")}
          </button>

        </div>

      </div>

      {/* Divider */}
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-20 mt-10 md:mt-12">
        <div className="border-t border-[#595959]"></div>
      </div>

      {/* Copyright */}
      <div className="text-center text-[#595959] text-sm mt-4 md:mt-6">
        {t("Copyright")}
      </div>

    </footer>
  );
}