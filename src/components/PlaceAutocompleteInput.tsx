import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { GeocodeResult, LatLng } from '../types/map';
import { INDIA_CITY_PRESETS } from '../data/presets';
import { searchPlaces } from '../services/api';

interface PlaceAutocompleteInputProps {
  value: string;
  placeholder: string;
  biasCenter?: LatLng;
  leadingBadge?: React.ReactNode;
  autoFocus?: boolean;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: GeocodeResult) => void;
  onClear?: () => void;
}

export const PlaceAutocompleteInput: React.FC<PlaceAutocompleteInputProps> = ({
  value,
  placeholder,
  biasCenter,
  leadingBadge,
  autoFocus,
  onChangeText,
  onSelectPlace,
  onClear,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        focusedRef.current = false;
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const getLocalMatches = (q: string): GeocodeResult[] =>
    INDIA_CITY_PRESETS.filter(
      (c) =>
        c.name.toLowerCase().includes(q.toLowerCase()) ||
        c.region.toLowerCase().includes(q.toLowerCase())
    )
      .slice(0, 3)
      .map((c) => ({
        id: `preset_${c.id}`,
        name: c.name,
        address: `${c.region}, India`,
        category: 'city',
        state: c.region,
        lat: c.lat,
        lng: c.lng,
      }));

  useEffect(() => {
    const q = value.trim();
    if (!focusedRef.current || q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const localMatches = getLocalMatches(q);
    if (localMatches.length > 0) {
      setResults(localMatches);
      setOpen(true);
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      try {
        const remote = await searchPlaces(q, biasCenter, ctrl.signal);
        const merged: GeocodeResult[] = [...remote];
        for (const loc of localMatches) {
          if (!merged.some((r) => r.name.toLowerCase() === loc.name.toLowerCase())) {
            merged.unshift(loc);
          }
        }
        setResults(merged.slice(0, 8));
        setOpen(true);
        setHighlightIdx(-1);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setResults(localMatches);
        }
      } finally {
        setLoading(false);
      }
    }, 260);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [value, biasCenter?.lat, biasCenter?.lng]);

  const handleChoose = (item: GeocodeResult) => {
    focusedRef.current = false;
    setOpen(false);
    setResults([]);
    onSelectPlace(item);
  };

  const handleImmediateSubmit = async () => {
    const q = value.trim();
    if (q.length < 2) return;
    if (results.length > 0) {
      const target = results[highlightIdx >= 0 ? highlightIdx : 0];
      if (target) {
        handleChoose(target);
        return;
      }
    }
    const local = getLocalMatches(q);
    setLoading(true);
    try {
      const remote = await searchPlaces(q, biasCenter);
      const top = remote[0] || local[0];
      if (top) {
        handleChoose(top);
      }
    } catch {
      if (local[0]) handleChoose(local[0]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && open && results.length > 0) {
      e.preventDefault();
      setHighlightIdx((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp' && open && results.length > 0) {
      e.preventDefault();
      setHighlightIdx((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleImmediateSubmit();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-0">
      <div className="flex items-center gap-2 px-3 py-2 bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 rounded-xl focus-within:border-[#3730A3] dark:focus-within:border-[#6366F1] focus-within:bg-white dark:focus-within:bg-[#161926] transition-colors">
        {leadingBadge ?? (
          <button
            type="button"
            onClick={handleImmediateSubmit}
            className="text-[#78716C] hover:text-[#3730A3] dark:hover:text-[#818CF8] shrink-0 cursor-pointer"
            aria-label="Search place"
            title="Search"
          >
            <Search className="w-4 h-4" />
          </button>
        )}
        <input
          type="text"
          value={value}
          autoFocus={autoFocus}
          onFocus={() => {
            focusedRef.current = true;
            if (results.length > 0) setOpen(true);
          }}
          onChange={(e) => {
            focusedRef.current = true;
            onChangeText(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full bg-transparent text-sm text-[#1C1917] dark:text-[#F5F3EE] placeholder:text-[#78716C] dark:placeholder:text-[#9CA3AF] outline-none truncate"
          aria-label={placeholder}
        />
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3] dark:text-[#818CF8] shrink-0" />}
        {value && !loading && (
          <button
            type="button"
            onClick={() => {
              onChangeText('');
              setResults([]);
              setOpen(false);
              onClear?.();
            }}
            className="p-0.5 rounded text-[#78716C] hover:text-[#1C1917] dark:hover:text-white cursor-pointer shrink-0"
            aria-label="Clear input"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul
          className="absolute left-0 right-0 top-full mt-1 z-50 max-h-60 overflow-y-auto custom-scroll bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 rounded-xl shadow-[0_12px_30px_rgba(28,25,23,0.16)] divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6"
          role="listbox"
        >
          {results.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleChoose(item)}
                className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                  idx === highlightIdx
                    ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/30'
                    : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                }`}
              >
                <MapPin className="w-4 h-4 text-[#78716C] mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-[#57534E] dark:text-[#9CA3AF] truncate">
                    {item.address}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
