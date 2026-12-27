import { useState } from "react";
import { CheckCircle2, Download, Monitor, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        App Installed
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        className="flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/55 bg-gradient-to-r from-cyan-500/20 via-blue-600/20 to-purple-600/20 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:border-cyan-300 hover:from-cyan-500/30 hover:to-purple-600/30 whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" />
        Install ARMAN AI App
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#080d1a] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Install ARMAN AI on Your Device
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Add ARMAN AI to your mobile Home Screen or Desktop as a fast standalone app.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-200">
                <p className="flex items-center gap-2 font-semibold text-cyan-300">
                  <Smartphone className="h-4 w-4" />
                  iPhone / iPad (Safari)
                </p>
                <p>1. Open the published <strong>ARMAN AI</strong> link directly in Safari (outside the preview frame).</p>
                <p>2. Tap the <strong>Share</strong> button at the bottom of Safari.</p>
                <p>3. Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.</p>
              </div>
            ) : isAndroid ? (
              <div className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-200">
                <p className="flex items-center gap-2 font-semibold text-cyan-300">
                  <Smartphone className="h-4 w-4" />
                  Android Phone (Google Chrome)
                </p>
                <p>1. Open the published <strong>ARMAN AI</strong> link directly in Chrome on your phone (outside the preview frame).</p>
                <p>2. Tap the top-right menu <strong>⋮</strong> → <strong>Add to Home screen</strong> (or <strong>Install app</strong>).</p>
                <p>3. Tap <strong>Install</strong> to launch ARMAN AI full-screen from your home screen.</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-200">
                <p className="flex items-center gap-2 font-semibold text-cyan-300">
                  <Monitor className="h-4 w-4" />
                  Windows PC (Chrome or Microsoft Edge)
                </p>
                <p>1. Open the published <strong>ARMAN AI</strong> link directly in Google Chrome or Edge (outside the preview frame).</p>
                <p>2. Click the <strong>Install ARMAN AI</strong> icon in the address bar — or open browser menu <strong>⋮ → Cast, save, and share → Install ARMAN AI</strong> (Edge: <strong>⋯ → Apps → Install ARMAN AI</strong>).</p>
                <p>3. Confirm <strong>Install</strong> to add ARMAN AI to your Desktop, Taskbar, and Start Menu.</p>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
