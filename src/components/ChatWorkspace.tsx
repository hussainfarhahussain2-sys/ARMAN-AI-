import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  Phone,
  Plus,
  RotateCcw,
  Square,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { ArmanEmblem } from "./ArmanEmblem";
import { LakeSpriteStrip } from "./LakeSpriteStrip";
import { formatTime, isUrduText } from "../lib/audio";
import type {
  ArmanSettings,
  ChatAttachment,
  ChatMessage,
  UserProfile,
} from "../lib/types";

interface ChatWorkspaceProps {
  user: UserProfile;
  messages: ChatMessage[];
  settings: ArmanSettings;
  ttsError: string | null;
  isStreaming: boolean;
  speakingMessageId: string | null;
  apiKeyConfigured: boolean | null;
  onSendMessage: (
    text: string,
    attachments?: ChatAttachment[],
    overrideUseSearch?: boolean
  ) => void;
  onStopStreaming: () => void;
  onToggleSearch: () => void;
  onSpeakMessage: (msg: ChatMessage) => void;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
}

const STARTER_PROMPTS = [
  { label: "Who created you?", text: "Who created you?", urdu: false },
  { label: "آپ کو کس نے بنایا؟", text: "آپ کو کس نے بنایا؟", urdu: true },
  {
    label: "Explain quantum computing",
    text: "Explain quantum computing in simple words with an example.",
    urdu: false,
  },
  {
    label: "فزکس کا اصول سمجھائیں",
    text: "نیوٹن کے حرکت کے تینوں قوانین آسان اردو میں سمجھائیں۔",
    urdu: true,
  },
];

const TEXT_EXTENSIONS = /\.(txt|md|csv|tsv|json|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|php|rb|html|css|scss|xml|yaml|yml|toml|ini|log|sql|sh|bat)$/i;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : "");
    };
    reader.onerror = () => reject(new Error("Could not process audio clip."));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "audio/webm";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function compressImageDataUrl(
  dataUrl: string,
  mimeType: string
): Promise<{ previewUrl: string; dataBase64: string; mimeType: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale === 1 && dataUrl.length < 1_800_000) {
        resolve({
          previewUrl: dataUrl,
          dataBase64: dataUrl.split(",")[1] || "",
          mimeType,
        });
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({
          previewUrl: dataUrl,
          dataBase64: dataUrl.split(",")[1] || "",
          mimeType,
        });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outMime =
        mimeType === "image/png" && dataUrl.length < 2_500_000
          ? "image/png"
          : "image/jpeg";
      const outUrl = canvas.toDataURL(outMime, 0.82);
      resolve({
        previewUrl: outUrl,
        dataBase64: outUrl.split(",")[1] || "",
        mimeType: outMime,
      });
    };
    img.onerror = () =>
      resolve({
        previewUrl: dataUrl,
        dataBase64: dataUrl.split(",")[1] || "",
        mimeType,
      });
    img.src = dataUrl;
  });
}

async function processSelectedFile(file: File): Promise<ChatAttachment> {
  const id = crypto.randomUUID();
  const mimeType = file.type || "application/octet-stream";

  if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)) {
    const rawUrl = await readFileAsDataUrl(file);
    const compressed = await compressImageDataUrl(rawUrl, mimeType);
    return {
      id,
      name: file.name,
      mimeType: compressed.mimeType,
      size: file.size,
      kind: "image",
      previewUrl: compressed.previewUrl,
      dataBase64: compressed.dataBase64,
    };
  }

  if (mimeType === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size <= 7 * 1024 * 1024) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        id,
        name: file.name,
        mimeType: "application/pdf",
        size: file.size,
        kind: "pdf",
        dataBase64: dataUrl.split(",")[1] || "",
      };
    }
  }

  if (mimeType.startsWith("text/") || TEXT_EXTENSIONS.test(file.name)) {
    if (file.size <= 1024 * 1024) {
      const textContent = await file.text();
      return {
        id,
        name: file.name,
        mimeType,
        size: file.size,
        kind: "text",
        textContent: textContent.slice(0, 24000),
      };
    }
  }

  return {
    id,
    name: file.name,
    mimeType,
    size: file.size,
    kind: "binary",
  };
}

