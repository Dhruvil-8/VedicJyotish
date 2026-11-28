"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns,
  Compass,
  Flame,
  Info,
  Layers,
  LayoutGrid,
  List,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  X,
} from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { MuhurthaSection } from "../components/kundli/MuhurthaSection";
import { calculateCalendar, calculateChart } from "../components/ui/api";
import { useCitySearch } from "../hooks/useCitySearch";
import { useToast } from "../hooks/useToast";
import { CachedLocation, getCachedLocation, setCachedLocation } from "../lib/locationCache";

// Classical 12 Hindu Months (Chaitradi Astronomical Order 0 to 11)
const HINDU_MONTHS_CHAITRADI = [
  { idx: 0, sa: "Chaitra", hi: "चैत्र", gu: "ચૈત્ર" },
  { idx: 1, sa: "Vaishakha", hi: "वैशाख", gu: "વૈશાખ" },
  { idx: 2, sa: "Jyeshtha", hi: "ज्येष्ठ", gu: "જેઠ" },
  { idx: 3, sa: "Ashadha", hi: "आषाढ़", gu: "અષાઢ" },
  { idx: 4, sa: "Shravana", hi: "श्रावण", gu: "શ્રાવણ" },
  { idx: 5, sa: "Bhadrapada", hi: "भाद्रपद", gu: "ભાદરવો" },
  { idx: 6, sa: "Ashvina", hi: "अश्विन", gu: "આસો" },
  { idx: 7, sa: "Kartika", hi: "कार्तिक", gu: "કારતક" },
  { idx: 8, sa: "Margashirsha", hi: "मार्गशीर्ष", gu: "માગશર" },
  { idx: 9, sa: "Pausha", hi: "पौष", gu: "પોષ" },
  { idx: 10, sa: "Magha", hi: "माघ", gu: "મહા" },
  { idx: 11, sa: "Phalguna", hi: "फाल्गुन", gu: "ફાગણ" },
];

// Gujarat Kartikadi Order (Year starts in Kartika after Diwali)
const HINDU_MONTHS_KARTIKADI = [
  { idx: 7, sa: "Kartika", hi: "कार्तिक", gu: "કારતક" },
  { idx: 8, sa: "Margashirsha", hi: "मार्गशीर्ष", gu: "માગશર" },
  { idx: 9, sa: "Pausha", hi: "पौष", gu: "પોષ" },
  { idx: 10, sa: "Magha", hi: "माघ", gu: "મહા" },
  { idx: 11, sa: "Phalguna", hi: "फाल्गुन", gu: "ફાગણ" },
  { idx: 0, sa: "Chaitra", hi: "चैत्र", gu: "ચૈત્ર" },
  { idx: 1, sa: "Vaishakha", hi: "वैशाख", gu: "વૈશાખ" },
  { idx: 2, sa: "Jyeshtha", hi: "ज्येष्ठ", gu: "જેઠ" },
  { idx: 3, sa: "Ashadha", hi: "आषाढ़", gu: "અષાઢ" },
  { idx: 4, sa: "Shravana", hi: "श्रावण", gu: "શ્રાવણ" },
  { idx: 5, sa: "Bhadrapada", hi: "भाद्रपद", gu: "ભાદરવો" },
  { idx: 6, sa: "Ashvina", hi: "अश्विन", gu: "આસો" },
];

const GUJARATI_WEEKDAYS = [
  { short: "રવિ", full: "રવિવાર", en: "Sun" },
  { short: "સોમ", full: "સોમવાર", en: "Mon" },
  { short: "મંગળ", full: "મંગળવાર", en: "Tue" },
  { short: "બુધ", full: "બુધવાર", en: "Wed" },
  { short: "ગુરુ", full: "ગુરુવાર", en: "Thu" },
  { short: "શુક્ર", full: "શુક્રવાર", en: "Fri" },
  { short: "શનિ", full: "શનિવાર", en: "Sat" },
];

const HINDI_WEEKDAYS = [
  { short: "रवि", full: "रविवार", en: "Sun" },
  { short: "सोम", full: "सोमवार", en: "Mon" },
  { short: "मंगल", full: "मंगलवार", en: "Tue" },
  { short: "बुध", full: "बुधवार", en: "Wed" },
  { short: "गुरु", full: "गुरुवार", en: "Thu" },
  { short: "शुक्र", full: "शुक्रवार", en: "Fri" },
  { short: "शनि", full: "शनिवार", en: "Sat" },
];

const SOUTH_WEEKDAYS = [
  { short: "Ravi", full: "Ravivara", en: "Sun" },
  { short: "Soma", full: "Somavara", en: "Mon" },
  { short: "Mang", full: "Mangalavara", en: "Tue" },
  { short: "Budh", full: "Budhavara", en: "Wed" },
  { short: "Guru", full: "Guruvara", en: "Thu" },
  { short: "Shuk", full: "Shukravara", en: "Fri" },
  { short: "Shan", full: "Shanivara", en: "Sat" },
];

const ENGLISH_WEEKDAYS = [
  { short: "Sun", full: "Sunday", en: "Sun" },
  { short: "Mon", full: "Monday", en: "Mon" },
  { short: "Tue", full: "Tuesday", en: "Tue" },
  { short: "Wed", full: "Wednesday", en: "Wed" },
  { short: "Thu", full: "Thursday", en: "Thu" },
  { short: "Fri", full: "Friday", en: "Fri" },
  { short: "Sat", full: "Saturday", en: "Sat" },
];

const GUJARATI_NAKSHATRAS: Record<string, string> = {
  Ashvini: "અશ્વિની",
  Ashwini: "અશ્વિની",
  Bharani: "ભરણી",
  Krittika: "કૃતિકા",
  Rohini: "રોહિણી",
  Mrigashirsha: "મૃગશીર્ષ",
  Ardra: "આર્દ્રા",
  Punarvasu: "પુનર્વસુ",
  Pushya: "પુષ્ય",
  Ashlesha: "આશ્લેષા",
  Magha: "મઘા",
  "Purva Phalguni": "પૂર્વા ફાલ્ગુની",
  "Uttara Phalguni": "ઉત્તરા ફાલ્ગુની",
  Hasta: "હસ્ત",
  Chitra: "ચિત્રા",
  Svati: "સ્વાતિ",
  Vishakha: "વિશાખા",
  Anuradha: "અનુરાધા",
  Jyeshtha: "જ્યેષ્ઠા",
  Mula: "મૂળ",
  "Purva Ashadha": "પૂર્વાષાઢા",
  "Uttara Ashadha": "ઉત્તરાષાઢા",
  Shravana: "શ્રાવણ",
  Dhanishtha: "ધનિષ્ઠા",
  Shatabhisha: "શતભિષા",
  "Purva Bhadrapada": "પૂર્વા ભાદ્રપદ",
  "Uttara Bhadrapada": "ઉત્તરા ભાદ્રપદ",
  Revati: "રેવતી",
};

const HINDI_NAKSHATRAS: Record<string, string> = {
  Ashvini: "अश्विनी",
  Ashwini: "अश्विनी",
  Bharani: "भरणी",
  Krittika: "कृत्तिका",
  Rohini: "रोहिणी",
  Mrigashirsha: "मृगशिरा",
  Ardra: "आर्द्रा",
  Punarvasu: "पुनर्वसु",
  Pushya: "पुष्य",
  Ashlesha: "आश्लेषा",
  Magha: "मघा",
  "Purva Phalguni": "पूर्वाफाल्गुनी",
  "Uttara Phalguni": "उत्तराफाल्गुनी",
  Hasta: "हस्त",
  Chitra: "चित्रा",
  Svati: "स्वाति",
  Vishakha: "विशाखा",
  Anuradha: "अनुराधा",
  Jyeshtha: "ज्येष्ठा",
  Mula: "मूल",
  "Purva Ashadha": "पूर्वाषाढ़ा",
  "Uttara Ashadha": "उत्तराषाढ़ा",
  Shravana: "श्रवण",
  Dhanishtha: "धनिष्ठा",
  Shatabhisha: "शतभिषा",
  "Purva Bhadrapada": "पूर्वाभाद्रपद",
  "Uttara Bhadrapada": "उत्तराभाद्रपद",
  Revati: "रेवती",
};

export type TraditionType = "gujarat" | "north" | "south" | "english";

export function getDayTithiDisplay(day: any, tradition: TraditionType) {
  const tNum = ((day.tithi_index - 1) % 15) + 1;
  const isShukla = day.paksha === "Shukla";

  if (tradition === "gujarat") {
    const guNums = [
      "૦",
      "૧",
      "૨",
      "૩",
      "૪",
      "૫",
      "૬",
      "૭",
      "૮",
      "૯",
      "૧૦",
      "૧૧",
      "૧૨",
      "૧૩",
      "૧૪",
      "૧૫",
    ];
    const pLabel = isShukla ? "સુદ" : "વદ";
    let specialName = "";
    if (tNum === 1) specialName = "એકમ";
    else if (tNum === 2) specialName = "બીજ";
    else if (tNum === 3) specialName = "ત્રીજ";
    else if (tNum === 4) specialName = "ચોથ";
    else if (tNum === 5) specialName = "પાંચમ";
    else if (tNum === 6) specialName = "છઠ";
    else if (tNum === 7) specialName = "સાતમ";
    else if (tNum === 8) specialName = "આઠમ";
    else if (tNum === 9) specialName = "નોમ";
    else if (tNum === 10) specialName = "દસમ";
    else if (tNum === 11) specialName = "અગિયારસ";
    else if (tNum === 12) specialName = "બારસ";
    else if (tNum === 13) specialName = "તેરસ";
    else if (tNum === 14) specialName = "ચૌદસ";
    else if (tNum === 15) specialName = isShukla ? "પૂનમ" : "અમાસ";

    return {
      badge: `${pLabel} ${guNums[tNum]}`,
      title: specialName,
      full: `${pLabel} ${specialName}`,
    };
  }

  if (tradition === "north") {
    const hiNums = [
      "०",
      "१",
      "२",
      "३",
      "४",
      "५",
      "६",
      "७",
      "८",
      "९",
      "१०",
      "११",
      "१२",
      "१३",
      "१४",
      "१५",
    ];
    const pLabel = isShukla ? "शुक्ल" : "कृष्ण";
    let specialName = "";
    if (tNum === 1) specialName = "प्रतिपदा";
    else if (tNum === 2) specialName = "द्वितीया";
    else if (tNum === 3) specialName = "तृतीया";
    else if (tNum === 4) specialName = "चतुर्थी";
    else if (tNum === 5) specialName = "पंचमी";
    else if (tNum === 6) specialName = "षष्ठी";
    else if (tNum === 7) specialName = "सप्तमी";
    else if (tNum === 8) specialName = "अष्टमी";
    else if (tNum === 9) specialName = "नवमी";
    else if (tNum === 10) specialName = "दशमी";
    else if (tNum === 11) specialName = "एकादशी";
    else if (tNum === 12) specialName = "द्वादशी";
    else if (tNum === 13) specialName = "त्रयोदशी";
    else if (tNum === 14) specialName = "चतुर्दशी";
    else if (tNum === 15) specialName = isShukla ? "पूर्णिमा" : "अमावस्या";

    return {
      badge: `${pLabel} ${hiNums[tNum]}`,
      title: specialName,
      full: `${pLabel} ${specialName}`,
    };
  }

  if (tradition === "south") {
    const pLabel = isShukla ? "Śukla" : "Bahula";
    let specialName = "";
    if (tNum === 1) specialName = "Pāḍyami";
    else if (tNum === 2) specialName = "Vidiya";
    else if (tNum === 3) specialName = "Tadiya";
    else if (tNum === 4) specialName = "Chaviti";
    else if (tNum === 5) specialName = "Pañchami";
    else if (tNum === 6) specialName = "Ṣaṣṭhī";
    else if (tNum === 7) specialName = "Saptamī";
    else if (tNum === 8) specialName = "Aṣṭamī";
    else if (tNum === 9) specialName = "Navamī";
    else if (tNum === 10) specialName = "Daśamī";
    else if (tNum === 11) specialName = "Ekādaśī";
    else if (tNum === 12) specialName = "Dvādaśī";
    else if (tNum === 13) specialName = "Trayodaśī";
    else if (tNum === 14) specialName = "Chaturdaśī";
    else if (tNum === 15) specialName = isShukla ? "Pourṇamī" : "Amāvāsyā";

    return {
      badge: `${pLabel.slice(0, 3)} ${tNum}`,
      title: specialName,
      full: `${pLabel} ${specialName}`,
    };
  }

  const pLabel = isShukla ? "Shukla" : "Krishna";
  let sName = day.tithi_name || `${pLabel} ${tNum}`;
  if (tNum === 15) sName = isShukla ? "Purnima" : "Amavasya";
  return {
    badge: `${pLabel} ${tNum}`,
    title: sName,
    full: sName,
  };
}

