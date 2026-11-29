import BannerSection from "./home/BannerSection";
import SmartAISection from "./home/SmartAISection";
import FeatureSection from "./home/FeatureSection";
import IcruiseSection from "./home/IcruiseSection";
import MostBookedSection from "./home/MostBookedSection";

// Refreshing the page never logs anyone out — only Logout or 3 minutes of
// inactivity do (see hooks/useSessionGuard.js).
export default function Home() {
  return (
    <>
      <BannerSection />
      <SmartAISection />
      <FeatureSection />
      <IcruiseSection />
      <MostBookedSection />
    </>
  );
}
