import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: '/', label: 'Focus search bar immediately' },
  { keys: 'D', label: 'Open multi-stop Directions' },
  { keys: 'E', label: 'Open Emergency SOS nearby finder' },
  { keys: 'L', label: 'Switch map theme (Ivory / Night)' },
  { keys: 'M', label: 'Toggle geodesic Distance Ruler' },
  { keys: 'Esc', label: 'Close active sheet, menu or tool' },
  { keys: '?', label: 'Show or hide this shortcuts guide' },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8]" />
            <h2 className="text-sm font-bold text-[#1C1917] dark:text-[#F5F3EE]">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 divide-y divide-[#1C1917]/6 dark:divide-[#F5F3EE]/6">
          {SHORTCUTS.map((sc) => (
            <div key={sc.keys} className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-xs text-[#57534E] dark:text-[#A1A1AA]">{sc.label}</span>
              <kbd className="px-2 py-1 rounded-md bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/12 dark:border-[#F5F3EE]/14 font-mono text-[11px] font-semibold text-[#1C1917] dark:text-[#F5F3EE] shrink-0">
                {sc.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-[#FAF8F4] dark:bg-[#121520] text-[11px] text-[#57534E] dark:text-[#A1A1AA]">
          Shortcuts work anywhere outside text input fields.
        </div>
      </div>
    </div>
  );
};
