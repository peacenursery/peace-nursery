import type { Metadata } from "next";
import { PlantMatchQuiz } from "@/components/customer/plant-match-quiz";
import { Reveal } from "@/components/customer/reveal";

export const metadata: Metadata = {
  title: "Plant match",
  description:
    "Three questions about your light, your watering habits and your pets. We turn the answers into a shortlist of plants that will actually survive where you want to put them.",
  alternates: { canonical: "/plant-match" },
};

export default function PlantMatchPage() {
  return (
    <Reveal className="pn-container pn-section relative isolate overflow-x-clip">
      <PlantMatchQuiz />
    </Reveal>
  );
}