export function getDayNakshatraDisplay(name: string, tradition: TraditionType) {
  if (!name) return "";
  if (tradition === "gujarat") {
    return GUJARATI_NAKSHATRAS[name] || name;
  }
  if (tradition === "north") {
    return HINDI_NAKSHATRAS[name] || name;
  }
  return name;
}

const GREGORIAN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const VARA_SANSKRIT_MAP: Record<string, string> = {
  Sunday: "Ravivara (रविवार)",
  Monday: "Somavara (सोमवार)",
  Tuesday: "Mangalavara (मंगलवार)",
  Wednesday: "Budhavara (बुधवार)",
  Thursday: "Guruvara (गुरुवार)",
  Friday: "Shukravara (शुक्रवार)",
  Saturday: "Shanivara (शनिवार)",
};

const VARA_LORD_MAP: Record<string, string> = {
  Sunday: "Sun (Surya)",
  Monday: "Moon (Chandra)",
  Tuesday: "Mars (Mangala)",
  Wednesday: "Mercury (Budha)",
  Thursday: "Jupiter (Brihaspati)",
  Friday: "Venus (Shukra)",
  Saturday: "Saturn (Shani)",
};

const INAUSPICIOUS_YOGAS = new Set([
  "Vishkambha",
  "Atiganda",
  "Shula",
  "Ganda",
  "Vyaghata",
  "Vajra",
  "Vyatipata",
  "Parigha",
  "Vaidhriti",
]);

const FIXED_KARANAS = new Set(["Shakuni", "Chatushpada", "Naga", "Kimstughna"]);

