import { useEffect, useRef } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  VolumeX,
  X,
} from "lucide-react";
import { AICore } from "./AICore";
import { isUrduText } from "../lib/audio";
import type { ArmanSettings, CameraFacing, VoiceState } from "../lib/types";

interface LiveCallModalProps {
  open: boolean;
  voiceState: VoiceState;
  callMode: "idle" | "voice" | "video";
  voiceError: string | null;
  cameraError: string | null;
  liveInputTranscript: string;
  liveOutputTranscript: string;
  isMicMuted: boolean;
  isCameraEnabled: boolean;
  cameraFacing: CameraFacing;
  videoStream: MediaStream | null;
  settings: ArmanSettings;
  getInputLevel: () => number;
  getOutputLevel: () => number;
  getFrequencyBins: () => Uint8Array | null;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onEndCall: () => void;
  onInterruptVoice: () => void;
  onDismissError: () => void;
}

const CALL_STATUS_LABEL: Record<VoiceState, string> = {
  idle: "Ready",
  connecting: "Connecting live call…",
  listening: "Listening · Speak in English or Urdu",
  speaking: "ARMAN AI is speaking",
  thinking: "Processing…",
  muted: "Microphone muted",
  error: "Call unavailable",
};

export function LiveCallModal({
  open,
  voiceState,
  callMode,
  voiceError,
  cameraError,
  liveInputTranscript,
  liveOutputTranscript,
  isMicMuted,
  isCameraEnabled,
  cameraFacing,
  videoStream,
  settings,
  getInputLevel,
  getOutputLevel,
  getFrequencyBins,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onEndCall,
  onInterruptVoice,
  onDismissError,
}: LiveCallModalProps) {
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  const isLiveActive =
    voiceState === "connecting" ||
    voiceState === "listening" ||
    voiceState === "speaking" ||
    voiceState === "muted";

  useEffect(() => {
    const el = liveVideoRef.current;
    if (!el) return;
    if (videoStream && isLiveActive) {
      el.srcObject = videoStream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [videoStream, isLiveActive, isCameraEnabled]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#050811] px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:py-6"
      role="dialog"
      aria-modal="true"
      aria-label={callMode === "video" ? "ARMAN AI Video Call" : "ARMAN AI Voice Call"}
    >
      {/* Top Call Bar */}
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-semibold text-white sm:text-lg">
            ARMAN AI · {callMode === "video" ? "Video Call" : "Voice Call"}
          </p>
          <p className="truncate text-xs text-slate-400">
            Voice: {settings.voice} · {callMode === "video" ? `${cameraFacing === "user" ? "Front" : "Back"} Camera` : "Audio Only"}
          </p>
        </div>

        <button
          type="button"
          onClick={isLiveActive ? onEndCall : onDismissError}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700/80 bg-slate-900 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
          aria-label="Close call screen"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Center 3D Futuristic Core + Small Corner PiP Camera Box */}
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 py-2 min-h-0">
        <div className="relative w-full overflow-hidden rounded-3xl border border-slate-800/80 bg-[#060913] shadow-[0_0_60px_rgba(0,240,255,0.1)]">
          <AICore
            voiceState={voiceState}
            getInputLevel={getInputLevel}
            getOutputLevel={getOutputLevel}
            getFrequencyBins={getFrequencyBins}
            size="hero"
            containerClassName="h-[240px] sm:h-[320px] lg:h-[380px]"
          />

          {isLiveActive && callMode === "video" && videoStream && isCameraEnabled && (
            <div className="absolute bottom-3 right-3 z-20 h-28 w-22 overflow-hidden rounded-2xl border-2 border-cyan-400/75 bg-black shadow-[0_0_24px_rgba(0,240,255,0.35)] sm:h-36 sm:w-28">
              <video
                ref={liveVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraFacing === "user" ? "-scale-x-100" : ""}`}
              />
              <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                {cameraFacing === "user" ? "Front" : "Back"}
              </span>
              <button
                type="button"
                onClick={onSwitchCamera}
                className="absolute bottom-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/60 bg-black/85 text-cyan-100 transition-colors hover:border-cyan-200 hover:bg-black"
                title={`Switch to ${cameraFacing === "user" ? "back" : "front"} camera`}
                aria-label="Switch front and back camera"
              >
                <SwitchCamera className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Status & Live Bilingual Transcripts */}
        <div className="w-full space-y-2.5 text-center">
          <p
            className={`text-sm font-medium ${
              voiceState === "error"
                ? "text-rose-300"
                : voiceState === "listening" || voiceState === "speaking"
                ? "text-cyan-200"
                : "text-slate-300"
            }`}
          >
            {CALL_STATUS_LABEL[voiceState]}
          </p>

          {voiceError && (
            <p className="mx-auto max-w-md rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
              {voiceError}
            </p>
          )}
          {cameraError && (
            <p className="mx-auto max-w-md text-xs text-amber-300">{cameraError}</p>
          )}

          {(liveInputTranscript || liveOutputTranscript) && (
            <div className="mx-auto max-h-28 w-full max-w-lg space-y-1.5 overflow-y-auto rounded-2xl border border-slate-800 bg-[#0b101d] px-4 py-3 text-left text-xs">
              {liveInputTranscript && (
                <p
                  dir={isUrduText(liveInputTranscript) ? "rtl" : "ltr"}
                  className={`text-slate-300 ${isUrduText(liveInputTranscript) ? "font-urdu text-sm" : ""}`}
                >
                  <span className="font-semibold text-cyan-300">You: </span>
                  {liveInputTranscript}
                </p>
              )}
              {liveOutputTranscript && (
                <p
                  dir={isUrduText(liveOutputTranscript) ? "rtl" : "ltr"}
                  className={`text-slate-100 ${isUrduText(liveOutputTranscript) ? "font-urdu text-sm" : ""}`}
                >
                  <span className="font-semibold text-purple-300">ARMAN AI: </span>
                  {liveOutputTranscript}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Thumb-Friendly Call Control Bar */}
      <div className="mx-auto flex w-full max-w-xl flex-wrap items-center justify-center gap-3 pt-2">
        {isLiveActive ? (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                isMicMuted
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/60 hover:text-white"
              }`}
              title={isMicMuted ? "Unmute microphone" : "Mute microphone"}
              aria-label={isMicMuted ? "Unmute microphone" : "Mute microphone"}
            >
              {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onToggleCamera}
              className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                callMode === "video" && videoStream && isCameraEnabled
                  ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/60 hover:text-white"
              }`}
              title={videoStream && isCameraEnabled ? "Turn camera off" : "Turn camera on"}
              aria-label={videoStream && isCameraEnabled ? "Turn camera off" : "Turn camera on"}
            >
              {videoStream && isCameraEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>

            {callMode === "video" && (
              <button
                type="button"
                onClick={onSwitchCamera}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-white"
                title={`Switch to ${cameraFacing === "user" ? "back" : "front"} camera`}
                aria-label={`Switch to ${cameraFacing === "user" ? "back" : "front"} camera`}
              >
                <SwitchCamera className="h-5 w-5" />
              </button>
            )}

            {voiceState === "speaking" && (
              <button
                type="button"
                onClick={onInterruptVoice}
                className="flex h-12 items-center gap-2 rounded-full border border-purple-400/50 bg-purple-500/20 px-4 text-xs font-semibold text-purple-100 transition-colors hover:bg-purple-500/30 whitespace-nowrap"
              >
                <VolumeX className="h-4 w-4" />
                Interrupt
              </button>
            )}

            <button
              type="button"
              onClick={onEndCall}
              className="flex h-12 items-center gap-2 rounded-full border border-rose-400/75 bg-rose-500/25 px-6 text-sm font-semibold text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.3)] transition-all hover:bg-rose-500/35 whitespace-nowrap"
            >
              <PhoneOff className="h-4 w-4" />
              End Call
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onDismissError}
            className="flex h-12 items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Back to Chat
          </button>
        )}
      </div>
    </div>
  );
}