function CodeBlock({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const text = String(children ?? "").replace(/\n$/, "");
  const isBlock = Boolean(className) || text.includes("\n");

  if (!isBlock) {
    return <code>{children}</code>;
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative my-3 overflow-hidden rounded-xl border border-white/[0.09] bg-[#060911] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#0c1324] px-3.5 py-2 text-[11px] text-slate-400">
        <span className="font-mono">
          {className?.replace("language-", "") || "code"}
        </span>
        <button
          type="button"
          onClick={copyCode}
          className="inline-flex items-center gap-1 text-slate-300 transition-colors hover:text-white"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-300" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
      <pre className="!my-0 !rounded-none !border-0 !bg-transparent">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div className="inline-flex items-center gap-3 rounded-2xl border border-cyan-400/20 bg-[#0b1325]/85 px-3.5 py-2 shadow-[0_0_24px_rgba(34,211,238,0.1)]">
      <div className="relative flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true">
        <svg viewBox="0 0 40 40" className="h-6 w-6" fill="none">
          <defs>
            <linearGradient id="armanThinkGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="55%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#C084FC" />
            </linearGradient>
          </defs>
          {/* Outer fast spinning orbital arc */}
          <circle
            cx="20"
            cy="20"
            r="17"
            stroke="url(#armanThinkGrad)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="24 18 8 18"
            className="arman-orbit-fast"
          />
          {/* Inner counter-rotating dashed gyro ring */}
          <circle
            cx="20"
            cy="20"
            r="11.5"
            stroke="#67E8F9"
            strokeOpacity="0.8"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="10 8"
            className="arman-orbit-reverse"
          />
          {/* Pulsing futuristic diamond core */}
          <path
            d="M20 12L23.2 16.8L28 20L23.2 23.2L20 28L16.8 23.2L12 20L16.8 16.8L20 12Z"
            fill="url(#armanThinkGrad)"
            className="arman-core-pulse"
          />
          <circle cx="20" cy="20" r="2.1" fill="#FFFFFF" />
        </svg>
      </div>

      <div className="flex items-center gap-1 text-xs font-semibold tracking-wide sm:text-[13px]">
        <span className="arman-thinking-text">Thinking</span>
        <span className="flex items-center gap-0.5 pl-0.5" aria-hidden="true">
          <span className="arman-thinking-dot h-1 w-1 rounded-full bg-cyan-300" style={{ animationDelay: "0ms" }} />
          <span className="arman-thinking-dot h-1 w-1 rounded-full bg-blue-300" style={{ animationDelay: "160ms" }} />
          <span className="arman-thinking-dot h-1 w-1 rounded-full bg-purple-300" style={{ animationDelay: "320ms" }} />
        </span>
      </div>
    </div>
  );
}

export function ChatWorkspace({
  user,
  messages,
  settings,
  ttsError,
  isStreaming,
  speakingMessageId,
  apiKeyConfigured,
  onSendMessage,
  onStopStreaming,
  onToggleSearch,
  onSpeakMessage,
  onStartVoiceCall,
  onStartVideoCall,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  // In-composer ChatGPT-style voice dictation state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: isStreaming ? "auto" : "smooth",
    });
  }, [messages, isStreaming]);

  // Close Gemini-style + menu on outside click / Escape
  useEffect(() => {
    if (!plusMenuOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlusMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [plusMenuOpen]);

  const stopMicHardware = useCallback(() => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      stopMicHardware();
    };
  }, [stopMicHardware]);

  const resizeTextarea = useCallback(() => {
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(150, el.scrollHeight)}px`;
    });
  }, []);

  const handleStartDictation = async () => {
    if (isStreaming || isTranscribing || isRecording) return;
    setPlusMenuOpen(false);
    setMicError(null);
    setUploadError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicError("Voice dictation is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];
      cancelRecordingRef.current = false;

      const preferredMime = pickSupportedAudioMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        stopMicHardware();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (wasCancelled || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 800) {
          setMicError("Recording was too short. Tap the mic and speak clearly.");
          return;
        }

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64,
              mimeType,
              language: settings.language,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Could not transcribe voice note.");
          }
          const transcript = String(data.transcript || "").trim();
          if (!transcript) {
            setMicError("Could not hear speech clearly. Please try again.");
            return;
          }
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          resizeTextarea();
          inputRef.current?.focus();
        } catch (err) {
          setMicError(
            err instanceof Error ? err.message : "Voice transcription failed."
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((sec) => sec + 1);
      }, 1000);
    } catch {
      stopMicHardware();
      setMicError("Microphone permission was denied or unavailable.");
    }
  };

  const handleCancelDictation = () => {
    cancelRecordingRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      stopMicHardware();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleConfirmDictation = () => {
    cancelRecordingRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setUploadError(null);
    const remaining = Math.max(0, 6 - attachments.length);
    if (remaining === 0) {
      setUploadError("You can attach up to 6 images or files per message.");
      return;
    }
    try {
      const processed = await Promise.all(
        files.slice(0, remaining).map(processSelectedFile)
      );
      setAttachments((prev) => [...prev, ...processed]);
    } catch {
      setUploadError("Could not read one of the selected files.");
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming || isRecording || isTranscribing) return;
    setPlusMenuOpen(false);
    setMicError(null);
    onSendMessage(trimmed, attachments);
    setInput("");
    setAttachments([]);
    setUploadError(null);
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const canSend = Boolean(input.trim() || attachments.length > 0);
  // Show the animated bioluminescent lake strip whenever the composer is empty/idle;
  // collapses seamlessly the instant the user starts typing or recording.
  const showLakeAnimation =
    input.length === 0 &&
    attachments.length === 0 &&
    !isRecording &&
    !isTranscribing &&
    !isStreaming;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Scrollable ChatGPT-Style Conversation Stream */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
      >
        <div className="mx-auto w-full max-w-3xl">
          {apiKeyConfigured === false && (
            <div className="mb-4 rounded-2xl border border-amber-400/35 bg-amber-950/30 px-4 py-3 text-center text-xs text-amber-200">
              Server API key is missing. Add GEMINI_API_KEY in Settings &gt; Secrets to enable chat and live calls.
            </div>
          )}

          {ttsError && (
            <div className="mb-4 rounded-2xl border border-amber-400/35 bg-amber-950/30 px-4 py-2.5 text-center text-xs text-amber-200">
              {ttsError}
            </div>
          )}

          {messages.length === 0 ? (
            <div className="relative flex min-h-[52vh] flex-col items-center justify-center py-6 text-center sm:min-h-[58vh]">
              {/* Futuristic ambient crown halo behind hero emblem */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/4 h-64 w-64 rounded-full bg-gradient-to-tr from-cyan-500/[0.11] via-blue-500/[0.08] to-purple-500/[0.1] blur-[80px]"
              />

              <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-3xl border border-cyan-300/20 bg-[#0d1426] shadow-[0_0_52px_rgba(34,211,238,0.22),inset_0_1px_0_rgba(255,255,255,0.12)] sm:h-20 sm:w-20">
                <ArmanEmblem className="h-10 w-10 sm:h-12 sm:w-12" animated />
              </div>

              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
                Welcome 🤗{" "}
                <span className="bg-gradient-to-r from-cyan-200 via-white to-purple-200 bg-clip-text text-transparent">
                  {user.displayName}
                </span>
              </h1>
              <p className="font-display mt-2 text-base font-medium text-slate-200 sm:text-lg">
                What can I help with?
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400 sm:text-sm">
                Type, tap the <strong className="text-slate-200">Mic</strong> to speak in Urdu or English, tap <strong className="text-slate-200">+</strong> for photos &amp; tools, or start a live call in the top corner.
              </p>

              <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onSendMessage(item.text)}
                    dir={item.urdu ? "rtl" : "ltr"}
                    className={`min-h-[52px] rounded-2xl border border-white/[0.08] bg-[#0c1222]/85 px-4 py-3.5 text-left text-xs font-medium text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-150 hover:-translate-y-0.5 hover:border-cyan-400/45 hover:bg-[#131d35] hover:text-white hover:shadow-[0_10px_28px_rgba(0,0,0,0.35),0_0_24px_rgba(34,211,238,0.1)] ${
                      item.urdu ? "font-urdu text-right text-sm" : ""
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {messages.map((msg) => {
                const rtl = isUrduText(msg.text);
                const isUser = msg.role === "user";

                if (isUser) {
                  return (
                    <div key={msg.id} className="arman-message-in flex flex-col items-end">
                      <div
                        dir={rtl ? "rtl" : "ltr"}
                        className={`max-w-[88%] rounded-3xl border border-white/[0.09] bg-[#141d33] px-4 py-3 text-sm text-slate-50 shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.06)] sm:max-w-[76%] sm:px-5 sm:py-3.5 ${
                          rtl ? "font-urdu text-[15px]" : ""
                        }`}
                      >
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-2.5 flex flex-wrap gap-2">
                            {msg.attachments.map((att) =>
                              att.kind === "image" && att.previewUrl ? (
                                <img
                                  key={att.id}
                                  src={att.previewUrl}
                                  alt={att.name}
                                  className="h-28 w-28 rounded-2xl border border-white/10 object-cover sm:h-32 sm:w-32"
                                />
                              ) : (
                                <span
                                  key={att.id}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d1322] px-3 py-1.5 text-xs text-cyan-100"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                                  <span className="max-w-[160px] truncate">{att.name}</span>
                                  <span className="text-slate-400">
                                    ({formatBytes(att.size)})
                                  </span>
                                </span>
                              )
                            )}
                          </div>
                        )}
                        {msg.text ? (
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {msg.text}
                          </p>
                        ) : null}
                      </div>
                      <span className="mt-1 px-2 text-[11px] text-slate-500 tabular-nums">
                        {msg.mode === "voice" ? "Call · " : ""}
                        {formatTime(msg.timestamp)}
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="arman-message-in flex items-start gap-3 sm:gap-4">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-[#0f1628] transition-shadow ${
                        !msg.text && !msg.error
                          ? "border-cyan-400/50 shadow-[0_0_22px_rgba(34,211,238,0.3)]"
                          : "border-white/[0.1] shadow-[0_0_16px_rgba(34,211,238,0.12)]"
                      }`}
                    >
                      <ArmanEmblem className="h-5 w-5" animated={!msg.text && !msg.error} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                        <span className="font-semibold text-slate-200">ARMAN AI</span>
                        {msg.mode === "voice" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Call</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">{formatTime(msg.timestamp)}</span>
                      </div>

                      <div
                        dir={rtl ? "rtl" : "ltr"}
                        className={`text-sm text-slate-100 ${
                          msg.error
                            ? "rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-rose-100"
                            : ""
                        } ${rtl ? "font-urdu text-[15px]" : ""}`}
                      >
                        {msg.text ? (
                          <div className="arman-markdown">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                a: ({ href, children }) => {
                                  const safeHref =
                                    href && /^https?:\/\//i.test(href)
                                      ? href
                                      : undefined;
                                  return (
                                    <a
                                      href={safeHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      {children}
                                    </a>
                                  );
                                },
                                code: ({ className, children }) => (
                                  <CodeBlock className={className}>
                                    {children}
                                  </CodeBlock>
                                ),
                              }}
                            >
                              {msg.text}
                            </ReactMarkdown>
                          </div>
                        ) : (
                          <ThinkingIndicator />
                        )}

                        {msg.error &&
                          msg.retryPrompt &&
                          (msg.errorCode === "SEARCH_QUOTA_EXCEEDED" ||
                            msg.errorCode === "QUOTA_EXCEEDED") && (
                            <button
                              type="button"
                              onClick={() => {
                                if (msg.errorCode === "SEARCH_QUOTA_EXCEEDED") {
                                  if (settings.useSearch) onToggleSearch();
                                  onSendMessage(msg.retryPrompt!, undefined, false);
                                } else {
                                  onSendMessage(msg.retryPrompt!);
                                }
                              }}
                              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {msg.errorCode === "SEARCH_QUOTA_EXCEEDED"
                                ? "Retry without Web Search"
                                : "Retry"}
                            </button>
                          )}
                      </div>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                          <span className="text-slate-500">Sources:</span>
                          {msg.sources.slice(0, 5).map((source) => (
                            <a
                              key={source.url}
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-cyan-300/90 underline-offset-2 hover:text-cyan-200 hover:underline"
                            >
                              <span className="max-w-[200px] truncate">
                                {source.title || source.url}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}

                      {msg.text && !msg.error && (
                        <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-400">
                          <button
                            type="button"
                            onClick={() => onSpeakMessage(msg)}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-white/[0.06] hover:text-slate-100 ${
                              speakingMessageId === msg.id ? "text-cyan-300" : ""
                            }`}
                          >
                            {speakingMessageId === msg.id ? (
                              <Square className="h-3 w-3 fill-current" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                            {speakingMessageId === msg.id ? "Stop" : "Read Aloud"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.text)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-white/[0.06] hover:text-slate-100"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-300" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Futuristic v6.0 Composer with Lake Sprite Idle Animation, + Menu, & ChatGPT Dictation Mic */}
      <div className="shrink-0 px-2.5 pb-2.5 pt-1 sm:px-6 sm:pb-4">
        <form
          onSubmit={handleSubmit}
          className="arman-composer-shell mx-auto w-full max-w-3xl rounded-[28px] px-3 pb-2.5 pt-2.5 backdrop-blur-xl transition-all sm:px-3.5 sm:pt-3"
        >
          {/* Playful miniature bioluminescent lake strip (collapses smoothly as soon as user starts typing) */}
          <LakeSpriteStrip
            visible={showLakeAnimation}
            onActivate={() => inputRef.current?.focus()}
          />

          {(uploadError || micError) && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-950/35 px-3 py-1.5 text-xs text-amber-200">
              <span>{micError || uploadError}</span>
              <button
                type="button"
                onClick={() => {
                  setMicError(null);
                  setUploadError(null);
                }}
                className="text-amber-300 hover:text-white"
                aria-label="Dismiss alert"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2 px-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="relative flex items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0b101d] p-1.5 pr-8 text-xs text-slate-100"
                >
                  {att.kind === "image" && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-11 w-11 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <div className="max-w-[140px]">
                    <p className="truncate font-medium">{att.name}</p>
                    <p className="text-[10px] text-slate-400">
                      {formatBytes(att.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-slate-300 hover:bg-rose-500/35 hover:text-white"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,application/pdf,text/*,.csv,.json,.md,.py,.js,.ts,.tsx,.jsx,.html,.css,.xml,.yaml,.yml,.log,.txt,*/*"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          {/* Main Input Area — morphs into live equalizer strip during voice dictation */}
          {isRecording ? (
            <div className="flex min-h-[46px] items-center justify-between gap-3 rounded-2xl border border-cyan-400/35 bg-[#0a1326] px-3.5 py-2">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-6 items-center gap-1" aria-hidden="true">
                  {[0, 0.14, 0.28, 0.1, 0.22, 0.34, 0.18].map((delay, i) => (
                    <span
                      key={i}
                      className="arman-eq-bar"
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
                <span className="text-xs font-medium text-cyan-100 whitespace-nowrap">
                  Listening…
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {formatDuration(recordingSeconds)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCancelDictation}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.1] bg-slate-900 text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200"
                  title="Cancel voice note"
                  aria-label="Cancel voice note"
                >
                  <X className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDictation}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-cyan-400 px-3.5 text-xs font-semibold text-slate-950 transition-transform hover:bg-cyan-300 active:scale-95"
                  title="Stop and convert speech to text"
                  aria-label="Stop and transcribe"
                >
                  <Check className="h-4 w-4" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          ) : isTranscribing ? (
            <div className="flex min-h-[46px] items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0b1324] px-3.5 py-2 text-xs text-cyan-200">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
              <span>Converting your voice to text…</span>
            </div>
          ) : (
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              dir={isUrduText(input) ? "rtl" : "ltr"}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(150, e.target.scrollHeight)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Message ARMAN AI…"
              className={`max-h-[150px] min-h-[38px] w-full resize-none bg-transparent px-2 py-1 text-base text-white placeholder-slate-400 focus:outline-none sm:text-[15px] ${
                isUrduText(input) ? "font-urdu" : ""
              }`}
            />
          )}

          {/* Bottom Toolbar Inside Composer */}
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {/* Gemini-Style + Menu Popover */}
              <div ref={plusMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setPlusMenuOpen((open) => !open)}
                  disabled={isStreaming || isRecording || isTranscribing}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all duration-150 disabled:opacity-40 ${
                    plusMenuOpen
                      ? "rotate-45 border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                      : "border-white/[0.11] bg-[#162036] text-slate-200 hover:border-cyan-400/50 hover:bg-[#1d2a46] hover:text-white"
                  }`}
                  title="Upload photos, files & tools"
                  aria-label="Open attachments and tools menu"
                  aria-expanded={plusMenuOpen}
                >
                  <Plus className="h-5 w-5" />
                </button>

                {plusMenuOpen && (
                  <div
                    role="menu"
                    className="arman-menu-in absolute bottom-12 left-0 z-40 w-64 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1120]/96 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08]"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300">
                        <ImagePlus className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block">Add photos &amp; files</span>
                        <span className="block text-[11px] font-normal text-slate-400">
                          Gallery, PDFs, code &amp; documents
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleStartDictation()}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08]"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-300">
                        <Mic className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block">Voice dictation</span>
                        <span className="block text-[11px] font-normal text-slate-400">
                          Speak Urdu, Punjabi or English
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        onToggleSearch();
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08]"
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                          settings.useSearch
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-purple-500/15 text-purple-300"
                        }`}
                      >
                        <Globe className="h-4 w-4" />
                      </span>
                      <span className="flex-1">
                        <span className="block">Web Search</span>
                        <span className="block text-[11px] font-normal text-slate-400">
                          {settings.useSearch ? "Active for live results" : "Turn on Google Search"}
                        </span>
                      </span>
                    </button>

                    {(onStartVoiceCall || onStartVideoCall) && (
                      <div className="my-1 border-t border-white/[0.07]" />
                    )}

                    {onStartVoiceCall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onStartVoiceCall();
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08]"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-cyan-200">
                          <Phone className="h-4 w-4" />
                        </span>
                        <span>Start Voice Call</span>
                      </button>
                    )}

                    {onStartVideoCall && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onStartVideoCall();
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.08]"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-purple-200">
                          <Video className="h-4 w-4" />
                        </span>
                        <span>Start Video Call</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onToggleSearch}
                className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  settings.useSearch
                    ? "border-cyan-400/55 bg-cyan-500/18 text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.18)]"
                    : "border-white/[0.09] bg-[#162036] text-slate-300 hover:border-white/[0.2] hover:text-white"
                }`}
                title="Toggle optional Google Search grounding"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Search</span>
              </button>
            </div>

            {/* Right controls inside composer: ChatGPT-style Dictation Mic + Send/Stop */}
            <div className="flex items-center gap-1.5">
              {!isRecording && !isTranscribing && !isStreaming && (
                <button
                  type="button"
                  onClick={() => void handleStartDictation()}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.11] bg-[#162036] text-slate-200 transition-all hover:border-cyan-400/55 hover:bg-[#1e2c4a] hover:text-cyan-200 active:scale-95"
                  title="Dictate message with microphone (Urdu, Punjabi & English)"
                  aria-label="Start voice dictation"
                >
                  <Mic className="h-4.5 w-4.5" />
                </button>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-950 transition-transform hover:scale-105"
                  title="Stop generating"
                  aria-label="Stop generating"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend || isRecording || isTranscribing}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                    canSend && !isRecording && !isTranscribing
                      ? "bg-gradient-to-tr from-cyan-300 via-white to-purple-200 text-slate-950 shadow-[0_0_22px_rgba(34,211,238,0.3)] hover:scale-105"
                      : "cursor-not-allowed bg-white/[0.12] text-slate-500"
                  }`}
                  title="Send message"
                  aria-label="Send message"
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </form>

        <p className="mt-2 hidden text-center text-[11px] text-slate-500 sm:block">
          Tap + for gallery &amp; tools · Tap Mic to dictate · Voice &amp; Video Call in top-right corner · Created by Arman Shah
        </p>
      </div>
    </div>
  );
}
