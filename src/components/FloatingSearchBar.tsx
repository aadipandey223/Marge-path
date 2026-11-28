import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Clock,
  CornerUpRight,
  Home,
  Loader2,
  MapPin,
  Menu,
  Mic,
  MicOff,
  Route,
  Search,
  ShieldAlert,
  X,
  Zap,
} from 'lucide-react';
import {
  GeocodeResult,
  HomeWorkConfig,
  LatLng,
  RecentTripRecord,
} from '../types/map';
import { searchPlaces } from '../services/api';
import { formatDistance } from '../utils/physics';

interface FloatingSearchBarProps {
  query: string;
  mapCenter: LatLng;
  recentSearches: GeocodeResult[];
  recentTrips: RecentTripRecord[];
  homeWork: HomeWorkConfig;
  voiceLang: 'en-IN' | 'hi-IN';
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  hidden?: boolean;
  sheetOpen: boolean;
  onQueryChange: (value: string) => void;
  onSelectResult: (result: GeocodeResult) => void;
  onSubmitFreeSearch: (text: string) => void;
  onOpenDirections: () => void;
  onOpenMenu: () => void;
  onOpenSos: () => void;
  onRouteHomeWork: (kind: 'home' | 'work') => void;
  onOpenSetHomeWork: (kind: 'home' | 'work') => void;
  onReplayRecentTrip: (trip: RecentTripRecord) => void;
  onChangeVoiceLang: (lang: 'en-IN' | 'hi-IN') => void;
  onClearAll: () => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const FloatingSearchBar: React.FC<FloatingSearchBarProps> = ({
  query,
  mapCenter,
  recentSearches,
  recentTrips,
  homeWork,
  voiceLang,
  searchInputRef,
  hidden = false,
  sheetOpen,
  onQueryChange,
  onSelectResult,
  onSubmitFreeSearch,
  onOpenDirections,
  onOpenMenu,
  onOpenSos,
  onRouteHomeWork,
  onOpenSetHomeWork,
  onReplayRecentTrip,
  onChangeVoiceLang,
  onClearAll,
}) => {
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [listening, setListening] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = searchInputRef || internalInputRef;
  const abortRef = useRef<AbortController | null>(null);
  const speechRef = useRef<ReturnType<SpeechRecognitionCtor['prototype']['constructor']> | null>(null);

  const voiceSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!focused || trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      try {
        const list = await searchPlaces(trimmed, mapCenter, ctrl.signal);
        setResults(list);
        setHighlightIdx(-1);
      } catch (err: any) {
        if (err?.name !== 'AbortError') setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query, focused, mapCenter]);

