import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { searchCity } from "../components/ui/api";

/**
 * Debounced city search hook backed by React Query cache.
 * Returns cached or freshly fetched city results after a configurable debounce delay.
 */
export function useCitySearch(query: string, selectedCity: any, delay = 500) {
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [manualOverride, setManualOverride] = useState<any[] | null>(null);

  const shouldSearch = query.length >= 3 && (!selectedCity || query !== selectedCity.name);

  useEffect(() => {
    setManualOverride(null);
    if (!shouldSearch) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, delay);
    return () => clearTimeout(timer);
  }, [query, shouldSearch, delay]);

  const { data = [] } = useQuery<any[]>({
    queryKey: ["city-search", debouncedQuery.toLowerCase()],
    queryFn: () => searchCity(debouncedQuery),
    enabled: debouncedQuery.length >= 3 && shouldSearch,
    staleTime: 60 * 60 * 1000, // City coordinates are static; cache 1 hour
  });

  const results = manualOverride ?? (shouldSearch && debouncedQuery ? data : []);

  return {
    results,
    setResults: (next: any[]) => setManualOverride(next),
  };
}
