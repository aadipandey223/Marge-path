import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#3730A3] hover:bg-[#312E81] dark:bg-[#6366F1] dark:hover:bg-[#4F46E5] text-white font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-4 py-2.5 text-xs'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install MargPath App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border border-[#1C1917]/12 dark:border-[#F5F3EE]/15 bg-[#FAF8F4] dark:bg-[#1F2336] text-[#1C1917] dark:text-[#F5F3EE] font-semibold hover:bg-[#F3EFE8] dark:hover:bg-[#272C42] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-4 py-2.5 text-xs'
          }`}
        >
          <Smartphone className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
          <span>Install on iPhone / iPad</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] dark:bg-[#161926] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 p-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#1C1917] dark:text-[#F5F3EE]">
                  Install MargPath on iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close iOS install instructions"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2.5 text-xs text-[#57534E] dark:text-[#A1A1AA] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#3730A3] dark:text-[#818CF8]">1.</span>
                  <span>
                    Tap the <strong className="text-[#1C1917] dark:text-[#F5F3EE] inline-flex items-center gap-0.5"><Share className="w-3 h-3" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#3730A3] dark:text-[#818CF8]">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-[#1C1917] dark:text-[#F5F3EE]">Add to Home Screen</strong> for fullscreen offline navigation.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[42px] rounded-xl bg-[#3730A3] text-white text-xs font-semibold hover:bg-[#312E81] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-3 z-50 flex items-center gap-2 rounded-xl bg-[#B45309] text-white px-3.5 py-2 text-xs font-semibold shadow-lg border border-white/15"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode · Saved routes &amp; cached tiles active</span>
    </div>
  );
};
