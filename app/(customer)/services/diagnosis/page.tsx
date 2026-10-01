export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { DiagnosisForm } from "@/components/customer/diagnosis-form";
import { getProducts } from "@/lib/actions/products";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Dr. Green plant diagnosis",
  description:
    "Send us a photo and the symptom, and one of our growers in Hazaribagh will tell you what is wrong with your plant and how to fix it.",
  alternates: { canonical: "/services/diagnosis" },
};

export default async function DiagnosisPage() {
  const [session, plants] = await Promise.all([
    auth(),
    // The plant-name chips are real catalogue entries rather than a list of
    // fashionable houseplants — the point is to name the plant, and the ones
    // we sell are the ones we can say most about.
    getProducts({
      status: "PUBLISHED",
      type: "plant",
      limit: 6,
      sort: "name",
      order: "asc",
      // Only the names are used; no pagination to count for.
      withTotal: false,
    }),
  ]);

  return (
    <div className="bg-pn-sage-50 pn-section">
      <div className="pn-container">
        <DiagnosisForm
          signedIn={Boolean(session?.user)}
          plantSuggestions={plants.data.map((p) => p.name)}
        />
      </div>
    </div>
  );
}