  const toggleVoiceSearch = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (listening && speechRef.current) {
      try {
        (speechRef.current as { stop: () => void }).stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    try {
      const recog = new Ctor();
      recog.lang = voiceLang;
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          onQueryChange(spoken);
          setFocused(true);
          inputRef.current?.focus();
        }
      };
      recog.onerror = () => setListening(false);
      recog.onend = () => setListening(false);
      speechRef.current = recog;
      setListening(true);
      recog.start();
    } catch {
      setListening(false);
    }
  };

  if (hidden) return null;

  const trimmed = query.trim();
  const showDropdown = focused;
  const displayedItems = trimmed.length >= 2 ? results : recentSearches.slice(0, 4);

  const handlePick = (item: GeocodeResult) => {
    onQueryChange(item.name);
    setFocused(false);
    setResults([]);
    onSelectResult(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (displayedItems.length > 0) {
        setHighlightIdx((i) => Math.min(i + 1, displayedItems.length - 1));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Escape') {
      setFocused(false);
      inputRef.current?.blur();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightIdx >= 0 && displayedItems[highlightIdx]) {
        handlePick(displayedItems[highlightIdx]);
      } else if (results.length > 0) {
        handlePick(results[0]);
      } else if (trimmed.length >= 2) {
        setFocused(false);
        onSubmitFreeSearch(trimmed);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed top-3 left-3 right-3 md:right-auto md:w-[360px] xl:w-[400px] z-35 pointer-events-none"
    >
      <div
        className={`pointer-events-auto flex items-center h-[52px] px-1.5 bg-[#FFFFFF]/96 dark:bg-[#161926]/96 backdrop-blur-md border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 shadow-[0_6px_24px_rgba(28,25,23,0.12)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.45)] transition-all duration-150 ${
          showDropdown ? 'rounded-t-2xl rounded-b-none border-b-transparent' : 'rounded-2xl'
        }`}
      >
        <button
          type="button"
          onClick={onOpenMenu}
          title="Menu, saved & offline routes"
          aria-label="Open menu and saved places"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#D6D3D1] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder={
            listening
              ? voiceLang === 'hi-IN'
                ? 'सुन रहे हैं (Hindi)…'
                : 'Listening (English)…'
              : 'Search MargPath: shops, EV, streets…'
          }
          aria-label="Search places, shops, streets, or EV chargers"
          autoComplete="off"
          className="flex-1 min-w-0 h-full px-1.5 bg-transparent text-[15px] text-[#1C1917] dark:text-[#F5F3EE] placeholder:text-[#78716C] dark:placeholder:text-[#9CA3AF] focus:outline-none"
        />

        {!query && !focused && (
          <kbd className="hidden lg:inline-flex items-center justify-center px-1.5 py-0.5 mr-1 rounded border border-[#1C1917]/12 dark:border-[#F5F3EE]/14 bg-[#FAF8F4] dark:bg-[#1F2336] font-mono text-[10px] text-[#78716C] dark:text-[#9CA3AF] shrink-0">
            /
          </kbd>
        )}

        {loading ? (
          <div className="w-9 h-9 flex items-center justify-center shrink-0">
            <Loader2 className="w-4 h-4 animate-spin text-[#3730A3] dark:text-[#818CF8]" />
          </div>
        ) : query || sheetOpen ? (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              setResults([]);
              onClearAll();
            }}
            title="Clear search (Esc)"
            aria-label="Clear search"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#1C1917] dark:text-[#9CA3AF] dark:hover:text-[#F5F3EE] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}

        {/* English & Hindi Voice Search Button */}
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoiceSearch}
            title={
              listening
                ? 'Stop listening'
                : `Voice search (${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`
            }
            aria-label="Voice search"
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'bg-[#DC2626] text-white'
                : 'text-[#57534E] dark:text-[#D6D3D1] hover:bg-[#F2EFE9] dark:hover:bg-[#222638]'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        <div className="w-px h-6 bg-[#1C1917]/10 dark:bg-[#F5F3EE]/12 mx-1 shrink-0" />

        <button
          type="button"
          onClick={() => {
            setFocused(false);
            onOpenDirections();
          }}
          title="Directions (D)"
          aria-label="Open directions planner"
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#3730A3] hover:bg-[#312E81] dark:bg-[#6366F1] dark:hover:bg-[#4F46E5] text-white shadow-xs transition-colors cursor-pointer shrink-0"
        >
          <CornerUpRight className="w-4 h-4" />
        </button>
      </div>

      {/* Live Dropdown: Home/Work 1-Tap Commute, Emergency SOS, Recent Trips & TomTom Fuzzy Results */}
      {showDropdown && (
        <div className="pointer-events-auto bg-[#FFFFFF]/98 dark:bg-[#161926]/98 backdrop-blur-md border border-t border-[#1C1917]/10 dark:border-[#F5F3EE]/12 rounded-b-2xl shadow-[0_14px_34px_rgba(28,25,23,0.16)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)] overflow-hidden max-h-[65vh] overflow-y-auto custom-scroll">
          {/* Voice Language Selector Bar when Mic supported & input empty */}
          {voiceSupported && trimmed.length < 2 && (
            <div className="px-3.5 py-2 border-b border-[#1C1917]/6 dark:border-[#F5F3EE]/6 flex items-center justify-between bg-[#FAF8F4]/70 dark:bg-[#121520]">
              <span className="text-[11px] text-[#57534E] dark:text-[#9CA3AF]">
                Voice search language
              </span>
              <div className="inline-flex items-center rounded-lg bg-[#EFECE6] dark:bg-[#1F2336] p-0.5">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChangeVoiceLang('en-IN');
                  }}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    voiceLang === 'en-IN'
                      ? 'bg-[#3730A3] text-white'
                      : 'text-[#57534E] dark:text-[#A1A1AA]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChangeVoiceLang('hi-IN');
                  }}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    voiceLang === 'hi-IN'
                      ? 'bg-[#3730A3] text-white'
                      : 'text-[#57534E] dark:text-[#A1A1AA]'
                  }`}
                >
                  हिन्दी
                </button>
              </div>
            </div>
          )}

          {/* Recognition over Recall: Home & Work 1-Tap Commute + Emergency SOS */}
          {trimmed.length < 2 && (
            <div className="p-3 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center justify-between rounded-xl border border-[#1C1917]/8 dark:border-[#F5F3EE]/10 bg-[#FAF8F4] dark:bg-[#1D2133] px-2.5 py-2">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setFocused(false);
                      if (homeWork.home) onRouteHomeWork('home');
                      else onOpenSetHomeWork('home');
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Home className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                        Home
                      </div>
                      <div className="text-[11px] text-[#78716C] dark:text-[#9CA3AF] truncate">
                        {homeWork.home ? homeWork.home.name : 'Tap to set'}
                      </div>
                    </div>
                  </button>
                  {homeWork.home && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setFocused(false);
                        onOpenSetHomeWork('home');
                      }}
                      className="text-[10px] font-medium text-[#3730A3] dark:text-[#818CF8] hover:underline pl-1.5 shrink-0 cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#1C1917]/8 dark:border-[#F5F3EE]/10 bg-[#FAF8F4] dark:bg-[#1D2133] px-2.5 py-2">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setFocused(false);
                      if (homeWork.work) onRouteHomeWork('work');
                      else onOpenSetHomeWork('work');
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Briefcase className="w-4 h-4 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                        Work
                      </div>
                      <div className="text-[11px] text-[#78716C] dark:text-[#9CA3AF] truncate">
                        {homeWork.work ? homeWork.work.name : 'Tap to set'}
                      </div>
                    </div>
                  </button>
                  {homeWork.work && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setFocused(false);
                        onOpenSetHomeWork('work');
                      }}
                      className="text-[10px] font-medium text-[#3730A3] dark:text-[#818CF8] hover:underline pl-1.5 shrink-0 cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setFocused(false);
                  onOpenSos();
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FEF2F2] dark:bg-[#450A0A]/45 border border-[#DC2626]/20 hover:bg-[#FEE2E2] dark:hover:bg-[#450A0A]/70 flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] dark:text-[#F87171] shrink-0" />
                  <span className="text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] truncate">
                    Emergency SOS · Nearest Hospital, Pharmacy, Police
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-[#DC2626] dark:text-[#F87171] shrink-0 pl-2">
                  112
                </span>
              </button>
            </div>
          )}

          {/* 1-Tap Recent Trips */}
          {trimmed.length < 2 && recentTrips.length > 0 && (
            <div className="border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8">
              <div className="px-4 pt-2.5 pb-1 text-[11px] font-medium text-[#78716C] dark:text-[#9CA3AF]">
                Recent trips
              </div>
              {recentTrips.slice(0, 3).map((trip) => (
                <button
                  key={trip.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setFocused(false);
                    onReplayRecentTrip(trip);
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full bg-[#EEF2FF] dark:bg-[#3730A3]/30 flex items-center justify-center shrink-0 text-[#3730A3] dark:text-[#818CF8]">
                    <Route className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                      {trip.originLabel} → {trip.destLabel}
                    </div>
                    <div className="text-[11px] text-[#78716C] dark:text-[#9CA3AF]">
                      {trip.waypoints.length} stops · {trip.profile === 'foot' ? 'Walk' : trip.profile === 'cycling' ? 'Cycle' : 'Drive'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {trimmed.length < 2 && recentSearches.length > 0 && (
            <div className="px-4 pt-2.5 pb-1 text-[11px] font-medium text-[#78716C] dark:text-[#9CA3AF]">
              Recent places
            </div>
          )}

          {trimmed.length >= 2 && !loading && results.length === 0 && (
            <div className="px-4 py-4 flex items-center justify-between gap-2">
              <span className="text-xs text-[#57534E] dark:text-[#9CA3AF]">
                No exact match for &ldquo;{trimmed}&rdquo;
              </span>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setFocused(false);
                  onSubmitFreeSearch(trimmed);
                }}
                className="text-xs font-semibold text-[#3730A3] dark:text-[#818CF8] hover:underline whitespace-nowrap cursor-pointer"
              >
                Search map area
              </button>
            </div>
          )}

          {displayedItems.map((item, idx) => {
            const isRecent = trimmed.length < 2;
            const isEv = Boolean(item.chargingAvailabilityId);
            return (
              <button
                key={`${item.id}_${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handlePick(item);
                }}
                className={`w-full px-3.5 py-2.5 text-left flex items-start gap-3 transition-colors cursor-pointer border-b last:border-b-0 border-[#1C1917]/6 dark:border-[#F5F3EE]/6 ${
                  idx === highlightIdx
                    ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/25'
                    : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-[#F2EFE9] dark:bg-[#222638] flex items-center justify-center shrink-0 mt-0.5 text-[#57534E] dark:text-[#A5B4FC]">
                  {isRecent ? (
                    <Clock className="w-4 h-4" />
                  ) : isEv ? (
                    <Zap className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[#1C1917] dark:text-[#F5F3EE] truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-[#57534E] dark:text-[#9CA3AF] truncate mt-0.5">
                    {item.address}
                  </div>
                  {(item.category || item.distanceMeters !== undefined || item.openingHours) && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#78716C] dark:text-[#9CA3AF] mt-0.5 truncate">
                      {item.category && <span className="capitalize">{item.category}</span>}
                      {item.distanceMeters !== undefined && (
                        <>
                          {item.category && <span aria-hidden="true">·</span>}
                          <span className="font-mono tabular-nums">
                            {formatDistance(item.distanceMeters)}
                          </span>
                        </>
                      )}
                      {item.openingHours && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.openNow
                                ? 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                                : ''
                            }
                          >
                            {item.openingHours}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}

          {trimmed.length >= 2 && results.length > 0 && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setFocused(false);
                onSubmitFreeSearch(trimmed);
              }}
              className="w-full px-4 py-2.5 text-left text-xs font-semibold text-[#3730A3] dark:text-[#818CF8] bg-[#FAF8F4] dark:bg-[#131622] hover:bg-[#F2EFE9] dark:hover:bg-[#1F2336] flex items-center gap-2 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Find all &ldquo;{trimmed}&rdquo; in this map area</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
