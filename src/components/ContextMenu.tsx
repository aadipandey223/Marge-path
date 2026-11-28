import React, { useEffect, useRef } from 'react';
import { Clock, Copy, MapPin, Navigation, PlusCircle, Store } from 'lucide-react';
import { ContextMenuState } from '../types/map';

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onDirectionsFrom: (lat: number, lng: number) => void;
  onAddStop: (lat: number, lng: number) => void;
  onDirectionsTo: (lat: number, lng: number) => void;
  onReachableRange: (lat: number, lng: number) => void;
  onFindNearbyFuel: (lat: number, lng: number) => void;
  onCopyCoords: (lat: number, lng: number) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  onClose,
  onDirectionsFrom,
  onAddStop,
  onDirectionsTo,
  onReachableRange,
  onFindNearbyFuel,
  onCopyCoords,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const clampedX = Math.min(menu.x, window.innerWidth - 245);
  const clampedY = Math.min(menu.y, window.innerHeight - 260);

  return (
    <div
      ref={ref}
      style={{ left: clampedX, top: clampedY }}
      className="fixed z-50 w-60 bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 rounded-2xl shadow-[0_12px_34px_rgba(28,25,23,0.18)] py-1.5 text-sm overflow-hidden"
      role="menu"
    >
      <div className="px-3.5 py-2 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 font-mono tabular-nums text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
        {menu.lat.toFixed(5)}° N, {menu.lng.toFixed(5)}° E
      </div>

      <button
        type="button"
        onClick={() => {
          onDirectionsFrom(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <Navigation className="w-3.5 h-3.5 text-emerald-600" />
        <span>Directions from here</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onAddStop(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <PlusCircle className="w-3.5 h-3.5 text-[#D97706]" />
        <span>Add stop here</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onDirectionsTo(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <MapPin className="w-3.5 h-3.5 text-red-600" />
        <span>Directions to here</span>
      </button>

      <div className="my-1 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8" />

      <button
        type="button"
        onClick={() => {
          onReachableRange(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <Clock className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
        <span>15 min reachable area</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onFindNearbyFuel(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <Store className="w-3.5 h-3.5 text-[#D97706]" />
        <span>Find shops &amp; stores nearby</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onCopyCoords(menu.lat, menu.lng);
          onClose();
        }}
        className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] flex items-center gap-2.5 cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5 text-[#57534E] dark:text-[#A1A1AA]" />
        <span>Copy coordinates</span>
      </button>
    </div>
  );
};
