import chooseDestination from "../../assets/choose-destination-icon.png";
import makePayment from "../../assets/make-payment-icon.png";
import reachPort from "../../assets/reach-port-icon.png";

import tripImg from "../../assets/trip-img.png";
import smallTripImg from "../../assets/small-trip-img.png";

import leafIcon from "../../assets/leaf-icon.png";
import mapIcon from "../../assets/map-icon.png";
import sendIcon from "../../assets/send-icon.png";
import buildingIcon from "../../assets/building-icon.png";
import heartIcon from "../../assets/heart-icon.png";
import { useTranslation } from "react-i18next";

export default function NextTripSection() {
  const { t } = useTranslation();

  return (
    <section className="py-20 bg-[#F4F7FB]">
      <div className="max-w-7xl mx-auto px-6 lg:px-20">

        <div className="grid lg:grid-cols-2 gap-16 items-center">

          {/* LEFT SIDE */}
          <div>

            <p className="text-[#5E6282] font-medium mb-4">
              {t("next_trip_badge")}
            </p>

            <h2 className="text-4xl lg:text-5xl font-bold text-[#14183E] leading-tight mb-12">
              {t("next_trip_title")}
            </h2>

            {/* STEP 1 */}
            <div className="flex gap-5 mb-10">
              <div className="w-12 h-12 flex items-center justify-center bg-[#F0BB1F] rounded-lg shrink-0">
                <img src={chooseDestination} alt="" className="w-6"/>
              </div>
              <div>
                <h4 className="font-semibold text-[#5E6282]">
                  {t("step1_title")}
                </h4>
                <p className="text-[#5E6282] text-sm mt-1 max-w-md">
                  {t("step1_desc")}
                </p>
              </div>
            </div>

            {/* STEP 2 */}
            <div className="flex gap-5 mb-10">
              <div className="w-12 h-12 flex items-center justify-center bg-[#F15A2B] rounded-lg shrink-0">
                <img src={makePayment} alt="" className="w-6"/>
              </div>
              <div>
                <h4 className="font-semibold text-[#5E6282]">
                  {t("step2_title")}
                </h4>
                <p className="text-[#5E6282] text-sm mt-1 max-w-md">
                  {t("step2_desc")}
                </p>
              </div>
            </div>

            {/* STEP 3 */}
            <div className="flex gap-5">
              <div className="w-12 h-12 flex items-center justify-center bg-[#006380] rounded-lg shrink-0">
                <img src={reachPort} alt="" className="w-6"/>
              </div>
              <div>
                <h4 className="font-semibold text-[#5E6282]">
                  {t("step3_title")}
                </h4>
                <p className="text-[#5E6282] text-sm mt-1 max-w-md">
                  {t("step3_desc")}
                </p>
              </div>
            </div>

          </div>

          {/* RIGHT SIDE */}
          <div className="relative flex justify-center w-full">

            {/* MAIN CARD */}
            <div className="bg-white rounded-3xl shadow-xl p-6 w-full max-w-[360px]">

              <img
                src={tripImg}
                alt=""
                className="rounded-2xl mb-5"
              />

              <h3 className="font-semibold text-[#14183E] text-lg">
                {t("trip_card_title")}
              </h3>

              <p className="text-[#84829A] text-sm mt-1">
                14-29 June | by Robbin jose
              </p>

              {/* ICON ROW */}
              <div className="flex gap-4 mt-5">
                <div className="w-9 h-9 flex items-center justify-center bg-[#F5F5F5] rounded-full">
                  <img src={leafIcon} alt="" className="w-4"/>
                </div>
                <div className="w-9 h-9 flex items-center justify-center bg-[#F5F5F5] rounded-full">
                  <img src={mapIcon} alt="" className="w-4"/>
                </div>
                <div className="w-9 h-9 flex items-center justify-center bg-[#F5F5F5] rounded-full">
                  <img src={sendIcon} alt="" className="w-4"/>
                </div>
              </div>

              {/* FOOTER */}
              <div className="flex items-center justify-between mt-6">
                <div className="flex items-center gap-2 text-[#84829A] text-sm">
                  <img src={buildingIcon} alt="" className="w-4"/>
                  {t("trip_people_going")}
                </div>
                <img src={heartIcon} alt="" className="w-5 cursor-pointer"/>
              </div>

            </div>

            {/* FLOATING CARD */}
            <div className="absolute right-2 lg:right-[-40px] bottom-[50px] sm:bottom-[70px] bg-white shadow-lg rounded-2xl p-3 sm:p-4 w-[180px] sm:w-[220px]">

              <div className="flex items-center gap-3">
                <img
                  src={smallTripImg}
                  alt=""
                  className="w-10 h-10 rounded-full object-cover"
                />
                <div>
                  <p className="text-xs text-[#84829A]">
                    {t("trip_ongoing")}
                  </p>
                  <h4 className="text-sm font-semibold text-[#14183E]">
                    {t("trip_to_aswan")}
                  </h4>
                </div>
              </div>

              <p className="text-xs text-[#84829A] mt-3">
                <span className="text-[#8A79DF] font-semibold">40%</span>{" "}
                completed
              </p>

              <div className="w-full h-1.5 bg-[#F1F1F1] rounded-full mt-2">
                <div className="w-[40%] h-1.5 bg-[#8A79DF] rounded-full"></div>
              </div>

            </div>

          </div>

        </div>

      </div>
    </section>
  );
}
