import heroImg from "../../assets/journey-img.png";
import underlineImg from "../../assets/underline-img.png";
import innerBg from "../../assets/inner-bg.png";
import outerBg from "../../assets/outer-bg.png";
import { useTranslation } from "react-i18next";

export default function JourneySection() {
  const { t } = useTranslation();

  return (
    <section className="relative w-full overflow-hidden bg-[#FFFFFF]">

  {/* OUTER BG (Light Blue Big Curve) */}
  <div className="absolute bottom-10 left-0 w-full z-20">
    <img
      src={outerBg}
      alt=""
      className="absolute bottom-0 left-0 w-full h-auto object-cover object-bottom z-0 pointer-events-none"
    />
  </div>

  {/* INNER BG (Dark Blue Curve) */}
  <div className="absolute bottom-0 left-0 w-[130%] md:w-full z-10">
  <img
    src={innerBg}
    alt=""
    className="absolute bottom-0 left-0 w-full h-auto object-cover object-bottom pointer-events-none"
  />
</div>

  {/* MAIN CONTENT */}
  <div className="relative z-20 max-w-7xl mx-auto px-6 lg:px-20 py-16 md:py-20 pb-48 md:pb-56">
     {/* Mobile background (75% height) */}
  <div className="absolute top-0 left-0 w-full h-[75%] bg-[#DFE8FF] md:hidden -z-10"></div>

    <div className="grid md:grid-cols-2 gap-12 items-center">

      {/* LEFT CONTENT */}
      <div>

        <p className="text-[#DF6951] text-sm font-semibold mb-4">
          {t("about_badge")}
        </p>

        <h1 className="text-3xl md:text-4xl lg:text-[41px] font-bold text-[#181E4B] leading-tight">

          <span className="relative block">
            {t("about_heading_1")}
            <img
              src={underlineImg}
              alt=""
              className="absolute left-6 md:left-[43%] bottom-[-10px] w-32 md:w-52"
            />
          </span>

          <span className="block mt-5">{t("about_heading_2")}</span>

        </h1>

        <p className="text-[#434343] mt-6 max-w-lg text-sm md:text-base leading-relaxed">
          {t("about_desc")}
        </p>

      </div>

      {/* RIGHT IMAGE */}
      <div className="flex justify-center md:justify-end">

        <div className="overflow-hidden  max-w-[360px]">

          <img
            src={heroImg}
            alt=""
            className="w-full h-full object-cover"
          />

        </div>

      </div>

    </div>

  </div>

</section>
  );
}
