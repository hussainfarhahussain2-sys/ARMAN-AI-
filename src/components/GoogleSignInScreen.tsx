import { Loader2, ShieldCheck } from "lucide-react";
import { ArmanEmblem } from "./ArmanEmblem";

interface GoogleSignInScreenProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function GoogleSignInScreen({
  loading,
  error,
  onSignIn,
}: GoogleSignInScreenProps) {
  return (
    <div className="arman-grid-bg relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#05070e] px-4 py-8 text-[#E6F1FF]">
      {/* Subtle architectural ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/3 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-500/[0.08] blur-[110px]"
      />

      <div className="arman-glass relative w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0b101c]/90 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-9">
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border border-white/[0.1] bg-[#101728] shadow-[0_0_48px_rgba(34,211,238,0.16),inset_0_1px_0_rgba(255,255,255,0.08)]">
            <ArmanEmblem className="h-12 w-12" animated />
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
            Welcome to ARMAN AI
          </h1>
          <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-slate-300">
            Sign in with your Google account to unlock your personal chat history, voice &amp; video calls, and instant photo analysis.
          </p>
          <p dir="rtl" className="font-urdu mt-1.5 text-sm text-slate-400">
            اپنے جی میل اکاؤنٹ سے لاگ ان کریں تاکہ آپ کی چیٹ ہسٹری اور پرسنل ویلکم اسکرین محفوظ رہے۔
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 w-full rounded-2xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-left text-xs leading-relaxed text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Official Google Sign-In Button */}
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="mt-7 flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#1F1F1F] shadow-[0_6px_24px_rgba(255,255,255,0.12)] transition-all hover:bg-slate-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                <span>Connecting Google Account…</span>
              </>
            ) : (
              <>
                <svg
                  className="h-5 w-5 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          <div className="mt-6 flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-300" />
            <span>Only your Google name, Gmail, and profile photo are used</span>
          </div>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-500">
        ARMAN AI · Created by Arman Shah
      </p>
    </div>
  );
}
