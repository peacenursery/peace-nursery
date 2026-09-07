import type { Metadata } from "next";
import { PlantMatchQuiz } from "@/components/customer/plant-match-quiz";

export const metadata: Metadata = {
  title: "Plant match",
  description:
    "Three questions about your light, your watering habits and your pets. We turn the answers into a shortlist of plants that will actually survive where you want to put them.",
  alternates: { canonical: "/plant-match" },
};

export default function PlantMatchPage() {
  return (
    <div className="pn-container py-12 md:py-20">
      <PlantMatchQuiz />
    </div>
  );
}