export default function PanchangaView() {
  const { showToast } = useToast();

  // Primary Tab: "calendar" | "daily" | "muhurtha"
  const [activeTab, setActiveTab] = useState<"calendar" | "daily" | "muhurtha">("calendar");

  // Separate Traditional View
  const [traditionView, setTraditionView] = useState<TraditionType>("gujarat");

  // Layout presentation in Calendar: 7-Day Grid vs Paksha View vs Agenda View
  const [calendarLayout, setCalendarLayout] = useState<"grid" | "paksha" | "agenda">("grid");

  // Mobile Paksha Tab ("Shukla" vs "Krishna")
  const [activePakshaTab, setActivePakshaTab] = useState<"Shukla" | "Krishna">("Shukla");

  // Daily Choghadiya & Horas Day/Night Tab on Mobile
  const [choghadiyaTab, setChoghadiyaTab] = useState<"day" | "night">("day");
  const [horaTab, setHoraTab] = useState<"day" | "night">("day");

  // Active Date & Selection for Calendar
  const now = useMemo(() => new Date(), []);
  const todayFormatted = useMemo(() => {
    const d = String(now.getDate()).padStart(2, "0");
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const y = now.getFullYear();
    return `${d}/${m}/${y}`;
  }, [now]);

  const [calYear, setCalYear] = useState<number>(now.getFullYear());
  const [selectedMasaIdx, setSelectedMasaIdx] = useState<number>((now.getMonth() + 7) % 12);
  const [selectedMasaType, setSelectedMasaType] = useState<string>("regular");
  const [isAdhikSelected, setIsAdhikSelected] = useState<boolean>(false);
  const [calGregMonth, setCalGregMonth] = useState<number>(now.getMonth() + 1);

  // Month Calendar Data
  const [calendarData, setCalendarData] = useState<any>(null);
  const [calendarLoading, setCalendarLoading] = useState<boolean>(false);
  const [selectedDayDetail, setSelectedDayDetail] = useState<any>(null);
  const [selectedDayPreview, setSelectedDayPreview] = useState<any>(null);

  // Daily Panchanga State
  const [panchangDate, setPanchangDate] = useState<string>("");
  const [panchangTime, setPanchangTime] = useState<string>("12:00");
  const [panchangCityInput, setPanchangCityInput] = useState<string>("");
  const [selectedPanchangCity, setSelectedPanchangCity] = useState<any>(null);
  const [panchangData, setPanchangData] = useState<any>(null);
  const [panchangLoading, setPanchangLoading] = useState<boolean>(false);

  // Live Vedic Clock Ticker
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Debounced City Search
  const { results: panchangCityResults, setResults: setPanchangCityResults } = useCitySearch(
    panchangCityInput,
    selectedPanchangCity,
    500,
  );

  // Live Timer Update
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Initialize System-wide Cached Location & Data on Mount
  useEffect(() => {
    const d = String(now.getDate()).padStart(2, "0");
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const y = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");

    const formattedDate = `${d}/${m}/${y}`;
    const formattedTime = `${hh}:${mm}`;

    setPanchangDate(formattedDate);
    setPanchangTime(formattedTime);

    // Retrieve system-wide cached location
    const cachedCity = getCachedLocation();
    setSelectedPanchangCity(cachedCity);
    setPanchangCityInput(cachedCity.name);

    // Initial Fetch Daily Panchang
    const fetchInitialPanchang = async () => {
      try {
        const payload = {
          date: formattedDate,
          time: formattedTime,
          city: cachedCity.name,
          lat: cachedCity.lat,
          lon: cachedCity.lon,
          timezone: cachedCity.timezone,
        };
        const res = await calculateChart(payload);
        if (res && res.panchanga) {
          setPanchangData(res.panchanga);
        }
      } catch (err) {
        console.error("Failed to load initial Panchang:", err);
      }
    };

    // Initial Fetch Monthly Calendar (automatically detects current Hindu month)
    const fetchInitialCalendar = async () => {
      setCalendarLoading(true);
      try {
        const payload = {
          year: y,
          month: now.getMonth() + 1,
          lat: cachedCity.lat,
          lon: cachedCity.lon,
          timezone: cachedCity.timezone,
          tradition: "gujarat",
          view_mode: "lunar",
        };
        const res = await calculateCalendar(payload);
        if (res) {
          setCalendarData(res);
          if (typeof res.primary_masa_index === "number") {
            setSelectedMasaIdx(res.primary_masa_index);
          }
          setIsAdhikSelected(res.is_adhika || false);
          setSelectedMasaType(res.masa_type || "regular");
          // Set preview day to today or first day
          if (res.days && res.days.length > 0) {
            const todayDay = res.days.find((d: any) => d.date === formattedDate);
            setSelectedDayPreview(todayDay || res.days[0]);
          }
        }
      } catch (err) {
        console.error("Failed to load initial Calendar:", err);
      } finally {
        setCalendarLoading(false);
      }
    };

    fetchInitialPanchang();
    fetchInitialCalendar();

    // Listen for system-wide location changes across tabs/components
    const handleLocationSync = (e: any) => {
      if (e?.detail) {
        setSelectedPanchangCity(e.detail);
        setPanchangCityInput(e.detail.name);
        fetchMonthCalendar(traditionView, undefined, calGregMonth, calYear, e.detail);
      }
    };
    window.addEventListener("vedic_location_changed", handleLocationSync);
    return () => window.removeEventListener("vedic_location_changed", handleLocationSync);
  }, []);

  // Fetch Month Calendar according to Selected Tradition
  const fetchMonthCalendar = async (
    targetTradition: TraditionType,
    targetMasa?: number,
    targetGregMonth: number = calGregMonth,
    targetYear: number = calYear,
    cityObj: any = selectedPanchangCity,
    targetMasaType: string = "regular",
    targetIsAdhik: boolean = false,
  ) => {
    if (!cityObj || typeof cityObj.lat !== "number" || typeof cityObj.lon !== "number") return;
    setCalendarLoading(true);
    try {
      const isEnglish = targetTradition === "english";
      const traditionParam =
        targetTradition === "north"
          ? "north"
          : targetTradition === "gujarat"
            ? "gujarat"
            : targetTradition === "south"
              ? "south"
              : "amanta";
      const viewModeParam = isEnglish ? "gregorian" : "lunar";

      const payload = {
        year: targetYear,
        month: targetGregMonth,
        lat: cityObj.lat,
        lon: cityObj.lon,
        timezone: typeof cityObj.timezone === "number" ? cityObj.timezone : 5.5,
        tradition: traditionParam,
        view_mode: viewModeParam,
        lunar_masa: isEnglish ? undefined : targetMasa,
        masa_type: isEnglish ? undefined : targetMasaType,
        is_adhik: isEnglish ? undefined : targetIsAdhik,
      };

      const res = await calculateCalendar(payload);
      if (res && res.days && res.days.length > 0) {
        setCalendarData(res);
        if (typeof res.primary_masa_index === "number") {
          setSelectedMasaIdx(res.primary_masa_index);
        }
        setIsAdhikSelected(res.is_adhika || false);
        setSelectedMasaType(res.masa_type || "regular");
        const todayDay = res.days.find((d: any) => d.date === todayFormatted);
        setSelectedDayPreview(todayDay || res.days[0]);
      }
    } catch (err) {
      console.warn("Calendar update background fetch warning:", err);
    } finally {
      setCalendarLoading(false);
    }
  };

  // Switch Tradition View
  const handleTraditionViewChange = (newTradition: TraditionType) => {
    setTraditionView(newTradition);
    if (newTradition === "english") {
      fetchMonthCalendar("english", undefined, calGregMonth, calYear, selectedPanchangCity);
    } else {
      // Find the Hindu month corresponding to the currently viewed Gregorian date
      fetchMonthCalendar(
        newTradition,
        undefined,
        calGregMonth,
        calYear,
        selectedPanchangCity,
        "regular",
        false,
      );
    }
  };

  const handlePrevMonth = () => {
    if (traditionView === "english") {
      let newM = calGregMonth - 1;
      let newY = calYear;
      if (newM < 1) {
        newM = 12;
        newY -= 1;
      }
      setCalGregMonth(newM);
      setCalYear(newY);
      fetchMonthCalendar(traditionView, selectedMasaIdx, newM, newY, selectedPanchangCity);
    } else {
      const available = calendarData?.available_masas;
      if (available && available.length > 0) {
        const currentIdx = available.findIndex(
          (m: any) => m.index === selectedMasaIdx && (isAdhikSelected ? m.is_adhik : !m.is_adhik),
        );
        if (currentIdx > 0) {
          const prev = available[currentIdx - 1];
          setSelectedMasaIdx(prev.index);
          setIsAdhikSelected(prev.is_adhik);
          setSelectedMasaType(prev.masa_type);
          fetchMonthCalendar(
            traditionView,
            prev.index,
            calGregMonth,
            calYear,
            selectedPanchangCity,
            prev.masa_type,
            prev.is_adhik,
          );
        } else {
          const newY = calYear - 1;
          setCalYear(newY);
          const lastMasa = 11;
          setSelectedMasaIdx(lastMasa);
          setIsAdhikSelected(false);
          setSelectedMasaType("regular");
          fetchMonthCalendar(
            traditionView,
            lastMasa,
            calGregMonth,
            newY,
            selectedPanchangCity,
            "regular",
            false,
          );
        }
      } else {
        let newMasa = selectedMasaIdx - 1;
        let newY = calYear;
        if (newMasa < 0) {
          newMasa = 11;
          newY -= 1;
        }
        setSelectedMasaIdx(newMasa);
        setCalYear(newY);
        fetchMonthCalendar(
          traditionView,
          newMasa,
          calGregMonth,
          newY,
          selectedPanchangCity,
          "regular",
          false,
        );
      }
    }
  };

  const handleNextMonth = () => {
    if (traditionView === "english") {
      let newM = calGregMonth + 1;
      let newY = calYear;
      if (newM > 12) {
        newM = 1;
        newY += 1;
      }
      setCalGregMonth(newM);
      setCalYear(newY);
      fetchMonthCalendar(traditionView, selectedMasaIdx, newM, newY, selectedPanchangCity);
    } else {
      const available = calendarData?.available_masas;
      if (available && available.length > 0) {
        const currentIdx = available.findIndex(
          (m: any) => m.index === selectedMasaIdx && (isAdhikSelected ? m.is_adhik : !m.is_adhik),
        );
        if (currentIdx >= 0 && currentIdx < available.length - 1) {
          const next = available[currentIdx + 1];
          setSelectedMasaIdx(next.index);
          setIsAdhikSelected(next.is_adhik);
          setSelectedMasaType(next.masa_type);
          fetchMonthCalendar(
            traditionView,
            next.index,
            calGregMonth,
            calYear,
            selectedPanchangCity,
            next.masa_type,
            next.is_adhik,
          );
        } else {
          const newY = calYear + 1;
          setCalYear(newY);
          const firstMasa = 0;
          setSelectedMasaIdx(firstMasa);
          setIsAdhikSelected(false);
          setSelectedMasaType("regular");
          fetchMonthCalendar(
            traditionView,
            firstMasa,
            calGregMonth,
            newY,
            selectedPanchangCity,
            "regular",
            false,
          );
        }
      } else {
        let newMasa = selectedMasaIdx + 1;
        let newY = calYear;
        if (newMasa > 11) {
          newMasa = 0;
          newY += 1;
        }
        setSelectedMasaIdx(newMasa);
        setCalYear(newY);
        fetchMonthCalendar(
          traditionView,
          newMasa,
          calGregMonth,
          newY,
          selectedPanchangCity,
          "regular",
          false,
        );
      }
    }
  };

  const handleSelectCity = (city: any) => {
    setSelectedPanchangCity(city);
    setPanchangCityInput(city.name);
    setPanchangCityResults([]);
    // Update system-wide cache
    setCachedLocation(city);
    fetchMonthCalendar(traditionView, selectedMasaIdx, calGregMonth, calYear, city);
  };

  const handleCalculatePanchang = async () => {
    if (!panchangDate) {
      showToast("Please enter a valid date.", "error");
      return;
    }

    setPanchangLoading(true);
    try {
      const payload = {
        date: panchangDate,
        time: panchangTime,
        city: selectedPanchangCity?.name || "New Delhi, India",
        lat: selectedPanchangCity?.lat || 28.6139,
        lon: selectedPanchangCity?.lon || 77.209,
        timezone: selectedPanchangCity?.timezone || 5.5,
      };

      const res = await calculateChart(payload);
      if (res && res.panchanga) {
        setPanchangData(res.panchanga);
        showToast("Vedic Panchang calculated successfully.", "success");
      }
    } catch (e: any) {
      let msg = "Error calculating Panchang. Please check inputs and try again.";
      try {
        const body = await e?.response?.json?.();
        if (body?.detail) msg = body.detail;
      } catch {}
      showToast(msg, "error");
    } finally {
      setPanchangLoading(false);
    }
  };

  // Real-time Live Vedic Time Calculations based on Sunrise
  const liveVedicClock = useMemo(() => {
    if (!panchangData || !panchangData.sunrise) return null;
    const [sH, sM] = panchangData.sunrise.split(":").map(Number);
    if (isNaN(sH) || isNaN(sM)) return null;

    const sunriseMins = sH * 60 + sM;
    const nowMins =
      currentTime.getHours() * 60 + currentTime.getMinutes() + currentTime.getSeconds() / 60;
    let diffMins = nowMins - sunriseMins;
    if (diffMins < 0) diffMins += 1440;

    const totalGhatis = diffMins / 24.0;
    const ghati = Math.floor(totalGhatis) % 60;
    const remVighati = (totalGhatis - Math.floor(totalGhatis)) * 60;
    const vighati = Math.floor(remVighati) % 60;
    const vipal = Math.floor((remVighati - Math.floor(remVighati)) * 60) % 60;

    const isDay =
      nowMins >= sunriseMins &&
      nowMins < (panchangData.sunset ? parseTimeMins(panchangData.sunset) : 1110);
    const dayLen = panchangData.sunset ? parseTimeMins(panchangData.sunset) - sunriseMins : 720;

    let praharNum = 1;
    let praharName = "Pratah Prahar";
    let praharSanskrit = "प्रातः प्रहर";
    let muhurtaNum = 1;

    if (isDay) {
      const pIdx = Math.min(3, Math.floor((nowMins - sunriseMins) / (dayLen / 4)));
      praharNum = pIdx + 1;
      muhurtaNum = Math.min(15, Math.floor((nowMins - sunriseMins) / (dayLen / 15)) + 1);
      const praharList = [
        ["Pratah Prahar (Dawn to Morning)", "प्रातः प्रहर"],
        ["Madhyahna Prahar (Midday / Noon)", "मध्याह्न प्रहर"],
        ["Aparahna Prahar (Afternoon)", "अपराह्न प्रहर"],
        ["Sayahna Prahar (Late Afternoon)", "सायाह्न प्रहर"],
      ];
      praharName = praharList[pIdx][0];
      praharSanskrit = praharList[pIdx][1];
    } else {
      let nightMins = nowMins - (panchangData.sunset ? parseTimeMins(panchangData.sunset) : 1110);
      if (nightMins < 0) nightMins += 1440;
      const nightLen = 1440 - dayLen;
      const pIdx = Math.min(3, Math.floor(nightMins / (nightLen / 4)));
      praharNum = pIdx + 5;
      muhurtaNum = Math.min(15, Math.floor(nightMins / (nightLen / 15))) + 16;
      const praharList = [
        ["Pradosha Prahar (First Night)", "प्रदोष प्रहर"],
        ["Nishitha Prahar (Midnight)", "निशीथ प्रहर"],
        ["Triyama Prahar (Late Night)", "त्रियामा प्रहर"],
        ["Usha Prahar (Pre-Dawn / Brahma)", "उषा प्रहर"],
      ];
      praharName = praharList[pIdx][0];
      praharSanskrit = praharList[pIdx][1];
    }

    return {
      ghati,
      vighati,
      vipal,
      praharNum,
      praharName,
      praharSanskrit,
      muhurtaNum,
    };
  }, [panchangData, currentTime]);

  // Check if a time slot is active right now
  const isTimeSlotActive = (startStr: string, endStr: string) => {
    if (!startStr || !endStr) return false;
    const nowMins = currentTime.getHours() * 60 + currentTime.getMinutes();
    const sMins = parseTimeMins(startStr);
    const eMins = parseTimeMins(endStr);
    if (eMins < sMins) {
      return nowMins >= sMins || nowMins < eMins;
    }
    return nowMins >= sMins && nowMins < eMins;
  };

  // Current Month list based on Tradition
  const activeMonthList = useMemo(() => {
    if (traditionView === "gujarat") return HINDU_MONTHS_KARTIKADI;
    if (traditionView === "north" || traditionView === "south") return HINDU_MONTHS_CHAITRADI;
    return [];
  }, [traditionView]);

  // Heading Calculation based on Tradition
  const currentMonthHeading = useMemo(() => {
    if (!calendarData) return "Vedic Calendar";
    if (traditionView === "english") {
      return `${GREGORIAN_MONTHS[calGregMonth - 1]} ${calYear}`;
    }
    const vs = calendarData.primary_vikram_samvat || calYear + 57;
    const ss = calendarData.primary_shaka_samvat || calYear - 78;
    const isAdhik = calendarData.is_adhika || false;
    const curInfo = activeMonthList.find((b: any) => b.idx === selectedMasaIdx) || {
      gu: calendarData.primary_masa || "માસ",
      hi: calendarData.primary_masa || "मास",
      sa: calendarData.primary_masa || "Masa",
    };

    if (traditionView === "gujarat") {
      const guMasa = isAdhik ? `અધિક ${curInfo.gu}` : curInfo.gu;
      return `${guMasa} માસ (વિ.સં. ${vs})`;
    }
    if (traditionView === "north") {
      const hiMasa = isAdhik ? `अधिक ${curInfo.hi}` : curInfo.hi;
      return `${hiMasa} मास (वि.सं. ${vs})`;
    }
    if (traditionView === "south") {
      const saMasa = isAdhik ? `Adhika ${curInfo.sa}` : curInfo.sa;
      return `${saMasa} Masa (शालिवाहन शक ${ss})`;
    }
    return `${curInfo.sa} Masa ${vs} Vikram Samvat`;
  }, [calendarData, traditionView, selectedMasaIdx, calGregMonth, calYear, activeMonthList]);

  return (
    <div className="space-y-6 sm:space-y-8 animate-fadeIn text-foreground max-w-6xl mx-auto px-3 sm:px-6 pb-12">
      {/* Top Header & Section Title */}
      <div className="text-center space-y-3 pt-2 sm:pt-4">
        <h1 className="text-2xl sm:text-4xl font-heading text-primary font-bold tracking-wide">
          Vedic Panchangam
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground font-serif max-w-2xl mx-auto px-2">
          Traditional Hindu Lunisolar Calendar, Five Cosmic Limbs of Time, and Real-time Vedic Kaala
          Maana.
        </p>

        {/* Responsive Segmented Mode Switcher */}
        <div className="w-full max-w-lg mx-auto pt-2">
          <div className="grid grid-cols-2 p-1 bg-card/60 rounded-2xl border border-border/40 backdrop-blur-md shadow-inner">
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`py-2.5 px-2 sm:px-3 rounded-xl font-heading text-[11px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 ${
                activeTab === "calendar"
                  ? "bg-primary text-primary-foreground font-bold shadow-md"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("daily")}
              className={`py-2.5 px-2 sm:px-3 rounded-xl font-heading text-[11px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 ${
                activeTab === "daily"
                  ? "bg-primary text-primary-foreground font-bold shadow-md"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Daily Panchang</span>
            </button>
            {/* Shubh Muhurtha Tab disabled per user request:
            <button
              type="button"
              onClick={() => setActiveTab("muhurtha")}
              className={`py-2.5 px-2 sm:px-3 rounded-xl font-heading text-[11px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 ${
                activeTab === "muhurtha"
                  ? "bg-primary text-primary-foreground font-bold shadow-md"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Shubh Muhurtha</span>
            </button>
            */}
          </div>
        </div>
      </div>

      {/* Real-time Live Traditional Vedic Clock Widget */}
      {liveVedicClock && panchangData && (
        <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-primary/10 pb-3 gap-2">
            <div>
              <span className="text-[10px] font-heading text-secondary tracking-widest uppercase block">
                Live Vedic Kaala Maana (वैदिक काल गणना)
              </span>
              <h3 className="text-base sm:text-lg font-heading text-primary font-bold">
                Ishta Kala (इष्टकाल - Elapsed Solar Time)
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs font-heading bg-primary/10 text-primary px-3 py-1 rounded-full border border-primary/20 self-start sm:self-auto">
              <Clock className="w-3.5 h-3.5 animate-pulse text-primary shrink-0" />
              <span>
                Sunrise: <strong>{panchangData.sunrise || "--:--"}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 text-center">
            {/* Ishta Kala in Ghati, Vighati, Vipal */}
            <div className="bg-card/40 p-3 sm:p-4 rounded-xl border border-border/20 space-y-1">
              <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase tracking-wider block">
                Elapsed Ishta Kala
              </span>
              <div className="font-heading text-lg sm:text-xl text-primary font-extrabold tracking-wider">
                {liveVedicClock.ghati}{" "}
                <span className="text-[10px] font-normal text-muted-foreground">Gh</span>{" "}
                {liveVedicClock.vighati}{" "}
                <span className="text-[10px] font-normal text-muted-foreground">Vigh</span>{" "}
                <span className="hidden sm:inline">
                  {liveVedicClock.vipal}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">Vip</span>
                </span>
              </div>
              <p className="text-[8px] sm:text-[9px] text-muted-foreground font-serif">
                1 Ghati = 24m | 1 Vighati = 24s
              </p>
            </div>

            {/* Current Prahar */}
            <div className="bg-card/40 p-3 sm:p-4 rounded-xl border border-border/20 space-y-1">
              <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase tracking-wider block">
                Prahar ({liveVedicClock.praharNum}/8)
              </span>
              <div className="font-heading text-xs sm:text-sm text-foreground font-bold truncate">
                {liveVedicClock.praharSanskrit}
              </div>
              <p className="text-[8px] sm:text-[9px] text-muted-foreground font-serif truncate">
                {liveVedicClock.praharName.split("(")[0]}
              </p>
            </div>

            {/* Active Muhurta */}
            <div className="bg-card/40 p-3 sm:p-4 rounded-xl border border-border/20 space-y-1">
              <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase tracking-wider block">
                Active Muhurta ({liveVedicClock.muhurtaNum}/30)
              </span>
              <div className="font-heading text-xs sm:text-sm text-primary font-bold truncate">
                {panchangData.vedic_time?.muhurta_name || "Abhijit"} Muhurta
              </div>
              <p className="text-[8px] sm:text-[9px] text-muted-foreground font-serif truncate">
                Cosmic vibration
              </p>
            </div>

            {/* Cosmic Samvat Context */}
            <div className="bg-card/40 p-3 sm:p-4 rounded-xl border border-border/20 space-y-1">
              <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase tracking-wider block">
                Cosmic Eras (संवत्सर)
              </span>
              <div className="font-heading text-[11px] sm:text-xs text-foreground font-semibold">
                VS {panchangData.vikram_samvat || "2083"} | SS {panchangData.shaka_samvat || "1948"}
              </div>
              <p className="text-[8px] sm:text-[9px] text-muted-foreground font-serif truncate">
                {panchangData.samvatsara_name || "Krodhana"} Samvatsara
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 1: MONTHLY HINDU CALENDAR ──────────────────────────────────── */}
      {activeTab === "calendar" && (
        <div className="space-y-4 sm:space-y-6">
          {/* Tradition Switcher Bar (Mobile Horizontal Swipeable Pills) */}
          <div className="glass-parchment p-2 sm:p-3 rounded-2xl vedic-border shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[10px] sm:text-xs font-heading text-secondary font-bold uppercase tracking-wider px-1">
              Tradition View:
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 scroll-smooth">
              <button
                type="button"
                onClick={() => handleTraditionViewChange("gujarat")}
                className={`px-3 py-1.5 rounded-xl font-heading text-xs whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  traditionView === "gujarat"
                    ? "bg-primary text-primary-foreground font-bold shadow-sm"
                    : "bg-card/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                Gujarat (કાર્તિકાદિ)
              </button>
              <button
                type="button"
                onClick={() => handleTraditionViewChange("north")}
                className={`px-3 py-1.5 rounded-xl font-heading text-xs whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  traditionView === "north"
                    ? "bg-primary text-primary-foreground font-bold shadow-sm"
                    : "bg-card/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                North India (पूर्णिमान्त)
              </button>
              <button
                type="button"
                onClick={() => handleTraditionViewChange("south")}
                className={`px-3 py-1.5 rounded-xl font-heading text-xs whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  traditionView === "south"
                    ? "bg-primary text-primary-foreground font-bold shadow-sm"
                    : "bg-card/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                South India (शालिवाहन)
              </button>
              <button
                type="button"
                onClick={() => handleTraditionViewChange("english")}
                className={`px-3 py-1.5 rounded-xl font-heading text-xs whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  traditionView === "english"
                    ? "bg-secondary text-secondary-foreground font-bold shadow-sm"
                    : "bg-card/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                English (Gregorian)
              </button>
            </div>
          </div>

          {/* Calendar Control Bar */}
          <div className="glass-parchment p-4 sm:p-5 rounded-2xl vedic-border shadow-xl space-y-3.5">
            {/* Top Tier: Month Navigation on Left, Layout Switcher on Right */}
            <div className="flex flex-col lg:flex-row items-center justify-between gap-3 pb-3 border-b border-primary/10">
              {/* Month Navigation & Heading */}
              <div className="flex items-center gap-2 sm:gap-3 w-full lg:w-auto justify-between lg:justify-start min-w-0">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  disabled={calendarLoading}
                  className="p-2 sm:p-2.5 rounded-full bg-card/60 border border-border/40 hover:bg-primary/10 text-primary transition-all cursor-pointer disabled:opacity-50 shrink-0"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>

                <div className="text-center lg:text-left min-w-0 flex-1">
                  <h2 className="text-base sm:text-xl md:text-2xl font-heading text-primary font-bold truncate">
                    {currentMonthHeading}
                  </h2>
                  {calendarData && (
                    <p className="text-[9px] sm:text-[10px] text-muted-foreground font-serif mt-0.5 truncate">
                      {calendarData.primary_ritu} | {calendarData.primary_ayana}
                      {calendarData.primary_samvatsara
                        ? ` | ${calendarData.primary_samvatsara}`
                        : ""}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  disabled={calendarLoading}
                  className="p-2 sm:p-2.5 rounded-full bg-card/60 border border-border/40 hover:bg-primary/10 text-primary transition-all cursor-pointer disabled:opacity-50 shrink-0"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>

              {/* Layout Switcher (Grid vs Paksha vs Agenda List) - Fixed position & width */}
              <div className="w-full lg:w-auto flex items-center justify-center bg-card/50 p-1 rounded-xl border border-border/30 text-xs font-heading shrink-0">
                <button
                  type="button"
                  onClick={() => setCalendarLayout("grid")}
                  className={`flex-1 lg:flex-initial py-1.5 px-3 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    calendarLayout === "grid"
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="7-Day Grid View"
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>7-Day Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarLayout("paksha")}
                  className={`flex-1 lg:flex-initial py-1.5 px-3 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    calendarLayout === "paksha"
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Paksha View"
                >
                  <Columns className="w-3.5 h-3.5 shrink-0" />
                  <span>Paksha</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarLayout("agenda")}
                  className={`flex-1 lg:flex-initial py-1.5 px-3 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    calendarLayout === "agenda"
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Agenda List View"
                >
                  <List className="w-3.5 h-3.5 shrink-0" />
                  <span>List</span>
                </button>
              </div>
            </div>

            {/* Bottom Tier: Reference Location on Left, Quick Jump Controls on Right */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              {/* Location Bar with System-wide Cache Indicator */}
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-serif w-full sm:w-auto justify-between sm:justify-start">
                <div className="flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="truncate">
                    Ref:{" "}
                    <strong className="text-foreground">
                      {selectedPanchangCity?.name || "New Delhi, India"}
                    </strong>
                  </span>
                </div>
                <span className="text-[8px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-full font-heading shrink-0">
                  Cached System-wide
                </span>
              </div>

              {/* Quick Jump Dropdowns & Inputs */}
              <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end">
                {traditionView === "english" ? (
                  <select
                    value={calGregMonth}
                    onChange={(e) => {
                      const m = parseInt(e.target.value, 10);
                      setCalGregMonth(m);
                      fetchMonthCalendar(
                        traditionView,
                        selectedMasaIdx,
                        m,
                        calYear,
                        selectedPanchangCity,
                      );
                    }}
                    className="flex-1 sm:flex-initial bg-card/60 border border-border/40 text-foreground font-heading text-xs rounded-lg px-2.5 py-1.5 focus:border-primary outline-none cursor-pointer min-w-[120px]"
                  >
                    {GREGORIAN_MONTHS.map((name, idx) => (
                      <option key={idx} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={`${selectedMasaIdx}_${isAdhikSelected ? "adhik" : selectedMasaType === "nija" ? "nija" : "regular"}`}
                    onChange={(e) => {
                      const [mStr, typeStr] = e.target.value.split("_");
                      const m = parseInt(mStr, 10);
                      const isAdhik = typeStr === "adhik";
                      setSelectedMasaIdx(m);
                      setIsAdhikSelected(isAdhik);
                      setSelectedMasaType(typeStr);
                      fetchMonthCalendar(
                        traditionView,
                        m,
                        calGregMonth,
                        calYear,
                        selectedPanchangCity,
                        typeStr,
                        isAdhik,
                      );
                    }}
                    className="flex-1 sm:flex-initial bg-card/60 border border-border/40 text-foreground font-heading text-xs rounded-lg px-2.5 py-1.5 focus:border-primary outline-none cursor-pointer min-w-[150px]"
                  >
                    {calendarData?.available_masas && calendarData.available_masas.length > 0
                      ? calendarData.available_masas.map((m: any, idx: number) => {
                          const optVal = `${m.index}_${m.is_adhik ? "adhik" : m.masa_type === "nija" ? "nija" : "regular"}`;
                          const baseInfo = activeMonthList.find((b: any) => b.idx === m.index) || {
                            gu: m.name,
                            hi: m.name,
                            sa: m.name,
                          };
                          let label = "";
                          if (traditionView === "gujarat") {
                            label = m.is_adhik
                              ? `અધિક ${baseInfo.gu}`
                              : m.masa_type === "nija"
                                ? `નિજ ${baseInfo.gu}`
                                : baseInfo.gu;
                          } else if (traditionView === "north") {
                            label = m.is_adhik
                              ? `अधिक ${baseInfo.hi}`
                              : m.masa_type === "nija"
                                ? `शुद्ध ${baseInfo.hi}`
                                : baseInfo.hi;
                          } else {
                            label = m.is_adhik
                              ? `Adhika ${baseInfo.sa} Masa`
                              : m.masa_type === "nija"
                                ? `Nija ${baseInfo.sa} Masa`
                                : `${baseInfo.sa} Masa`;
                          }
                          return (
                            <option key={idx} value={optVal}>
                              {label}
                            </option>
                          );
                        })
                      : activeMonthList.map((m) => (
                          <option key={m.idx} value={`${m.idx}_regular`}>
                            {traditionView === "gujarat"
                              ? m.gu
                              : traditionView === "north"
                                ? m.hi
                                : `${m.sa} Masa`}
                          </option>
                        ))}
                  </select>
                )}

                <input
                  type="number"
                  value={calYear}
                  onChange={(e) => {
                    const y = parseInt(e.target.value, 10);
                    if (!isNaN(y)) {
                      setCalYear(y);
                      fetchMonthCalendar(
                        traditionView,
                        selectedMasaIdx,
                        calGregMonth,
                        y,
                        selectedPanchangCity,
                      );
                    }
                  }}
                  className="w-16 sm:w-20 bg-card/60 border border-border/40 text-foreground font-heading text-xs rounded-lg px-2 py-1.5 focus:border-primary outline-none text-center"
                  placeholder="Year"
                />

                <button
                  type="button"
                  onClick={() => {
                    const curY = now.getFullYear();
                    const curM = now.getMonth() + 1;
                    setCalYear(curY);
                    setCalGregMonth(curM);
                    fetchMonthCalendar(
                      traditionView,
                      undefined,
                      curM,
                      curY,
                      selectedPanchangCity,
                      "regular",
                      false,
                    );
                  }}
                  className="px-2.5 py-1.5 bg-card/40 border border-border/40 hover:bg-primary/10 text-primary text-xs font-heading rounded-lg transition-all cursor-pointer whitespace-nowrap"
                >
                  Current
                </button>
              </div>
            </div>
          </div>

          {/* Calendar Grid / Paksha / Agenda Display */}
          {calendarLoading ? (
            <div className="glass-parchment p-12 rounded-2xl vedic-border text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-primary animate-spin mx-auto" />
              <div className="font-heading text-sm text-primary font-bold">
                Calculating Cosmic Ephemeris for Month...
              </div>
            </div>
          ) : calendarData && calendarData.days ? (
            <div className="glass-parchment p-3 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4">
              {/* ─── LAYOUT A: 7-DAY WEEKDAY GRID ─── */}
              {calendarLayout === "grid" && (
                <>
                  {/* Day of Week Headers */}
                  <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center border-b border-primary/10 pb-2">
                    {(traditionView === "gujarat"
                      ? GUJARATI_WEEKDAYS
                      : traditionView === "north"
                        ? HINDI_WEEKDAYS
                        : traditionView === "south"
                          ? SOUTH_WEEKDAYS
                          : ENGLISH_WEEKDAYS
                    ).map((d, i) => (
                      <div key={i} className="space-y-0.5">
                        <div className="font-heading text-[10px] sm:text-xs text-primary font-bold uppercase tracking-wider">
                          <span className="hidden sm:inline">{d.full}</span>
                          <span className="sm:hidden">{d.short}</span>
                        </div>
                        <div className="text-[8px] sm:text-[9px] text-muted-foreground font-serif">
                          {d.en}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Day Cells Grid */}
                  <div className="grid grid-cols-7 gap-1 sm:gap-2">
                    {/* Empty cells for leading weekday offset */}
                    {(() => {
                      const firstDay = calendarData.days[0];
                      if (!firstDay) return null;
                      const [d, m, y] = firstDay.date.split("/").map(Number);
                      const firstDate = new Date(y, m - 1, d);
                      const leadingDays = firstDate.getDay();
                      return Array.from({ length: leadingDays }).map((_, idx) => (
                        <div
                          key={`empty-${idx}`}
                          className="min-h-[52px] sm:min-h-[115px] p-1 sm:p-2.5 rounded-lg sm:rounded-xl bg-card/10 border border-transparent opacity-20"
                        />
                      ));
                    })()}

                    {/* Day Cards with Current Date Highlighting & Responsive Design */}
                    {calendarData.days.map((day: any, idx: number) => {
                      const isEnglish = traditionView === "english";
                      const tithiDisplay = getDayTithiDisplay(day, traditionView);
                      const isToday = day.date === todayFormatted;
                      const isSelectedPreview = selectedDayPreview?.date === day.date;
                      const [dStr, mStr] = (day.date || "").split("/");
                      const gDayNum = parseInt(dStr, 10);
                      const gMonNum = parseInt(mStr, 10);
                      const gMonName = GREGORIAN_MONTHS[gMonNum - 1]?.slice(0, 3) || "";

                      return (
                        <motion.div
                          key={idx}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          onClick={() => {
                            setSelectedDayPreview(day);
                            if (window.innerWidth >= 640) {
                              setSelectedDayDetail(day);
                            }
                          }}
                          className={`min-h-[54px] sm:min-h-[115px] p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl border transition-all text-left flex flex-col justify-between cursor-pointer relative group ${
                            isToday
                              ? "bg-primary/20 border-primary ring-2 ring-primary/50 shadow-md"
                              : isSelectedPreview
                                ? "bg-card/80 border-primary/60 ring-1 ring-primary/30"
                                : "bg-card/40 hover:bg-card/80 border-border/30 hover:border-primary/40 shadow-sm"
                          }`}
                        >
                          {/* Top Row: Left side = Hindu Tithi badge (or English day num), Right side = Gregorian Date in corner */}
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-1">
                              {isEnglish ? (
                                <span
                                  className={`font-heading text-xs sm:text-sm font-bold ${
                                    isToday ? "text-primary font-extrabold" : "text-foreground"
                                  }`}
                                >
                                  {day.day_of_month}
                                </span>
                              ) : (
                                <>
                                  {/* Mobile: Tithi Number Numeral */}
                                  <span
                                    className={`sm:hidden font-heading text-xs font-bold ${
                                      isToday ? "text-primary font-extrabold" : "text-foreground"
                                    }`}
                                  >
                                    {tithiDisplay.badge}
                                  </span>
                                  {/* Desktop: Sanskrit / Regional Label */}
                                  <span
                                    className={`hidden sm:inline font-heading text-xs truncate max-w-[85px] ${
                                      isToday
                                        ? "text-primary font-extrabold"
                                        : "text-foreground font-bold"
                                    }`}
                                  >
                                    {tithiDisplay.badge}
                                  </span>
                                </>
                              )}
                              {isToday && (
                                <span className="hidden sm:inline text-[7px] font-heading font-extrabold px-1 py-0.2 rounded bg-primary text-primary-foreground uppercase tracking-wider">
                                  Today
                                </span>
                              )}
                            </div>

                            {/* In Hindu view: show Gregorian Date in corner so solar day is clear */}
                            {!isEnglish ? (
                              <div className="text-right">
                                <span className="text-[9px] sm:text-[10px] font-mono text-muted-foreground font-semibold">
                                  {gDayNum}
                                  {gDayNum === 1 || idx === 0 ? ` ${gMonName}` : ""}
                                </span>
                              </div>
                            ) : (
                              /* Paksha Indicator: Desktop Badge, Mobile Mini Dot */
                              <span
                                className={`hidden sm:inline text-[8px] font-heading px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
                                  day.paksha === "Shukla"
                                    ? "bg-amber-500/10 text-amber-700 border border-amber-500/20"
                                    : "bg-indigo-500/10 text-indigo-700 border border-indigo-500/20"
                                }`}
                              >
                                {day.paksha}
                              </span>
                            )}
                          </div>

                          {/* Desktop Middle: Tithi Name & Nakshatra */}
                          <div className="hidden sm:block space-y-0.5 my-1">
                            <div className="font-heading text-[11px] text-foreground font-semibold truncate">
                              {isEnglish ? day.tithi_name : tithiDisplay.title}
                            </div>
                            <div className="text-[9px] text-muted-foreground font-serif truncate">
                              {getDayNakshatraDisplay(day.nakshatra_name, traditionView)}
                            </div>
                          </div>

                          {/* Desktop Bottom Badges */}
                          <div className="hidden sm:block space-y-1">
                            {day.is_adhika && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-800 dark:text-rose-300 border border-rose-500/30 truncate">
                                Adhik
                              </span>
                            )}
                            {day.is_sankranti && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-amber-600/20 text-amber-900 dark:text-amber-200 border border-amber-600/30 truncate">
                                ☀️ Sankranti
                              </span>
                            )}
                            {day.is_purnima && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 border border-amber-500/30 truncate">
                                Purnima
                              </span>
                            )}
                            {day.is_amavasya && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-100 truncate">
                                Amavasya
                              </span>
                            )}
                            {day.is_ekadashi && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-800 border border-purple-500/30 truncate">
                                Ekadashi Vrat
                              </span>
                            )}
                            {day.is_pradosh && (
                              <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-800 border border-blue-500/30 truncate">
                                Pradosh Vrat
                              </span>
                            )}
                            {day.festival &&
                              !day.is_purnima &&
                              !day.is_amavasya &&
                              !day.is_ekadashi && (
                                <span className="block text-[8px] font-heading font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-800 border border-emerald-500/30 truncate">
                                  {day.festival}
                                </span>
                              )}
                          </div>

                          {/* Mobile Bottom Indicator Dots */}
                          <div className="flex sm:hidden items-center gap-1 justify-end pt-1">
                            {day.is_adhika && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-rose-500 ring-1 ring-rose-600"
                                title="Adhik Masa"
                              />
                            )}
                            {day.is_sankranti && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-amber-600 ring-1 ring-amber-700"
                                title="Sankranti"
                              />
                            )}
                            {day.festival && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                                title={day.festival}
                              />
                            )}
                            {day.is_ekadashi && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-purple-500"
                                title="Ekadashi"
                              />
                            )}
                            {day.is_purnima && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-amber-400 ring-1 ring-amber-600"
                                title="Purnima"
                              />
                            )}
                            {day.is_amavasya && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-slate-900"
                                title="Amavasya"
                              />
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>

                  {/* Mobile Interactive Selected Day Preview Card */}
                  {selectedDayPreview && (
                    <div className="sm:hidden bg-card/60 p-3.5 rounded-xl border border-primary/30 space-y-2 mt-3 animate-fadeIn">
                      <div className="flex items-center justify-between border-b border-border/20 pb-2">
                        <div>
                          <span className="text-[9px] font-heading text-secondary uppercase font-bold tracking-wider block">
                            Selected Day ({selectedDayPreview.date})
                          </span>
                          <h4 className="font-heading text-sm text-primary font-bold">
                            {selectedDayPreview.tithi_name} ({selectedDayPreview.paksha} Paksha)
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedDayDetail(selectedDayPreview)}
                          className="px-2.5 py-1 bg-primary text-primary-foreground text-[10px] font-heading font-bold rounded-lg shadow-sm"
                        >
                          View Details
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="bg-card/40 p-2 rounded-lg border border-border/10">
                          <span className="text-[9px] text-muted-foreground block font-heading">
                            Nakshatra
                          </span>
                          <span className="font-semibold text-foreground">
                            {selectedDayPreview.nakshatra_name}
                          </span>
                        </div>
                        <div className="bg-card/40 p-2 rounded-lg border border-border/10">
                          <span className="text-[9px] text-muted-foreground block font-heading">
                            Day (Vara)
                          </span>
                          <span className="font-semibold text-foreground">
                            {selectedDayPreview.vara_sanskrit}
                          </span>
                        </div>
                      </div>

                      {selectedDayPreview.festival && (
                        <div className="text-[11px] font-heading text-emerald-700 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/20 font-bold">
                          🎉 {selectedDayPreview.festival}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ─── LAYOUT B: TWO PAKSHA COLUMNS (WITH MOBILE TABS) ─── */}
              {calendarLayout === "paksha" && (
                <div className="space-y-4">
                  {/* Mobile Paksha Tab Switcher */}
                  <div className="md:hidden grid grid-cols-2 p-1 bg-card/50 rounded-xl border border-border/30 text-xs font-heading">
                    <button
                      type="button"
                      onClick={() => setActivePakshaTab("Shukla")}
                      className={`py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                        activePakshaTab === "Shukla"
                          ? "bg-amber-500/20 text-amber-900 border border-amber-500/30 font-bold shadow-sm"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5 text-amber-600" /> Shukla Paksha
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePakshaTab("Krishna")}
                      className={`py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                        activePakshaTab === "Krishna"
                          ? "bg-indigo-500/20 text-indigo-900 border border-indigo-500/30 font-bold shadow-sm"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5 text-indigo-600" /> Krishna Paksha
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Shukla Paksha Column */}
                    <div
                      className={`space-y-3 bg-card/30 p-3 sm:p-4 rounded-xl border border-border/20 ${
                        activePakshaTab === "Shukla" ? "block" : "hidden md:block"
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                        <h3 className="font-heading text-xs sm:text-sm text-amber-700 font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <Sun className="w-3.5 h-3.5" />
                          {traditionView === "gujarat"
                            ? "સુદ પક્ષ (શુક્લ પક્ષ)"
                            : traditionView === "north"
                              ? "शुक्ल पक्ष (सुदी)"
                              : "Shukla Paksha (Waxing)"}
                        </h3>
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                          {traditionView === "gujarat"
                            ? "સુદ ૧ થી પૂનમ"
                            : traditionView === "north"
                              ? "शुक्ल १ से पूर्णिमा"
                              : "Tithi 1 to 15"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {calendarData.days
                          .filter((d: any) => d.paksha === "Shukla")
                          .map((day: any, i: number) => {
                            const isEnglish = traditionView === "english";
                            const tithiDisplay = getDayTithiDisplay(day, traditionView);
                            const [dStr, mStr] = (day.date || "").split("/");
                            const gDayNum = parseInt(dStr, 10);
                            const gMonNum = parseInt(mStr, 10);
                            const gMonName = GREGORIAN_MONTHS[gMonNum - 1]?.slice(0, 3) || "";

                            const tLabel = isEnglish
                              ? `${day.day_of_month} ${gMonName} - ${day.tithi_name}`
                              : `${tithiDisplay.full} (${gDayNum} ${gMonName})`;
                            const isToday = day.date === todayFormatted;
                            return (
                              <div
                                key={i}
                                onClick={() => setSelectedDayDetail(day)}
                                className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between text-xs ${
                                  isToday
                                    ? "bg-primary/20 border-primary ring-1 ring-primary/50 shadow-md"
                                    : "bg-card/60 hover:bg-amber-500/10 border-border/20 hover:border-amber-500/30"
                                }`}
                              >
                                <div className="space-y-0.5 min-w-0 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-heading text-xs font-bold text-primary block truncate">
                                      {tLabel}
                                    </span>
                                    {isToday && (
                                      <span className="text-[7px] font-heading font-extrabold px-1 py-0.2 rounded bg-primary text-primary-foreground uppercase shrink-0">
                                        Today
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground font-serif block truncate">
                                    {getDayNakshatraDisplay(day.nakshatra_name, traditionView)} |{" "}
                                    {day.vara_sanskrit}
                                  </span>
                                </div>
                                <div className="text-right shrink-0">
                                  {day.festival ? (
                                    <span className="font-heading text-[10px] font-bold text-emerald-700 block max-w-[120px] truncate">
                                      {day.festival}
                                    </span>
                                  ) : day.is_purnima ? (
                                    <span className="font-heading text-[10px] font-bold text-amber-800 block">
                                      {traditionView === "gujarat"
                                        ? "પૂનમ વ્રત"
                                        : traditionView === "north"
                                          ? "पूर्णिमा व्रत"
                                          : traditionView === "south"
                                            ? "Pourṇamī Vratam"
                                            : "Purnima Vrat"}
                                    </span>
                                  ) : day.is_ekadashi ? (
                                    <span className="font-heading text-[10px] font-bold text-purple-800 block">
                                      {traditionView === "gujarat"
                                        ? "અગિયારસ વ્રત"
                                        : traditionView === "north"
                                          ? "एकादशी व्रत"
                                          : "Ekadashi Vrat"}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {/* Krishna Paksha Column */}
                    <div
                      className={`space-y-3 bg-card/30 p-3 sm:p-4 rounded-xl border border-border/20 ${
                        activePakshaTab === "Krishna" ? "block" : "hidden md:block"
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-indigo-500/20 pb-2">
                        <h3 className="font-heading text-xs sm:text-sm text-indigo-700 font-bold uppercase tracking-wider flex items-center gap-1.5">
                          <Moon className="w-3.5 h-3.5" />
                          {traditionView === "gujarat"
                            ? "વદ પક્ષ (કૃષ્ણ પક્ષ)"
                            : traditionView === "north"
                              ? "कृष्ण पक्ष (बदी)"
                              : traditionView === "south"
                                ? "Bahula Pakṣa (Krishna)"
                                : "Krishna Paksha (Waning)"}
                        </h3>
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                          {traditionView === "gujarat"
                            ? "વદ ૧ થી અમાસ"
                            : traditionView === "north"
                              ? "कृष्ण १ से अमावस्या"
                              : traditionView === "south"
                                ? "Bahula 1 to Amāvāsyā"
                                : "Tithi 16 to 30"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {calendarData.days
                          .filter((d: any) => d.paksha === "Krishna")
                          .map((day: any, i: number) => {
                            const isEnglish = traditionView === "english";
                            const tithiDisplay = getDayTithiDisplay(day, traditionView);
                            const [dStr, mStr] = (day.date || "").split("/");
                            const gDayNum = parseInt(dStr, 10);
                            const gMonNum = parseInt(mStr, 10);
                            const gMonName = GREGORIAN_MONTHS[gMonNum - 1]?.slice(0, 3) || "";

                            const tLabel = isEnglish
                              ? `${day.day_of_month} ${gMonName} - ${day.tithi_name}`
                              : `${tithiDisplay.full} (${gDayNum} ${gMonName})`;
                            const isToday = day.date === todayFormatted;
                            return (
                              <div
                                key={i}
                                onClick={() => setSelectedDayDetail(day)}
                                className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between text-xs ${
                                  isToday
                                    ? "bg-primary/20 border-primary ring-1 ring-primary/50 shadow-md"
                                    : "bg-card/60 hover:bg-indigo-500/10 border-border/20 hover:border-indigo-500/30"
                                }`}
                              >
                                <div className="space-y-0.5 min-w-0 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-heading text-xs font-bold text-primary block truncate">
                                      {tLabel}
                                    </span>
                                    {isToday && (
                                      <span className="text-[7px] font-heading font-extrabold px-1 py-0.2 rounded bg-primary text-primary-foreground uppercase shrink-0">
                                        Today
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground font-serif block truncate">
                                    {getDayNakshatraDisplay(day.nakshatra_name, traditionView)} |{" "}
                                    {day.vara_sanskrit}
                                  </span>
                                </div>
                                <div className="text-right shrink-0">
                                  {day.festival ? (
                                    <span className="font-heading text-[10px] font-bold text-emerald-700 block max-w-[120px] truncate">
                                      {day.festival}
                                    </span>
                                  ) : day.is_amavasya ? (
                                    <span className="font-heading text-[10px] font-bold text-slate-800 block">
                                      {traditionView === "gujarat"
                                        ? "અમાસ / પિતૃ"
                                        : traditionView === "north"
                                          ? "अमावस्या / पितृ"
                                          : traditionView === "south"
                                            ? "Amāvāsyā / Tarpanam"
                                            : "Amavasya"}
                                    </span>
                                  ) : day.is_ekadashi ? (
                                    <span className="font-heading text-[10px] font-bold text-purple-800 block">
                                      {traditionView === "gujarat"
                                        ? "અગિયારસ વ્રત"
                                        : traditionView === "north"
                                          ? "एकादशी व्रत"
                                          : "Ekadashi Vrat"}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── LAYOUT C: AGENDA / CHRONOLOGICAL DAY-BY-DAY LIST ─── */}
              {calendarLayout === "agenda" && (
                <div className="space-y-2.5">
                  {calendarData.days.map((day: any, i: number) => {
                    const isToday = day.date === todayFormatted;
                    const isEnglish = traditionView === "english";
                    const tithiDisplay = getDayTithiDisplay(day, traditionView);
                    const [dStr, mStr] = (day.date || "").split("/");
                    const gDayNum = parseInt(dStr, 10);
                    const gMonNum = parseInt(mStr, 10);
                    const gMonName = GREGORIAN_MONTHS[gMonNum - 1]?.slice(0, 3) || "";

                    return (
                      <div
                        key={i}
                        onClick={() => setSelectedDayDetail(day)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isToday
                            ? "bg-primary/20 border-primary ring-2 ring-primary/40 shadow-md"
                            : "bg-card/50 hover:bg-card/80 border-border/20"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Date Badge */}
                          <div className="w-12 h-12 rounded-xl bg-card/80 border border-border/30 flex flex-col items-center justify-center shrink-0">
                            <span className="font-heading text-xs font-extrabold text-primary">
                              {gDayNum}
                            </span>
                            <span className="text-[8px] font-serif text-muted-foreground uppercase">
                              {gMonName}
                            </span>
                          </div>

                          {/* Day Details */}
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-heading text-xs font-bold text-foreground truncate">
                                {isEnglish ? day.tithi_name : tithiDisplay.full}
                              </span>
                              <span
                                className={`text-[8px] font-heading px-1.5 py-0.2 rounded ${
                                  day.paksha === "Shukla"
                                    ? "bg-amber-500/20 text-amber-800"
                                    : "bg-indigo-500/20 text-indigo-800"
                                }`}
                              >
                                {day.paksha}
                              </span>
                              {isToday && (
                                <span className="text-[7px] font-heading font-extrabold px-1 py-0.2 rounded bg-primary text-primary-foreground uppercase">
                                  Today
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-muted-foreground font-serif truncate">
                              {getDayNakshatraDisplay(day.nakshatra_name, traditionView)} |{" "}
                              {day.vara_sanskrit} | Sunrise: {day.sunrise}
                            </div>
                          </div>
                        </div>

                        {/* Festival / Vrat Badge */}
                        <div className="text-right shrink-0">
                          {day.festival ? (
                            <span className="px-2 py-1 bg-emerald-500/20 border border-emerald-500/30 rounded-lg text-[10px] font-heading font-bold text-emerald-800 block">
                              {day.festival}
                            </span>
                          ) : day.is_purnima ? (
                            <span className="px-2 py-1 bg-amber-500/20 border border-amber-500/30 rounded-lg text-[10px] font-heading font-bold text-amber-800 block">
                              Purnima Vrat
                            </span>
                          ) : day.is_amavasya ? (
                            <span className="px-2 py-1 bg-slate-800 text-slate-100 rounded-lg text-[10px] font-heading font-bold block">
                              Amavasya
                            </span>
                          ) : day.is_ekadashi ? (
                            <span className="px-2 py-1 bg-purple-500/20 border border-purple-500/30 rounded-lg text-[10px] font-heading font-bold text-purple-800 block">
                              Ekadashi
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Monthly Important Vrats & Events Quick Reference */}
              {calendarData && calendarData.days && (
                <div className="bg-card/30 p-3 sm:p-5 rounded-2xl border border-border/20 space-y-3 mt-4">
                  <div className="flex items-center justify-between border-b border-border/10 pb-2">
                    <h3 className="font-heading text-xs sm:text-sm text-secondary font-bold uppercase tracking-wider">
                      Important Festivals & Vrats
                    </h3>
                    <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                      Auspicious Timings
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {calendarData.days
                      .filter((d: any) => d.vrats && d.vrats.length > 0)
                      .map((d: any, i: number) => (
                        <div
                          key={i}
                          onClick={() => setSelectedDayDetail(d)}
                          className="p-2.5 rounded-xl bg-card/50 hover:bg-primary/10 border border-border/20 hover:border-primary/30 transition-all cursor-pointer flex items-center justify-between text-xs"
                        >
                          <div className="space-y-0.5 min-w-0 pr-2">
                            <span className="font-heading text-xs font-bold text-primary block truncate">
                              {d.vrats.join(", ")}
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif block truncate">
                              {d.tithi_name} ({d.paksha} Paksha)
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-heading text-xs font-bold text-foreground block">
                              {d.vara_sanskrit}
                            </span>
                            <span className="text-[8px] sm:text-[9px] text-muted-foreground font-serif">
                              {d.date}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* Day Detail Modal / Mobile Bottom Sheet */}
          <AnimatePresence>
            {selectedDayDetail && (
              <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0, y: 50 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 50 }}
                  className="bg-background glass-parchment border-t sm:border border-primary/20 shadow-2xl rounded-t-3xl sm:rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 sm:space-y-6 max-h-[88vh] sm:max-h-[90vh] overflow-y-auto scroll-thin relative"
                >
                  {/* Mobile Grab Handle */}
                  <div className="w-12 h-1.5 bg-muted-foreground/30 rounded-full mx-auto mb-2 sm:hidden" />

                  <div className="flex items-center justify-between border-b border-primary/10 pb-3">
                    <div>
                      <span className="text-[9px] sm:text-[10px] font-heading text-secondary tracking-widest uppercase block">
                        Detailed Vedic Panchang ({selectedDayDetail.date})
                      </span>
                      <h3 className="text-lg sm:text-xl font-heading text-primary font-bold">
                        {selectedDayDetail.tithi_name} ({selectedDayDetail.paksha} Paksha)
                      </h3>
                      <p className="text-xs text-muted-foreground font-serif mt-0.5">
                        {selectedDayDetail.vara_sanskrit} ({selectedDayDetail.day_of_week})
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedDayDetail(null)}
                      className="p-2 rounded-full hover:bg-card/80 text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Adhik Masa / Sankranti Event Banners */}
                  {selectedDayDetail.is_adhika && (
                    <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-center gap-2.5 text-xs font-heading text-rose-800 dark:text-rose-200">
                      <span className="text-base">✨</span>
                      <div>
                        <strong>Adhik Māsa (અધિક માસ / अधिक मास)</strong>: This day belongs to the
                        intercalary lunar month. Special period dedicated to Purushottama worship,
                        japa, and spiritual observances.
                      </div>
                    </div>
                  )}

                  {selectedDayDetail.is_sankranti && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-center gap-2.5 text-xs font-heading text-amber-900 dark:text-amber-200">
                      <span className="text-base">☀️</span>
                      <div>
                        <strong>Surya Saṅkrānti (सूर्य संक्रान्ति)</strong>: Solar transit ingress into
                        new zodiac sign occurs today. Highly auspicious for daan, snaan, and surya
                        arghya.
                      </div>
                    </div>
                  )}

                  {/* Cosmic Context */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-center">
                    <div className="bg-card/40 p-2.5 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        Tradition Masa
                      </span>
                      <span className="text-[11px] sm:text-xs font-heading font-bold text-foreground">
                        {selectedDayDetail.masa_amanta} (Amanta)
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        North Masa
                      </span>
                      <span className="text-[11px] sm:text-xs font-heading font-bold text-foreground">
                        {selectedDayDetail.masa_purnimanta} (Purnimanta)
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        Ritu / Season
                      </span>
                      <span className="text-[11px] sm:text-xs font-heading font-bold text-primary">
                        {selectedDayDetail.ritu || "Grishma"}
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        Ayana
                      </span>
                      <span className="text-[11px] sm:text-xs font-heading font-bold text-foreground">
                        {selectedDayDetail.ayana || "Dakshinayana"}
                      </span>
                    </div>
                  </div>

                  {/* 5 Cosmic Limbs */}
                  <div className="space-y-2.5 sm:space-y-3">
                    <h4 className="font-heading text-xs sm:text-sm text-primary font-bold uppercase tracking-wider">
                      Five Cosmic Limbs (पंच-अंग)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                      <div className="bg-card/40 p-3 rounded-xl border border-border/20 flex items-center justify-between">
                        <div>
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase block">
                            Tithi (Lunar Day)
                          </span>
                          <span className="font-heading text-xs sm:text-sm text-foreground font-semibold">
                            {selectedDayDetail.tithi_name}
                          </span>
                        </div>
                        <span className="text-xs font-serif text-muted-foreground">
                          {selectedDayDetail.paksha}
                        </span>
                      </div>

                      <div className="bg-card/40 p-3 rounded-xl border border-border/20 flex items-center justify-between">
                        <div>
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase block">
                            Nakshatra (Constellation)
                          </span>
                          <span className="font-heading text-xs sm:text-sm text-foreground font-semibold">
                            {selectedDayDetail.nakshatra_name}
                          </span>
                        </div>
                      </div>

                      <div className="bg-card/40 p-3 rounded-xl border border-border/20 flex items-center justify-between">
                        <div>
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase block">
                            Yoga (Luni-Solar Angle)
                          </span>
                          <span className="font-heading text-xs sm:text-sm text-foreground font-semibold">
                            {selectedDayDetail.yoga_name}
                          </span>
                        </div>
                      </div>

                      <div className="bg-card/40 p-3 rounded-xl border border-border/20 flex items-center justify-between">
                        <div>
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase block">
                            Karana (Half Tithi)
                          </span>
                          <span className="font-heading text-xs sm:text-sm text-foreground font-semibold">
                            {selectedDayDetail.karana_name}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Sun & Auspicious Timings */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-center">
                    <div className="bg-card/40 p-2.5 sm:p-3 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        Sunrise
                      </span>
                      <span className="text-xs font-heading font-bold text-foreground">
                        {selectedDayDetail.sunrise}
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 sm:p-3 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-muted-foreground font-heading uppercase block">
                        Sunset
                      </span>
                      <span className="text-xs font-heading font-bold text-foreground">
                        {selectedDayDetail.sunset}
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 sm:p-3 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-destructive font-heading uppercase block">
                        Rahu Kaal
                      </span>
                      <span className="text-xs font-heading font-bold text-destructive">
                        {selectedDayDetail.rahu_kaal}
                      </span>
                    </div>
                    <div className="bg-card/40 p-2.5 sm:p-3 rounded-xl border border-border/20">
                      <span className="text-[8px] sm:text-[9px] text-primary font-heading uppercase block">
                        Abhijit Muhurat
                      </span>
                      <span className="text-xs font-heading font-bold text-primary">
                        {selectedDayDetail.abhijit_muhurat}
                      </span>
                    </div>
                  </div>

                  {/* Vrats & Festivals on This Day */}
                  {selectedDayDetail.vrats && selectedDayDetail.vrats.length > 0 && (
                    <div className="bg-primary/5 p-3.5 sm:p-4 rounded-xl border border-primary/20 space-y-2">
                      <span className="text-[9px] sm:text-[10px] font-heading text-secondary uppercase tracking-widest block">
                        Auspicious Observances & Vrats
                      </span>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {selectedDayDetail.vrats.map((v: string, i: number) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 bg-primary/10 border border-primary/30 rounded-lg text-xs font-heading text-primary font-semibold"
                          >
                            {v}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* ─── TAB 2: DAILY PANCHANG & VEDIC TIME ──────────────────────────────── */}
      {activeTab === "daily" && (
        <div className="space-y-4 sm:space-y-6">
          {/* Custom Date / Time / City Selection Form */}
          <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4">
            <h3 className="font-heading text-base sm:text-lg text-primary font-bold">
              Calculate Specific Day Panchang
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              {/* Date with Today Helper */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-heading text-muted-foreground block">
                    Date (DD/MM/YYYY)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPanchangDate(todayFormatted)}
                    className="text-[10px] font-heading text-primary hover:underline cursor-pointer"
                  >
                    Set Today
                  </button>
                </div>
                <input
                  type="text"
                  value={panchangDate}
                  onChange={(e) => setPanchangDate(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full bg-card/60 border border-border/40 text-foreground font-heading text-sm rounded-xl px-3.5 py-2.5 focus:border-primary outline-none"
                />
              </div>

              {/* Time with Now Helper */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-heading text-muted-foreground block">
                    Time (HH:MM 24hr)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      const hh = String(d.getHours()).padStart(2, "0");
                      const mm = String(d.getMinutes()).padStart(2, "0");
                      setPanchangTime(`${hh}:${mm}`);
                    }}
                    className="text-[10px] font-heading text-primary hover:underline cursor-pointer"
                  >
                    Set Now
                  </button>
                </div>
                <input
                  type="time"
                  value={panchangTime}
                  onChange={(e) => setPanchangTime(e.target.value)}
                  className="w-full bg-card/60 border border-border/40 text-foreground font-heading text-sm rounded-xl px-3.5 py-2.5 focus:border-primary outline-none"
                />
              </div>

              {/* City Search */}
              <div className="space-y-1.5 relative">
                <label className="text-xs font-heading text-muted-foreground block">
                  City / Location
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={panchangCityInput}
                    onChange={(e) => {
                      setPanchangCityInput(e.target.value);
                      setSelectedPanchangCity(null);
                    }}
                    placeholder="Search city..."
                    className="w-full bg-card/60 border border-border/40 text-foreground font-heading text-sm rounded-xl pl-9 pr-3.5 py-2.5 focus:border-primary outline-none"
                  />
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                </div>

                {/* City Results Dropdown */}
                {panchangCityResults && panchangCityResults.length > 0 && !selectedPanchangCity && (
                  <div className="absolute z-30 top-full left-0 right-0 mt-1 bg-background/95 border border-primary/20 shadow-xl rounded-xl max-h-48 overflow-y-auto">
                    {panchangCityResults.map((c: any, i: number) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSelectCity(c)}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-primary/10 text-foreground border-b border-border/10 last:border-0 cursor-pointer"
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCalculatePanchang}
              disabled={panchangLoading}
              className="w-full sm:w-auto px-6 py-2.5 bg-primary text-primary-foreground font-heading text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-primary/90 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md"
            >
              {panchangLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              Calculate Vedic Panchang
            </button>
          </div>

          {/* Detailed Panchanga Output */}
          {panchangData &&
            (() => {
              const varaName = panchangData.vara || "Monday";
              const varaDisplay =
                panchangData.vaara?.sanskrit || VARA_SANSKRIT_MAP[varaName] || varaName;
              const varaLord =
                panchangData.vara_lord ||
                panchangData.vaara?.lord ||
                VARA_LORD_MAP[varaName] ||
                "Graha";

              const tithiProgress =
                panchangData.tithi?.progress != null
                  ? panchangData.tithi.progress * 100
                  : panchangData.tithi?.progress_percent || 0;

              const nakProgress =
                panchangData.nakshatra?.progress != null
                  ? panchangData.nakshatra.progress * 100
                  : panchangData.nakshatra?.progress_percent || 0;

              const nakPada =
                panchangData.nakshatra?.pada ||
                (panchangData.nakshatra?.progress != null
                  ? Math.min(4, Math.floor(panchangData.nakshatra.progress * 4) + 1)
                  : 1);
              const nakLord =
                panchangData.nakshatra_lord || panchangData.nakshatra?.lord || "Graha";

              const yogaProgress =
                panchangData.yoga?.progress != null
                  ? panchangData.yoga.progress * 100
                  : panchangData.yoga?.progress_percent || 0;
              const isYogaBenefic =
                panchangData.yoga?.benefic ??
                !INAUSPICIOUS_YOGAS.has(panchangData.yoga?.name || "");

              const karanaProgress =
                panchangData.karana?.progress != null
                  ? panchangData.karana.progress * 100
                  : panchangData.karana?.progress_percent || 0;
              const isFixedKarana =
                panchangData.karana?.is_fixed ?? FIXED_KARANAS.has(panchangData.karana?.name || "");

              const brahmaMuhurtaDisplay =
                panchangData.brahma_muhurta || panchangData.brahma_muhurat || "Pre-dawn";
              const festivalDisplay =
                panchangData.festival ||
                (panchangData.vrats && panchangData.vrats.length > 0
                  ? panchangData.vrats.join(" • ")
                  : null);

              return (
                <div className="space-y-4 sm:space-y-6">
                  {/* Active Hindu Festival / Vrat Banner */}
                  {festivalDisplay && (
                    <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs sm:text-sm font-heading text-amber-800 dark:text-amber-200 shadow-sm animate-fadeIn">
                      <div className="flex items-center gap-2.5">
                        <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
                        <div>
                          <span className="text-[9px] uppercase tracking-wider text-muted-foreground block font-sans">
                            Sacred Hindu Festival / Vrat
                          </span>
                          <span className="font-bold text-foreground">{festivalDisplay}</span>
                        </div>
                      </div>
                      {/* Muhurtha button disabled per user request:
                  <button
                    type="button"
                    onClick={() => setActiveTab("muhurtha")}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Check Muhurtha →
                  </button>
                  */}
                    </div>
                  )}

                  {/* 5 Cosmic Limbs Card */}
                  <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4 sm:space-y-6">
                    <div className="flex items-center justify-between border-b border-primary/10 pb-3">
                      <div>
                        <span className="text-[9px] sm:text-[10px] font-heading text-secondary tracking-widest uppercase block">
                          Five Cosmic Limbs
                        </span>
                        <h3 className="text-lg sm:text-xl font-heading text-primary font-bold">
                          Pancha-Anga (पञ्च-अङ्ग)
                        </h3>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-heading text-foreground font-semibold block">
                          {varaDisplay}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                          Lord: {varaLord}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      {/* Tithi */}
                      <div className="bg-card/40 p-3.5 sm:p-4 rounded-xl border border-border/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase">
                            1. Tithi (Lunar Phase)
                          </span>
                          <span className="text-[8px] sm:text-[9px] font-heading px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                            {panchangData.paksha}
                          </span>
                        </div>
                        <div className="font-heading text-sm sm:text-base text-primary font-bold">
                          {panchangData.tithi?.name || "Tithi"}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground">
                            <span>Progress</span>
                            <span>{tithiProgress.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-border/40 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full transition-all duration-500"
                              style={{ width: `${tithiProgress}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Nakshatra */}
                      <div className="bg-card/40 p-3.5 sm:p-4 rounded-xl border border-border/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase">
                            2. Nakshatra (Star)
                          </span>
                          <span className="text-[8px] sm:text-[9px] font-heading px-1.5 py-0.5 rounded bg-secondary/10 text-secondary">
                            Pada {nakPada}
                          </span>
                        </div>
                        <div className="font-heading text-sm sm:text-base text-secondary font-bold">
                          {panchangData.nakshatra?.name || "Nakshatra"}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground">
                            <span>Lord: {nakLord}</span>
                            <span>{nakProgress.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-border/40 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-secondary rounded-full transition-all duration-500"
                              style={{ width: `${nakProgress}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Yoga */}
                      <div className="bg-card/40 p-3.5 sm:p-4 rounded-xl border border-border/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase">
                            3. Yoga (Luni-Solar)
                          </span>
                          <span className="text-[8px] sm:text-[9px] font-heading px-1.5 py-0.5 rounded bg-card/80 text-muted-foreground">
                            {isYogaBenefic ? "Auspicious" : "Caution"}
                          </span>
                        </div>
                        <div className="font-heading text-sm sm:text-base text-foreground font-bold">
                          {panchangData.yoga?.name || "Yoga"}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground">
                            <span>Progress</span>
                            <span>{yogaProgress.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-border/40 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-foreground/60 rounded-full transition-all duration-500"
                              style={{ width: `${yogaProgress}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Karana */}
                      <div className="bg-card/40 p-3.5 sm:p-4 rounded-xl border border-border/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] sm:text-[10px] text-muted-foreground font-heading uppercase">
                            4. Karana (Half-Tithi)
                          </span>
                          <span className="text-[8px] sm:text-[9px] font-heading px-1.5 py-0.5 rounded bg-card/80 text-muted-foreground">
                            {isFixedKarana ? "Fixed" : "Movable"}
                          </span>
                        </div>
                        <div className="font-heading text-sm sm:text-base text-foreground font-bold">
                          {panchangData.karana?.name || "Karana"}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground">
                            <span>Progress</span>
                            <span>{karanaProgress.toFixed(1)}%</span>
                          </div>
                          <div className="h-1.5 w-full bg-border/40 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-foreground/60 rounded-full transition-all duration-500"
                              style={{ width: `${karanaProgress}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Auspicious & Inauspicious Timings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                    {/* Auspicious Muhurtas */}
                    <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-3 sm:space-y-4">
                      <div className="flex items-center justify-between border-b border-primary/10 pb-3">
                        <div className="flex items-center gap-2">
                          <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                          <h3 className="font-heading text-sm sm:text-base text-primary font-bold">
                            Auspicious Timings (शुभ मुहूर्त)
                          </h3>
                        </div>
                        {/* Muhurtha shortcut disabled per user request:
                    <button
                      type="button"
                      onClick={() => setActiveTab("muhurtha")}
                      className="text-[10px] font-heading text-primary hover:underline cursor-pointer flex items-center gap-1"
                    >
                      Muhurtha Engine →
                    </button>
                    */}
                      </div>
                      <div className="space-y-2.5 sm:space-y-3">
                        <div className="bg-primary/5 p-3 rounded-xl border border-primary/20 flex items-center justify-between">
                          <div>
                            <span className="font-heading text-xs font-bold text-primary block">
                              Abhijit Muhurat
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                              Best for vital inaugurations & travel
                            </span>
                          </div>
                          <span className="font-heading text-xs font-bold text-foreground bg-card/60 px-2.5 py-1 rounded-lg border border-border/20 shrink-0">
                            {panchangData.abhijit_muhurat || "Midday"}
                          </span>
                        </div>

                        <div className="bg-primary/5 p-3 rounded-xl border border-primary/20 flex items-center justify-between">
                          <div>
                            <span className="font-heading text-xs font-bold text-primary block">
                              Brahma Muhurat
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                              Best for meditation & study
                            </span>
                          </div>
                          <span className="font-heading text-xs font-bold text-foreground bg-card/60 px-2.5 py-1 rounded-lg border border-border/20 shrink-0">
                            {brahmaMuhurtaDisplay}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Inauspicious Kaalas */}
                    <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-3 sm:space-y-4">
                      <div className="flex items-center gap-2 border-b border-destructive/20 pb-3">
                        <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-destructive" />
                        <h3 className="font-heading text-sm sm:text-base text-destructive font-bold">
                          Inauspicious Timings (अशुभ काल)
                        </h3>
                      </div>
                      <div className="space-y-2.5 sm:space-y-3">
                        <div className="bg-destructive/5 p-3 rounded-xl border border-destructive/20 flex items-center justify-between">
                          <div>
                            <span className="font-heading text-xs font-bold text-destructive block">
                              Rahu Kaal
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                              Avoid starting new ventures
                            </span>
                          </div>
                          <span className="font-heading text-xs font-bold text-destructive bg-card/60 px-2.5 py-1 rounded-lg border border-border/20 shrink-0">
                            {panchangData.rahu_kaal || "Not Recommended"}
                          </span>
                        </div>

                        <div className="bg-destructive/5 p-3 rounded-xl border border-destructive/20 flex items-center justify-between">
                          <div>
                            <span className="font-heading text-xs font-bold text-destructive block">
                              Yama Ganda
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-muted-foreground font-serif">
                              Cautionary window ruled by Ketu
                            </span>
                          </div>
                          <span className="font-heading text-xs font-bold text-destructive bg-card/60 px-2.5 py-1 rounded-lg border border-border/20 shrink-0">
                            {panchangData.yama_ganda || "Caution"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 24-Hour Choghadiya Timings */}
                  {(panchangData.choghadiya || panchangData.choghadiya_night) && (
                    <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4 sm:space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-primary/10 pb-3 gap-2">
                        <div>
                          <span className="text-[9px] sm:text-[10px] font-heading text-secondary tracking-widest uppercase block">
                            24-Hour Time Division
                          </span>
                          <h3 className="text-lg sm:text-xl font-heading text-primary font-bold">
                            Choghadiya Timings (चौघड़िया)
                          </h3>
                        </div>

                        {/* Mobile Day/Night Tab Switcher */}
                        <div className="md:hidden grid grid-cols-2 p-1 bg-card/50 rounded-xl border border-border/30 text-xs font-heading">
                          <button
                            type="button"
                            onClick={() => setChoghadiyaTab("day")}
                            className={`py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                              choghadiyaTab === "day"
                                ? "bg-primary text-primary-foreground font-bold shadow-sm"
                                : "text-muted-foreground"
                            }`}
                          >
                            <Sun className="w-3.5 h-3.5" /> Day
                          </button>
                          <button
                            type="button"
                            onClick={() => setChoghadiyaTab("night")}
                            className={`py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                              choghadiyaTab === "night"
                                ? "bg-secondary text-secondary-foreground font-bold shadow-sm"
                                : "text-muted-foreground"
                            }`}
                          >
                            <Moon className="w-3.5 h-3.5" /> Night
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                        {/* Daytime Choghadiya */}
                        <div
                          className={`space-y-3 ${
                            choghadiyaTab === "day" ? "block" : "hidden md:block"
                          }`}
                        >
                          <div className="flex items-center gap-2 text-xs font-heading text-primary font-bold uppercase tracking-wider">
                            <Sun className="w-4 h-4" /> Daytime (Sunrise to Sunset)
                          </div>
                          <div className="space-y-1.5">
                            {panchangData.choghadiya?.map((c: any, i: number) => {
                              const isGood = c.nature === "Auspicious";
                              const isActive = isTimeSlotActive(c.start, c.end);
                              return (
                                <div
                                  key={i}
                                  className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                                    isActive
                                      ? "bg-primary/20 border-primary ring-2 ring-primary/50 shadow-md"
                                      : isGood
                                        ? "bg-primary/10 border-primary/30"
                                        : "bg-card/40 border-border/20"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`font-heading font-bold truncate ${
                                        isGood ? "text-primary" : "text-foreground"
                                      }`}
                                    >
                                      {c.name}
                                    </span>
                                    <span
                                      className={`text-[8px] sm:text-[9px] px-1.5 py-0.2 rounded font-heading shrink-0 ${
                                        isGood
                                          ? "bg-primary/20 text-primary"
                                          : "bg-card/80 text-muted-foreground"
                                      }`}
                                    >
                                      {c.nature}
                                    </span>
                                    {isActive && (
                                      <span className="text-[7px] font-heading font-extrabold px-1.5 py-0.2 rounded-full bg-primary text-primary-foreground uppercase animate-pulse">
                                        Now
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-muted-foreground font-mono text-[10px] sm:text-[11px] shrink-0">
                                    {c.start} - {c.end}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Nighttime Choghadiya */}
                        <div
                          className={`space-y-3 ${
                            choghadiyaTab === "night" ? "block" : "hidden md:block"
                          }`}
                        >
                          <div className="flex items-center gap-2 text-xs font-heading text-secondary font-bold uppercase tracking-wider">
                            <Moon className="w-4 h-4" /> Nighttime (Sunset to Sunrise)
                          </div>
                          <div className="space-y-1.5">
                            {panchangData.choghadiya_night?.map((c: any, i: number) => {
                              const isGood = c.nature === "Auspicious";
                              const isActive = isTimeSlotActive(c.start, c.end);
                              return (
                                <div
                                  key={i}
                                  className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                                    isActive
                                      ? "bg-secondary/20 border-secondary ring-2 ring-secondary/50 shadow-md"
                                      : isGood
                                        ? "bg-secondary/10 border-secondary/30"
                                        : "bg-card/40 border-border/20"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`font-heading font-bold truncate ${
                                        isGood ? "text-secondary" : "text-foreground"
                                      }`}
                                    >
                                      {c.name}
                                    </span>
                                    <span
                                      className={`text-[8px] sm:text-[9px] px-1.5 py-0.2 rounded font-heading shrink-0 ${
                                        isGood
                                          ? "bg-secondary/20 text-secondary"
                                          : "bg-card/80 text-muted-foreground"
                                      }`}
                                    >
                                      {c.nature}
                                    </span>
                                    {isActive && (
                                      <span className="text-[7px] font-heading font-extrabold px-1.5 py-0.2 rounded-full bg-secondary text-secondary-foreground uppercase animate-pulse">
                                        Now
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-muted-foreground font-mono text-[10px] sm:text-[11px] shrink-0">
                                    {c.start} - {c.end}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 24-Hour Planetary Horas */}
                  {(panchangData.horas_day || panchangData.horas_night) && (
                    <div className="glass-parchment p-4 sm:p-6 rounded-2xl vedic-border shadow-xl space-y-4 sm:space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-primary/10 pb-3 gap-2">
                        <div>
                          <span className="text-[9px] sm:text-[10px] font-heading text-secondary tracking-widest uppercase block">
                            24-Hour Planetary Hours
                          </span>
                          <h3 className="text-lg sm:text-xl font-heading text-primary font-bold">
                            Planetary Horas (होरा चक्र)
                          </h3>
                        </div>

                        {/* Mobile Day/Night Tab Switcher */}
                        <div className="md:hidden grid grid-cols-2 p-1 bg-card/50 rounded-xl border border-border/30 text-xs font-heading">
                          <button
                            type="button"
                            onClick={() => setHoraTab("day")}
                            className={`py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                              horaTab === "day"
                                ? "bg-primary text-primary-foreground font-bold shadow-sm"
                                : "text-muted-foreground"
                            }`}
                          >
                            <Sun className="w-3.5 h-3.5" /> Day Horas
                          </button>
                          <button
                            type="button"
                            onClick={() => setHoraTab("night")}
                            className={`py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                              horaTab === "night"
                                ? "bg-secondary text-secondary-foreground font-bold shadow-sm"
                                : "text-muted-foreground"
                            }`}
                          >
                            <Moon className="w-3.5 h-3.5" /> Night Horas
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                        {/* Day Horas */}
                        <div
                          className={`space-y-3 ${horaTab === "day" ? "block" : "hidden md:block"}`}
                        >
                          <div className="flex items-center gap-2 text-xs font-heading text-primary font-bold uppercase tracking-wider">
                            <Sun className="w-4 h-4" /> Daytime Planetary Horas (1 to 12)
                          </div>
                          <div className="space-y-1.5">
                            {panchangData.horas_day?.map((h: any, i: number) => {
                              const isActive = isTimeSlotActive(h.start, h.end);
                              return (
                                <div
                                  key={i}
                                  className={`p-2 sm:p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                                    isActive
                                      ? "bg-primary/20 border-primary ring-2 ring-primary/50 shadow-md"
                                      : "bg-card/40 border-border/20"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[9px] sm:text-[10px] font-mono text-muted-foreground w-4 sm:w-5 shrink-0">
                                      #{h.hora_num}
                                    </span>
                                    <span className="font-heading font-bold text-foreground truncate">
                                      {h.planet} Hora
                                    </span>
                                    <span className="text-[8px] sm:text-[9px] text-muted-foreground font-serif shrink-0">
                                      ({h.nature})
                                    </span>
                                    {isActive && (
                                      <span className="text-[7px] font-heading font-extrabold px-1.5 py-0.2 rounded-full bg-primary text-primary-foreground uppercase animate-pulse">
                                        Now
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-muted-foreground font-mono text-[10px] sm:text-[11px] shrink-0">
                                    {h.start} - {h.end}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Night Horas */}
                        <div
                          className={`space-y-3 ${
                            horaTab === "night" ? "block" : "hidden md:block"
                          }`}
                        >
                          <div className="flex items-center gap-2 text-xs font-heading text-secondary font-bold uppercase tracking-wider">
                            <Moon className="w-4 h-4" /> Nighttime Planetary Horas (13 to 24)
                          </div>
                          <div className="space-y-1.5">
                            {panchangData.horas_night?.map((h: any, i: number) => {
                              const isActive = isTimeSlotActive(h.start, h.end);
                              return (
                                <div
                                  key={i}
                                  className={`p-2 sm:p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                                    isActive
                                      ? "bg-secondary/20 border-secondary ring-2 ring-secondary/50 shadow-md"
                                      : "bg-card/40 border-border/20"
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[9px] sm:text-[10px] font-mono text-muted-foreground w-4 sm:w-5 shrink-0">
                                      #{h.hora_num}
                                    </span>
                                    <span className="font-heading font-bold text-foreground truncate">
                                      {h.planet} Hora
                                    </span>
                                    <span className="text-[8px] sm:text-[9px] text-muted-foreground font-serif shrink-0">
                                      ({h.nature})
                                    </span>
                                    {isActive && (
                                      <span className="text-[7px] font-heading font-extrabold px-1.5 py-0.2 rounded-full bg-secondary text-secondary-foreground uppercase animate-pulse">
                                        Now
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-muted-foreground font-mono text-[10px] sm:text-[11px] shrink-0">
                                    {h.start} - {h.end}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
        </div>
      )}

      {/* ─── MUHURTHA DECISION ENGINE TAB (Disabled per user request) ─── */}
      {/*
      {activeTab === "muhurtha" && (
        <MuhurthaSection initialDate={panchangDate} initialCity={selectedPanchangCity} />
      )}
      */}
    </div>
  );
}

function parseTimeMins(tStr: string): number {
  if (!tStr) return 0;
  const [h, m] = tStr.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return 0;
  return h * 60 + m;
}
