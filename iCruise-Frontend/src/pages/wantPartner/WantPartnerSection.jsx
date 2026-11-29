import whyImg from "../../assets/partner-img.png";
import checkIcon from "../../assets/tick.png";
import { useTranslation } from "react-i18next";

export default function WantPartnerSection() {
  const { t } = useTranslation();

  const features = t("features", { returnObjects: true });

  return (
    <section className="w-full bg-[#FFFFFF] pt-6 pb-0">

      <div className="max-w-7xl mx-auto px-4 lg:px-20">

        {/* Top Section */}
        <div className="grid lg:grid-cols-2 gap-6 items-center">

          {/* Left Content */}
          <div>

            <h2 className="text-3xl md:text-4xl lg:text-[40px] font-bold text-[#01C0E8] mb-5">
              {t("Want to be a Partner")}?
            </h2>

            <p className="text-[#7A7A7A] text-sm md:text-base max-w-md mb-6">
              {t("partner_desc")}
            </p>

            {/* Features */}
            <ul className="space-y-3 mb-8">
              {Array.isArray(features) && features.map((item, index) => (
                <li key={index} className="flex items-start gap-3 text-[#7A7A7A] text-sm md:text-base">
                  <img src={checkIcon} alt="" className="w-4 h-4 mt-1" />
                  {item}
                </li>
              ))}
            </ul>

          </div>

          {/* Image */}
          <div className="flex justify-center lg:justify-end">
            <img
              src={whyImg}
              alt=""
              className="max-w-full md:max-w-[420px] object-contain"
            />
          </div>

        </div>

      </div>

    </section>
  );
}
