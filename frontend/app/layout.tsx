// Vedic Jyotish — Ancient Wisdom, AI Insight (Secure Web & Mobile Architecture)
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ToastProvider } from "./hooks/useToast";
import { ServiceWorkerRegister } from "./components/ServiceWorkerRegister";
import TurnstileWidget from "./components/TurnstileWidget";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://vedicjyotish.pages.dev";

// Self-hosted font files in ./fonts (latin subsets, variable weights).
// Local fonts keep builds network-independent (Cloudflare/Vercel) and avoid
// any third-party font request at runtime. Variables go on <html> so the
// @theme --font-* aliases in globals.css resolve.
const cinzel = localFont({
  src: [{ path: "./fonts/cinzel-latin-variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-cinzel",
  display: "swap",
});
const libreBaskerville = localFont({
  src: [
    { path: "./fonts/libre-baskerville-latin-variable.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/libre-baskerville-latin-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-libre",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Vedic Jyotish | Ancient Wisdom, Modern Insight",
  description:
    "Personalized Vedic Jyotish analysis powered by AI and precise astronomical calculations.",
  keywords: [
    "Vedic astrology",
    "Kundli",
    "Jyotish",
    "birth chart analysis",
    "Hindu astrology",
    "online Kundali",
    "AI astrologer",
    "Navagraha",
    "karmic map",
    "free astrology report",
    "free jyotish",
    "Vedic Astrologer",
    "Online Jyotish",
    "वैदिक ज्योतिष",
    "Vimshottari Dasha",
    "Free Astro Chat",
    "Astrology",
    "free astrology Chat with AI",
    "Vedic astrology chart",
    "Online Jyotish free Kundali matching",
    "Auspicious & Significant Yogas",
    "16 divisional charts",
    "Rishi AI",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Vedic Jyotish | AI-Powered Birth Chart Analysis",
    description:
      "Discover your karmic path with precise astronomical calculations and AI analysis based on ancient Vedic astrology (Jyotisha) traditions.",
    url: SITE_URL,
    siteName: "Vedic Jyotish",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/logo.png",
        width: 512,
        height: 512,
        alt: "Vedic Jyotish Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Vedic Jyotish | AI Astrologer",
    description:
      "Vedic astrological analysis powered by high-precision ephemeris and artificial intelligence.",
    images: ["/logo.png"],
  },
  verification: {
    google: "ZO8CbfiTC918jMAEQDniTu_WAVtlUTm1Yioa4Jb-xhc",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "VedicJyotish",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#d4a017",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cinzel.variable} ${libreBaskerville.variable}`}>
      <body className="antialiased">
        <ServiceWorkerRegister />
        <TurnstileWidget />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
