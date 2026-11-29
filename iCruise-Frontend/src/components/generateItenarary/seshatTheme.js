import seshatPopupBg from "../../assets/ic_nocruise_bg.png";

// One background for every SeShat AI popup — planning, recommendation,
// no-match / popular cruises, the booking steps, payment, wallet OTP, login
// prompt and booking confirmation: #3F89F6 at 85% over the ship photo.
export const SESHAT_POPUP_COLOR = "#3F89F6";

export const seshatPopupStyle = {
  backgroundColor: SESHAT_POPUP_COLOR,
  backgroundImage: `linear-gradient(rgba(63,137,246,0.85), rgba(63,137,246,0.85)), url("${encodeURI(seshatPopupBg)}")`,
  backgroundSize: "cover",
  backgroundPosition: "center",
};
