import { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function InstallAppButton() {
  const { canPromptNative, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide automatically once running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptNative) {
      const outcome = await install();
      if (outcome === 'unavailable') setShowGuide(true);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-[#facc15] text-[#0a0a0a] text-xs sm:text-sm font-semibold hover:bg-[#fde047] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#facc15]"
      >
        <Download className="w-4 h-4 shrink-0" strokeWidth={2.25} />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#141416] border border-zinc-800 p-6 shadow-2xl">
            <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#facc15]/15 text-[#facc15] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 id="install-guide-title" className="text-lg font-semibold text-zinc-100">
                  Install RouteLedger
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] -mt-1 -mr-2 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400">Add RouteLedger to your iPhone or iPad home screen for full offline access:</p>
                <ol className="space-y-2.5 pt-1">
                  <li className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#facc15] w-5 shrink-0">01</span>
                    <Share className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>Tap the <strong className="text-zinc-100">Share</strong> button in Safari.</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#facc15] w-5 shrink-0">02</span>
                    <PlusSquare className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>Choose <strong className="text-zinc-100">Add to Home Screen</strong>.</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#facc15] w-5 shrink-0">03</span>
                    <span>Tap <strong className="text-zinc-100">Add</strong> to launch standalone.</span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400">
                  RouteLedger is configured as a standalone offline app. If your browser has not shown the install prompt yet:
                </p>
                <ol className="space-y-2.5 pt-1">
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-xs text-[#facc15] w-5 pt-0.5 shrink-0">01</span>
                    <span>Open RouteLedger directly in its own Chrome or Edge tab (outside an embedded preview frame).</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-xs text-[#facc15] w-5 pt-0.5 shrink-0">02</span>
                    <span>Tap the <strong className="text-zinc-100">Install App</strong> button here or choose <strong className="text-zinc-100">Install app / Add to Home screen</strong> from the browser menu.</span>
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
