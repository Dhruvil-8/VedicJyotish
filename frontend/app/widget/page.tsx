import React from "react";
import LiveWidgetView from "./LiveWidgetView";

export const metadata = {
  title: "Live Vedic Clock & Muhurta | Vedic Jyotish",
  description:
    "Compact offline-capable Live Vedic Clock (Ishta Kala), Prahar, Active Muhurta, Choghadiya, Hora, and Rahu Kaal widget.",
};

export default function WidgetPage() {
  return <LiveWidgetView />;
}
