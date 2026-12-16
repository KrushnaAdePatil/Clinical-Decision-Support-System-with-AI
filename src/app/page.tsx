import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import {
  LandingHero,
  PipelineSection,
  XaiSection,
  MetricsBand,
  CtaSection,
} from "@/components/landing/landing-client";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <LandingHero />
        <PipelineSection />
        <XaiSection />
        <MetricsBand />
        <CtaSection />
      </main>
      <SiteFooter />
    </>
  );
}
