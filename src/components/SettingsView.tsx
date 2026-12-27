import { CheckCircle2, Cpu, Globe, Shield, Volume2 } from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";
import type {
  ArmanSettings,
  LanguageMode,
  ThinkingLevel,
  UsageMetrics,
  VoiceOption,
} from "../lib/types";

interface SettingsViewProps {
  settings: ArmanSettings;
  voices: VoiceOption[];
  usage: UsageMetrics;
  apiKeyConfigured: boolean | null;
  onUpdateSettings: (patch: Partial<ArmanSettings>) => void;
  onResetUsage: () => void;
}

export function SettingsView({
  settings,
  voices,
  usage,
  apiKeyConfigured,
  onUpdateSettings,
  onResetUsage,
}: SettingsViewProps) {
  return (
    <div className="space-y-4 pb-8 sm:space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800/70 bg-[#060913]/85 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-xs font-medium text-cyan-300/85">
            Version 6.0 · Voice Dictation · HD 3D Core · Live Video Call
          </p>
          <h1 className="font-display mt-1 text-xl font-semibold text-white sm:text-2xl">Settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Customize ARMAN AI voice, language, thinking speed, and optional web search. Minimal thinking is active by default for the fastest responses.
          </p>
        </div>
        <div className="shrink-0">
          <PWAInstallButton />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Assistant Preferences */}
        <section className="space-y-5 rounded-2xl border border-slate-800/70 bg-[#060913]/85 p-4 sm:p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-white">Voice &amp; Intelligence</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Globe className="h-3.5 w-3.5 text-cyan-300" />
                Response Language
              </label>
              <select
                value={settings.language}
                onChange={(e) => onUpdateSettings({ language: e.target.value as LanguageMode })}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-base text-white focus:border-cyan-400 focus:outline-none sm:text-sm"
              >
                <option value="auto">Auto-detect (Urdu &amp; English)</option>
                <option value="english">English</option>
                <option value="urdu">Urdu (اردو)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Volume2 className="h-3.5 w-3.5 text-purple-300" />
                AI Voice
              </label>
              <select
                value={settings.voice}
                onChange={(e) => onUpdateSettings({ voice: e.target.value })}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-base text-white focus:border-cyan-400 focus:outline-none sm:text-sm"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.display_name}{v.gender ? ` (${v.gender})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Cpu className="h-3.5 w-3.5 text-blue-300" />
                Thinking Depth
              </label>
              <select
                value={settings.thinkingLevel}
                onChange={(e) => onUpdateSettings({ thinkingLevel: e.target.value as ThinkingLevel })}
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-base text-white focus:border-cyan-400 focus:outline-none sm:text-sm"
              >
                <option value="minimal">Minimal (Fastest)</option>
                <option value="low">Low (Balanced speed)</option>
                <option value="medium">Medium (Deeper reasoning)</option>
                <option value="high">High (Complex math / coding)</option>
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-700/80 bg-slate-900/75 px-4 py-2.5 text-sm font-medium text-slate-200 sm:text-xs">
                <span>Google Search Grounding</span>
                <input
                  type="checkbox"
                  checked={settings.useSearch}
                  onChange={(e) => onUpdateSettings({ useSearch: e.target.checked })}
                  className="h-5 w-5 accent-cyan-400 sm:h-4 sm:w-4"
                />
              </label>
            </div>
          </div>
        </section>

        {/* Session Usage & Free-First Transparency */}
        <section className="space-y-5 rounded-2xl border border-slate-800/70 bg-[#060913]/85 p-4 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">Usage &amp; Limits</h2>
            <button
              type="button"
              onClick={onResetUsage}
              className="text-xs text-slate-400 hover:text-white"
            >
              Reset
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-slate-800/80 py-4 text-xs tabular-nums">
            <div>
              <dt className="text-slate-400">Chat Requests</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-white">{usage.chatRequests}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Search-Grounded</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-cyan-300">{usage.searchGroundedRequests}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Live Voice Sessions</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-purple-300">{usage.voiceSessions}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Read Aloud Audio</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-blue-300">{usage.ttsGenerations}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-400">Output Characters</dt>
              <dd className="mt-0.5 font-mono text-lg font-semibold text-slate-200">
                {usage.estimatedOutputChars.toLocaleString()}
              </dd>
            </div>
          </dl>

          <div className="space-y-2.5 text-xs leading-relaxed text-slate-300">
            <p className="flex items-center gap-2 font-medium text-white">
              <CheckCircle2 className={`h-4 w-4 ${apiKeyConfigured ? "text-emerald-400" : "text-amber-400"}`} />
              Server Gemini Connection: {apiKeyConfigured ? "Configured" : "Not configured"}
            </p>
            <p>
              <strong>Fast Smart-Failover Architecture:</strong> ARMAN AI automatically routes requests across <span className="font-mono text-cyan-200">gemini-helium</span>, <span className="font-mono text-cyan-200">gemini-3.5-flash-lite</span>, and <span className="font-mono text-cyan-200">gemini-4-hydrogen</span> with lean history trimming and response caching so shared users keep getting fast answers even during busy bursts.
            </p>
            <p className="text-slate-400">
              Free-tier usage shares daily and per-minute quotas across all users. If many people use the app heavily at the same time, upgrading to a billing-enabled API key in <strong>Settings &gt; Secrets</strong> significantly increases quota.
            </p>
            <p className="flex items-start gap-2 pt-1 text-slate-400">
              <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
              Identity: ARMAN AI was created and configured by <strong className="text-slate-200">Arman Shah</strong>.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
