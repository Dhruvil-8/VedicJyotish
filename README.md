# Vedic Jyotish AI

> **Ancient Calculations. AI‑Assisted Interpretation.**
> A full‑stack Vedic Astrology application that focuses on **chart calculation** and **AI‑generated explanations**.

---

🚀 **Live Project Links**
* 🌐 **Web Application**: [vedicjyotish.pages.dev](https://vedicjyotish.pages.dev/) (Cloudflare) | [vedic-jyotish.vercel.app](https://vedic-jyotish.vercel.app/) (Vercel)
* 🤖 **Telegram Chatbot**: [t.me/VedicJyotish_bot](https://t.me/VedicJyotish_bot)
* 📱 **Android Application**: [VedicJyotish-Android](https://github.com/Dhruvil-8/VedicJyotish-Android) ([Releases](https://github.com/Dhruvil-8/VedicJyotish-Android/releases))
* 🦀 **Rust Calculation Engine / Backend**: [vedic-jyotish](https://github.com/Dhruvil-8/vedic-jyotish) — PyJHora-parity Rust engine (`jyotish-engine` / `jyotish-wasm`) used by the web app, Android app and optional API/Telegram backend

---

## Important Note (Honest Scope)

This project is **not built by an astrologer**.

* All astrological logic, calculations, and code structure are **fully written using Large Language Models (LLMs)**.
* My role is **integration, and validation**, not astrological authorship.
* The AI **does not calculate astrology** — it only **interprets already‑calculated results**.

This project should be viewed as:

> **An AI‑assisted Vedic astrology software experiment**

> 💡 **Deep-Analysis Note**: Current live mode uses Gemini Flash Lite. You can use [Detailed-Analysis method](https://github.com/Dhruvil-8/VedicJyotish/blob/main/ADDITIONAL_ASTROLOGY_RESOURCES.md.md) with a Pro-tier Gemini model to get significantly more detailed and comprehensive insights.

---

## Features

* **Chart Calculation**
  Uses **Swiss Ephemeris** with **Lahiri Ayanamsa** and the **PyJHora-parity Rust engine** (`jyotish-wasm`) running fully client-side in the browser. Supports configurable **Ayanamsa**, **Mean/True Node**, **House System**, **Dasha Start/Year** and **D2 Hora Method (Traditional Le/Cn vs Uma Shambhu)**.

* **Complete Vedic Calculations Tab**
  * D1 Rasi chart + all **D2–D150 divisional charts**
  * **Shadbala**, **Bhava Bala**, **Vimshopaka Bala** (Shadvarga/Saptavarga/Dasavarga/Shodhasavarga), **Panchavargeeya**, **Dwadasavargeeya**, **Harsha** & **Bhava Drishti Bala**
  * **Ashtakavarga** — 12-sign **SAV** chart, **BAV** planet × sign table, Raw/Sodhita BAV and **Sodhana Pindas**
  * **Sphutas**, **Upagrahas**, **Argala & Virodhargala**, **Bhava Chalit** (KN Rao bhava-madhya spans)
  * **Yogas**, **Doshas**, **Jaimini Karakas / Arudhas / Upapada / Karakamsha**, **Graha & Rasi Drishti**
  * **Vimshottari**, **Jaimini Chara**, and **all Rust-engine Graha, Rasi (Jaimini) & Annual (Varshaphala) dasha systems** — Yogini, Ashtottari, Kalachakra, Narayana, Tribhagi Vimshottari, Mudda, Patyayini, Varsha Narayana, Varsha Vimshottari, etc.
  * **Tajaka Annual Chart (Varshaphala)** with annual Lagna, Muntha, Varsha Pravesh, Sahams and Tajaka yogas
  * **Ayurdaya (Longevity) classification** shown as calculation data with scope disclaimer
  * **Live Gochara transits** overlay, **Sade Sati** snapshot and rich **Panchanga**

* **North Indian / South Indian / East Indian Chart Rendering**
  Custom React‑based SVG logic with clickable houses/planets and transit overlay.

* **Saved Profiles & Auto-Load**
  Save multiple birth profiles in the browser; saved profile chips and last-active birth details/settings auto-load on the home page.

* **AI‑Generated Explanations**
  Google Gemini analyzes planetary placements, D1–D150 vargas, Shadbala, Ashtakavarga, Sphutas/Upagrahas, all embedded dasha systems, Jaimini indicators, Yogas, Doshas, transits, and more — exposed to both the built-in AI chat/report and the **Copy for AI** prompt.

* **Geo‑Location Handling**
  City‑based location lookup (Photon + Nominatim raced in parallel) with backend and offline fallback.

---

## Tech Stack

### Calculation Engine & Backend ([vedic-jyotish](https://github.com/Dhruvil-8/vedic-jyotish))

* **Rust** — PyJHora-parity calculation crates (`jyotish-engine`, `jyotish-chart`, `jyotish-dashas`, `jyotish-strengths`, `jyotish-sphuta`, `jyotish-yogas`, `jyotish-panchanga`, `jyotish-tajaka`, etc.), `jyotish-wasm` browser adapter, optional API server, Telegram bot and Android bridge
* **Swiss Ephemeris** (`swisseph.wasm` in browser; Swiss C library / `sweph` in native builds)

### Frontend (`frontend/`)

* **Next.js 15** (App Router, Edge Runtime) + **Bun** + **Biome**
* **TypeScript** & **Tailwind CSS**
* **Client-Side WASM + PWA** (`swisseph.wasm` + `jyotish_wasm` + offline Service Worker)
* **Photon + Nominatim Geocoding** + backend/offline city fallback

### AI

* **Google Gemini** (via AI Studio Edge streaming)

---

## Installation Guide

### 1. Clone the Repository

```bash
git clone https://github.com/Dhruvil-8/VedicJyotish.git
cd VedicJyotish
```

---

## Frontend Setup (Next.js + WASM via Bun)

```bash
cd frontend
bun install
bun run dev
# App runs at http://localhost:3000
```

> Optional: Create `frontend/.env.local` with `GEMINI_API_KEY=your_google_ai_studio_key` to enable built-in AI Chat & Report streaming locally. Chart, Panchanga, Compatibility, and Offline PWA features work without any API key.

---

## Calculation Engine / Backend Setup (Rust)

The Rust calculation engine and optional API server / Telegram bot live in the dedicated repository:

👉 **[Dhruvil-8/vedic-jyotish](https://github.com/Dhruvil-8/vedic-jyotish)**

```bash
git clone https://github.com/Dhruvil-8/vedic-jyotish.git
cd vedic-jyotish
# Follow the repository README for native/WASM builds, API server, and Telegram bot setup.
```

The deployed web app calculates charts, dashas, panchanga, transits and all Vedic calculations **client-side in WebAssembly** using the engine built from that repository (`jyotish_wasm`); no separate backend server is required for web calculations. The optional Rust API server and Telegram bot are also maintained in the same engine repository.

---

## Disclaimer

This software is for **educational and experimental purposes**. The project is currently in the **development and testing phase**.

Astrological interpretations are generated by AI and should **not** be treated as professional, medical, financial, or life advice.

Deterministic classical interpretation excerpts shown in the app (planet-in-house references, house-lord placements, Janma Rasi tendencies, yoga rules/results, dosha notes and sign traits) are composed by the shared Rust `jyotish-interpret` engine from the chart's actual placements, dignity, strength, varga and dasha, and are general educational tendencies rather than verdicts.

---

## Attribution & Third-Party Notices

Full source, license and modification details are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). In summary:

* **PyJHora** ([naturalstupid/PyJHora](https://github.com/naturalstupid/PyJHora), AGPL-3.0, © Open Astro Technologies, USA / Sundar Sundaresan): classical interpretation reference texts for planet-in-house, house-lord placements, Janma Rasi (`janma_raasi_1`), yoga rules/results (`yoga_msgs_en.json`) and dosha messages (`dosha_msgs_en.json`) are curated into the Rust engine's `classical_interpretations.json` dataset.
* **VedAstro** ([VedAstro/VedAstro](https://github.com/VedAstro/VedAstro), MIT License, © 2014–2022 VedAstro @ VedAstro.org): sign metadata from `SignProperties.cs` (element, quality, lord, guna, purushartha, body part, positive trait, growth area, etc.) is adapted for sign characterization.
* **Swiss Ephemeris** (© Astrodienst, Alois Treindl et al.): used under AGPL-3.0 terms.
* **Rust engine** ([Dhruvil-8/vedic-jyotish](https://github.com/Dhruvil-8/vedic-jyotish)): AGPL-3.0-or-later; its `NOTICE` carries the full adapted third-party license texts.
