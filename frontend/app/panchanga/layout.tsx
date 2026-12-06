import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vedic Panchangam | Vedic Jyotish",
  description:
    "Comprehensive Vedic Panchangam and Traditional Hindu Calendar. Calculate the cosmic limbs of time (Vara, Tithi, Nakshatra, Yoga, Karana), Masa, Samvat, Ritu, Ayana, and live traditional Vedic Time.",
};

export default function PanchangaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
