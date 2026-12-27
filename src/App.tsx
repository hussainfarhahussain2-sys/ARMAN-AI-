import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Loader2,
  MessageSquare,
  Mic,
  PanelLeft,
  PhoneOff,
  Settings,
  SquarePen,
  Video,
} from "lucide-react";
import { ArmanEmblem } from "./components/ArmanEmblem";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { GoogleSignInScreen } from "./components/GoogleSignInScreen";
import { LiveCallModal } from "./components/LiveCallModal";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { SettingsView } from "./components/SettingsView";
import {
  LiveAudioPlayer,
  computeRmsLevel,
  float32ToPcm16Base64,
  resampleFloat32,
} from "./lib/audio";
import { signInWithGoogle, signOutUser, subscribeToAuth } from "./lib/auth";
import type {
  ArmanSettings,
  CameraFacing,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  SourceCitation,
  UsageMetrics,
  UserProfile,
  ViewId,
  VoiceOption,
  VoiceState,
} from "./lib/types";

const STORAGE_KEYS = {
  legacyMessages: "arman_ai_messages_v4",
  threadsPrefix: "arman_ai_threads_v5_",
  activeThreadPrefix: "arman_ai_active_thread_v5_",
  settings: "arman_ai_settings_v4",
  usage: "arman_ai_usage_v4",
};

// Default to minimal thinking + useSearch=false for ultra-fast free-tier responses.
const DEFAULT_SETTINGS: ArmanSettings = {
  language: "auto",
  voice: "Zephyr",
  useSearch: false,
  thinkingLevel: "minimal",
  autoSpeakChat: false,
};

const DEFAULT_USAGE: UsageMetrics = {
  chatRequests: 0,
  searchGroundedRequests: 0,
  voiceSessions: 0,
  ttsGenerations: 0,
  estimatedOutputChars: 0,
};

const DEFAULT_VOICES: VoiceOption[] = [
  { id: "Zephyr", display_name: "Zephyr", gender: "neutral", description: "Bright, clear, modern voice" },
  { id: "Charon", display_name: "Charon", gender: "male", description: "Deep, calm, authoritative voice" },
  { id: "Puck", display_name: "Puck", gender: "male", description: "Friendly conversational voice" },
  { id: "Kore", display_name: "Kore", gender: "female", description: "Warm, balanced voice" },
  { id: "Fenrir", display_name: "Fenrir", gender: "male", description: "Crisp technical voice" },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function loadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildThreadTitle(text: string, attachments?: ChatAttachment[], fallback = "New conversation"): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean) {
    return clean.length > 46 ? `${clean.slice(0, 45).trimEnd()}…` : clean;
  }
  if (attachments && attachments.length > 0) {
    const first = attachments[0].name;
    return first.length > 42 ? `${first.slice(0, 41)}…` : first;
  }
  return fallback;
}

function sanitizeThreadsForStorage(threads: ChatThread[]): ChatThread[] {
  return threads.slice(0, 60).map((thread) => ({
    ...thread,
    messages: thread.messages.slice(-80).map((m) =>
      m.attachments
        ? {
            ...m,
            attachments: m.attachments.map(({ previewUrl: _p, ...rest }) => rest),
          }
        : m
    ),
  }));
}

export default function App() {
  // Google Authentication state
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation & sidebar state
  const [view, setView] = useState<ViewId>("assistant");
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Multi-thread ChatGPT-style history scoped per signed-in user
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);

  const [settings, setSettings] = useState<ArmanSettings>(() =>
    loadJson<ArmanSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [usage, setUsage] = useState<UsageMetrics>(() =>
    loadJson<UsageMetrics>(STORAGE_KEYS.usage, DEFAULT_USAGE)
  );
  const [voices, setVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  // Live voice & video call state
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [callMode, setCallMode] = useState<"idle" | "voice" | "video">("idle");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>("user");
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [liveInputTranscript, setLiveInputTranscript] = useState("");
  const [liveOutputTranscript, setLiveOutputTranscript] = useState("");

  // Read aloud TTS state
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const readAloudAudioRef = useRef<HTMLAudioElement | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  // Refs for real-time audio & video callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const captureVideoRef = useRef<HTMLVideoElement | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const cameraEnabledRef = useRef(true);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const inputLevelRef = useRef(0);
  const mutedRef = useRef(false);
  const livePlayerRef = useRef<LiveAudioPlayer | null>(null);
  const inputTranscriptRef = useRef("");
  const outputTranscriptRef = useRef("");

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  // Subscribe to Firebase Google Auth session
  useEffect(() => {
    const unsubscribe = subscribeToAuth((profile) => {
      setUser(profile);
      setAuthReady(true);
      setAuthError(null);
    });
    return unsubscribe;
  }, []);

  // Load user's saved chat threads from localStorage when user changes
  useEffect(() => {
    if (!user) {
      setThreads([]);
      setActiveThreadId(null);
      activeThreadIdRef.current = null;
      return;
    }

    const threadsKey = `${STORAGE_KEYS.threadsPrefix}${user.uid}`;
    const activeKey = `${STORAGE_KEYS.activeThreadPrefix}${user.uid}`;
    let savedThreads = loadArray<ChatThread>(threadsKey);

    // One-time migration from legacy v4 flat message history if user has no v5 threads yet
    if (savedThreads.length === 0) {
      const legacy = loadArray<ChatMessage>(STORAGE_KEYS.legacyMessages);
      if (legacy.length > 0) {
        const firstUserMsg = legacy.find((m) => m.role === "user");
        const migratedThread: ChatThread = {
          id: crypto.randomUUID(),
          title: buildThreadTitle(firstUserMsg?.text || "", undefined, "Previous chat"),
          createdAt: legacy[0]?.timestamp || Date.now(),
          updatedAt: legacy[legacy.length - 1]?.timestamp || Date.now(),
          messages: legacy,
        };
        savedThreads = [migratedThread];
        try {
          localStorage.setItem(threadsKey, JSON.stringify(sanitizeThreadsForStorage(savedThreads)));
          localStorage.removeItem(STORAGE_KEYS.legacyMessages);
        } catch {
          // ignore
        }
      }
    }

    setThreads(savedThreads);
    try {
      const savedActiveId = localStorage.getItem(activeKey);
      const validActive =
        savedActiveId && savedThreads.some((t) => t.id === savedActiveId)
          ? savedActiveId
          : null;
      setActiveThreadId(validActive);
      activeThreadIdRef.current = validActive;
    } catch {
      setActiveThreadId(null);
      activeThreadIdRef.current = null;
    }
  }, [user]);

  // Persist user's threads & active thread selection
  useEffect(() => {
    if (!user) return;
    try {
      const threadsKey = `${STORAGE_KEYS.threadsPrefix}${user.uid}`;
      localStorage.setItem(threadsKey, JSON.stringify(sanitizeThreadsForStorage(threads)));
    } catch {
      // storage quota full
    }
  }, [threads, user]);

  useEffect(() => {
    if (!user) return;
    try {
      const activeKey = `${STORAGE_KEYS.activeThreadPrefix}${user.uid}`;
      if (activeThreadId) {
        localStorage.setItem(activeKey, activeThreadId);
      } else {
        localStorage.removeItem(activeKey);
      }
    } catch {
      // ignore
    }
  }, [activeThreadId, user]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.usage, JSON.stringify(usage));
    } catch {
      // ignore
    }
  }, [usage]);

  useEffect(() => {
    mutedRef.current = isMicMuted;
  }, [isMicMuted]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages = activeThread?.messages ?? [];

  // Initial server health & voices lookup
  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setApiKeyConfigured(Boolean(d.apiKeyConfigured)))
      .catch(() => setApiKeyConfigured(false));

    fetch("/api/voices")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.voices) && d.voices.length > 0) {
          setVoices(d.voices);
        }
      })
      .catch(() => {});
  }, []);

  // Stop & clean up Live Voice session
  const stopVoiceSession = useCallback(() => {
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }

    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (captureVideoRef.current) {
      captureVideoRef.current.srcObject = null;
    }
    setVideoStream(null);
    setCameraError(null);
    setIsCameraEnabled(true);
    cameraEnabledRef.current = true;

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (inputCtxRef.current && inputCtxRef.current.state !== "closed") {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    livePlayerRef.current?.interrupt();
    inputLevelRef.current = 0;
    setIsMicMuted(false);
    setLiveInputTranscript("");
    setLiveOutputTranscript("");
    inputTranscriptRef.current = "";
    outputTranscriptRef.current = "";
    setVoiceState("idle");
    setCallMode("idle");
  }, []);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      stopVoiceSession();
      livePlayerRef.current?.close();
      readAloudAudioRef.current?.pause();
    };
  }, [stopVoiceSession]);

  const appendMessagesToThread = useCallback(
    (batch: ChatMessage[], fallbackTitle: string) => {
      const now = Date.now();
      const targetId = activeThreadIdRef.current;

      if (targetId) {
        setThreads((prev) => {
          const exists = prev.some((t) => t.id === targetId);
          if (!exists) {
            return [
              {
                id: targetId,
                title: fallbackTitle,
                createdAt: now,
                updatedAt: now,
                messages: batch,
              },
              ...prev,
            ];
          }
          return prev.map((t) =>
            t.id === targetId
              ? {
                  ...t,
                  updatedAt: now,
                  messages: [...t.messages, ...batch],
                }
              : t
          );
        });
      } else {
        const newThreadId = crypto.randomUUID();
        activeThreadIdRef.current = newThreadId;
        setActiveThreadId(newThreadId);
        setThreads((prev) => [
          {
            id: newThreadId,
            title: fallbackTitle,
            createdAt: now,
            updatedAt: now,
            messages: batch,
          },
          ...prev,
        ]);
      }
    },
    []
  );

  const flushVoiceTranscripts = useCallback(() => {
    const userTxt = inputTranscriptRef.current.trim();
    const aiTxt = outputTranscriptRef.current.trim();
    if (!userTxt && !aiTxt) return;

    const batch: ChatMessage[] = [];
    if (userTxt) {
      batch.push({
        id: crypto.randomUUID(),
        role: "user",
        text: userTxt,
        timestamp: Date.now(),
        mode: "voice",
      });
    }
    if (aiTxt) {
      batch.push({
        id: crypto.randomUUID(),
        role: "assistant",
        text: aiTxt,
        timestamp: Date.now(),
        mode: "voice",
      });
      setUsage((prev) => ({
        ...prev,
        estimatedOutputChars: prev.estimatedOutputChars + aiTxt.length,
      }));
    }

    const callTitle = buildThreadTitle(userTxt || aiTxt, undefined, "Live Call");
    appendMessagesToThread(batch, callTitle);
    inputTranscriptRef.current = "";
    outputTranscriptRef.current = "";
    setLiveInputTranscript("");
    setLiveOutputTranscript("");
  }, [appendMessagesToThread]);

  useEffect(() => {
    cameraEnabledRef.current = isCameraEnabled;
  }, [isCameraEnabled]);

  const startVideoFramePump = useCallback((stream: MediaStream) => {
    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (!captureVideoRef.current) {
      const vid = document.createElement("video");
      vid.muted = true;
      vid.playsInline = true;
      vid.autoplay = true;
      captureVideoRef.current = vid;
    }
    const videoEl = captureVideoRef.current;
    videoEl.srcObject = stream;
    void videoEl.play().catch(() => {});

    if (!frameCanvasRef.current) {
      frameCanvasRef.current = document.createElement("canvas");
    }
    const canvas = frameCanvasRef.current;

    videoTimerRef.current = window.setInterval(() => {
      if (!cameraEnabledRef.current) return;
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      if (!videoEl.videoWidth || !videoEl.videoHeight) return;

      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight));
      const w = Math.max(1, Math.round(videoEl.videoWidth * scale));
      const h = Math.max(1, Math.round(videoEl.videoHeight * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(videoEl, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.68);
      const base64 = dataUrl.split(",")[1];
      if (base64) {
        wsRef.current.send(JSON.stringify({ type: "video", video: base64, mimeType: "image/jpeg" }));
      }
    }, 900);
  }, []);

  // Start real-time Gemini Live Call: "voice" or "video"
  const startVoiceSession = useCallback(
    async (mode: "voice" | "video") => {
      setVoiceError(null);
      setCameraError(null);
      setTtsError(null);
      setView("assistant");
      setCallMode(mode);

      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceState("error");
        setCallMode("idle");
        setVoiceError("Camera and microphone access are not available in this browser.");
        return;
      }

      setVoiceState("connecting");

      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = audioStream;
        const stream = audioStream;

        if (mode === "video") {
          try {
            const camStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: cameraFacing },
                width: { ideal: 640 },
                height: { ideal: 480 },
              },
              audio: false,
            });
            videoStreamRef.current = camStream;
            setVideoStream(camStream);
            setIsCameraEnabled(true);
            cameraEnabledRef.current = true;
            startVideoFramePump(camStream);
          } catch {
            setCameraError("Camera unavailable or blocked — continuing in voice-only mode.");
            setVideoStream(null);
            setIsCameraEnabled(false);
            cameraEnabledRef.current = false;
          }
        } else {
          setVideoStream(null);
          setIsCameraEnabled(false);
          cameraEnabledRef.current = false;
        }

        if (!livePlayerRef.current) {
          livePlayerRef.current = new LiveAudioPlayer();
        }
        livePlayerRef.current.ensureContext();

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/api/live?voice=${encodeURIComponent(
          settings.voice
        )}&language=${encodeURIComponent(settings.language)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data) as {
              type?: string;
              status?: string;
              data?: string;
              text?: string;
              message?: string;
            };

            if (msg.type === "status") {
              if (msg.status === "connected") {
                setVoiceState("listening");
                setUsage((prev) => ({ ...prev, voiceSessions: prev.voiceSessions + 1 }));
              } else if (msg.status === "closed") {
                flushVoiceTranscripts();
                stopVoiceSession();
              }
            } else if (msg.type === "audio" && msg.data) {
              livePlayerRef.current?.enqueuePcm24k(msg.data, (playing) => {
                if (playing) {
                  setVoiceState("speaking");
                } else if (wsRef.current?.readyState === WebSocket.OPEN) {
                  setVoiceState(mutedRef.current ? "muted" : "listening");
                }
              });
            } else if (msg.type === "input_transcript" && msg.text) {
              inputTranscriptRef.current += msg.text;
              setLiveInputTranscript(inputTranscriptRef.current);
            } else if (msg.type === "output_transcript" && msg.text) {
              outputTranscriptRef.current += msg.text;
              setLiveOutputTranscript(outputTranscriptRef.current);
            } else if (msg.type === "interrupted") {
              livePlayerRef.current?.interrupt();
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                setVoiceState(mutedRef.current ? "muted" : "listening");
              }
            } else if (msg.type === "turn_complete") {
              flushVoiceTranscripts();
            } else if (msg.type === "error") {
              setVoiceError(msg.message || "Live voice session error.");
              setVoiceState("error");
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onerror = () => {
          setVoiceError("Could not establish real-time voice WebSocket connection.");
          setVoiceState("error");
        };

        ws.onclose = () => {
          flushVoiceTranscripts();
          if (wsRef.current === ws) {
            wsRef.current = null;
            setVoiceState((curr) => (curr === "error" ? "error" : "idle"));
            setCallMode("idle");
          }
        };

        const inputCtx = new AudioContext();
        if (inputCtx.state === "suspended") {
          await inputCtx.resume().catch(() => {});
        }
        inputCtxRef.current = inputCtx;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (e) => {
          const samples = e.inputBuffer.getChannelData(0);
          if (mutedRef.current) {
            inputLevelRef.current = 0;
            return;
          }
          const level = computeRmsLevel(samples);
          inputLevelRef.current = level;

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            const pcm16k = resampleFloat32(samples, inputCtx.sampleRate, 16000);
            const base64 = float32ToPcm16Base64(pcm16k);
            wsRef.current.send(JSON.stringify({ type: "audio", audio: base64 }));
          }
        };
      } catch (err) {
        stopVoiceSession();
        setVoiceState("error");
        setVoiceError(
          err instanceof Error
            ? err.message
            : "Microphone permission was denied or unavailable."
        );
      }
    },
    [cameraFacing, flushVoiceTranscripts, settings.language, settings.voice, startVideoFramePump, stopVoiceSession]
  );

  const handleToggleCamera = async () => {
    const camStream = videoStreamRef.current;
    if (!camStream) {
      if (voiceState === "idle") return;
      setCameraError(null);
      try {
        const newCam = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: cameraFacing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        videoStreamRef.current = newCam;
        setVideoStream(newCam);
        setCallMode("video");
        setIsCameraEnabled(true);
        cameraEnabledRef.current = true;
        startVideoFramePump(newCam);
      } catch {
        setCameraError("Camera unavailable or blocked on this device.");
      }
      return;
    }
    setIsCameraEnabled((prev) => {
      const next = !prev;
      for (const track of camStream.getVideoTracks()) {
        track.enabled = next;
      }
      cameraEnabledRef.current = next;
      return next;
    });
  };

  const handleSwitchCamera = async () => {
    const nextFacing: CameraFacing = cameraFacing === "user" ? "environment" : "user";
    setCameraFacing(nextFacing);
    setCameraError(null);

    if (!videoStreamRef.current && voiceState === "idle") return;

    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }

    try {
      const newCamStream = await navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { exact: nextFacing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        })
        .catch(() =>
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: nextFacing },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          })
        );
      videoStreamRef.current = newCamStream;
      setVideoStream(newCamStream);
      setCallMode("video");
      setIsCameraEnabled(true);
      cameraEnabledRef.current = true;
      startVideoFramePump(newCamStream);
    } catch {
      setCameraError("Could not switch camera on this device.");
    }
  };

  const handleStartVoiceCall = () => {
    void startVoiceSession("voice");
  };

  const handleStartVideoCall = () => {
    void startVoiceSession("video");
  };

  const handleEndCall = () => {
    flushVoiceTranscripts();
    stopVoiceSession();
  };

  const handleToggleMute = () => {
    setIsMicMuted((prev) => {
      const next = !prev;
      if (next) {
        setVoiceState("muted");
      } else if (wsRef.current?.readyState === WebSocket.OPEN) {
        setVoiceState(livePlayerRef.current?.isPlaying() ? "speaking" : "listening");
      }
      return next;
    });
  };

  const handleInterruptVoice = () => {
    livePlayerRef.current?.interrupt();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interrupt" }));
      setVoiceState(mutedRef.current ? "muted" : "listening");
    }
  };

  const handleStopStreaming = () => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsStreaming(false);
  };

  const handleNewChat = () => {
    if (isStreaming) return;
    setActiveThreadId(null);
    activeThreadIdRef.current = null;
    setView("assistant");
  };

  const handleSelectThread = (threadId: string) => {
    if (isStreaming && threadId !== activeThreadId) return;
    setActiveThreadId(threadId);
    activeThreadIdRef.current = threadId;
    setView("assistant");
  };

  const handleDeleteThread = (threadId: string) => {
    if (isStreaming && threadId === activeThreadId) return;
    setThreads((prev) => prev.filter((t) => t.id !== threadId));
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
      activeThreadIdRef.current = null;
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Could not sign in with Google."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    chatAbortRef.current?.abort();
    stopVoiceSession();
    readAloudAudioRef.current?.pause();
    setSpeakingMessageId(null);
    setIsMobileSidebarOpen(false);
    setView("assistant");
    await signOutUser();
  };

  // Helper to update a specific assistant message inside a specific thread
  const updateThreadMessage = useCallback(
    (threadId: string, messageId: string, updater: (msg: ChatMessage) => ChatMessage) => {
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === threadId
            ? {
                ...thread,
                updatedAt: Date.now(),
                messages: thread.messages.map((m) =>
                  m.id === messageId ? updater(m) : m
                ),
              }
            : thread
        )
      );
    },
    []
  );

  // Streaming SSE Chat handler saved cleanly into active (or newly created) thread
  const handleSendMessage = async (
    text: string,
    attachments?: ChatAttachment[],
    overrideUseSearch?: boolean
  ) => {
    const effectiveSearch = overrideUseSearch ?? settings.useSearch;
    const safeAttachments = Array.isArray(attachments) ? attachments : [];
    const now = Date.now();

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text,
      timestamp: now,
      mode: "text",
      attachments:
        safeAttachments.length > 0
          ? safeAttachments.map(({ id, name, mimeType, size, kind, previewUrl }) => ({
              id,
              name,
              mimeType,
              size,
              kind,
              previewUrl,
            }))
          : undefined,
    };
    const assistantId = crypto.randomUUID();
    const placeholder: ChatMessage = {
      id: assistantId,
      role: "assistant",
      text: "",
      timestamp: now,
      mode: "text",
    };

    const existingThread = activeThreadId
      ? threads.find((t) => t.id === activeThreadId)
      : undefined;
    const targetThreadId = existingThread ? existingThread.id : crypto.randomUUID();
    const historyPayload = (existingThread?.messages ?? [])
      .filter((m) => !m.error && m.text.trim().length > 0)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 2500) }));

    if (existingThread) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                updatedAt: now,
                messages: [...t.messages, userMsg, placeholder],
              }
            : t
        )
      );
    } else {
      const newThread: ChatThread = {
        id: targetThreadId,
        title: buildThreadTitle(text, safeAttachments),
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, placeholder],
      };
      activeThreadIdRef.current = targetThreadId;
      setActiveThreadId(targetThreadId);
      setThreads((prev) => [newThread, ...prev]);
    }

    setIsStreaming(true);
    setTtsError(null);

    chatAbortRef.current?.abort();
    const abortController = new AbortController();
    chatAbortRef.current = abortController;

    setUsage((prev) => ({
      ...prev,
      chatRequests: prev.chatRequests + 1,
      searchGroundedRequests: prev.searchGroundedRequests + (effectiveSearch ? 1 : 0),
    }));

    let accumulated = "";
    let sources: SourceCitation[] = [];

    const processChunkBlock = (chunk: string) => {
      const lines = chunk.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        let payload: {
          type?: string;
          text?: string;
          code?: string;
          message?: string;
          sources?: SourceCitation[];
        };
        try {
          payload = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (payload.type === "delta" && payload.text) {
          accumulated += payload.text;
          updateThreadMessage(targetThreadId, assistantId, (m) => ({
            ...m,
            text: accumulated,
          }));
        } else if (payload.type === "done") {
          if (Array.isArray(payload.sources)) {
            sources = payload.sources;
          }
        } else if (payload.type === "error") {
          const streamErr = new Error(
            payload.message || "Streaming response failed."
          ) as Error & { code?: string };
          streamErr.code = payload.code;
          throw streamErr;
        }
      }
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({
          message: text,
          attachments: safeAttachments.map(
            ({ name, mimeType, size, kind, dataBase64, textContent }) => ({
              name,
              mimeType,
              size,
              kind,
              dataBase64,
              textContent,
            })
          ),
          history: historyPayload,
          language: settings.language,
          useSearch: effectiveSearch,
          thinkingLevel: settings.thinkingLevel,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const apiErr = new Error(
          errData.error || `Request failed (${res.status})`
        ) as Error & { code?: string };
        apiErr.code = errData.code;
        throw apiErr;
      }
      if (!res.body) {
        throw new Error("Streaming response body was empty.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";

        for (const chunk of events) {
          processChunkBlock(chunk);
        }
      }

      if (buffer.trim()) {
        processChunkBlock(buffer);
      }

      updateThreadMessage(targetThreadId, assistantId, (m) => ({
        ...m,
        text:
          accumulated ||
          "No response text was returned by the model. Please try again.",
        sources: sources.length > 0 ? sources : undefined,
      }));
      setUsage((prev) => ({
        ...prev,
        estimatedOutputChars: prev.estimatedOutputChars + accumulated.length,
      }));
    } catch (err) {
      if (abortController.signal.aborted) {
        updateThreadMessage(targetThreadId, assistantId, (m) => ({
          ...m,
          text: accumulated || "Generation stopped.",
        }));
      } else {
        const typedErr = err as Error & { code?: string };
        const msg = typedErr?.message || "Could not reach ARMAN AI backend.";
        updateThreadMessage(targetThreadId, assistantId, (m) => ({
          ...m,
          text: msg,
          error: true,
          errorCode: typedErr?.code,
          retryPrompt:
            typedErr?.code === "SEARCH_QUOTA_EXCEEDED" ||
            typedErr?.code === "QUOTA_EXCEEDED"
              ? text
              : undefined,
        }));
      }
    } finally {
      if (chatAbortRef.current === abortController) {
        chatAbortRef.current = null;
      }
      setIsStreaming(false);
    }
  };

  // Real TTS playback for individual chat messages
  const handleSpeakMessage = async (msg: ChatMessage) => {
    setTtsError(null);
    if (speakingMessageId === msg.id) {
      readAloudAudioRef.current?.pause();
      setSpeakingMessageId(null);
      return;
    }
    readAloudAudioRef.current?.pause();
    setSpeakingMessageId(msg.id);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: msg.text.slice(0, 2000),
          voice: settings.voice,
          language: /[\u0600-\u06FF]/.test(msg.text) ? "urdu" : "english",
          cleanMarkdown: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.audioBase64)
        throw new Error(data.error || "Audio synthesis failed.");
      setUsage((prev) => ({ ...prev, ttsGenerations: prev.ttsGenerations + 1 }));
      const audio = new Audio(
        `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
      );
      readAloudAudioRef.current = audio;
      audio.onended = () => setSpeakingMessageId(null);
      audio.onerror = () => {
        setSpeakingMessageId(null);
        setTtsError("Could not play generated voiceover audio.");
      };
      await audio.play();
    } catch (err) {
      setSpeakingMessageId(null);
      setTtsError(
        err instanceof Error ? err.message : "Could not read message aloud."
      );
    }
  };

  // Audio level callbacks for 3D Core
  const getInputLevel = useCallback(() => inputLevelRef.current, []);
  const getOutputLevel = useCallback(() => livePlayerRef.current?.getOutputLevel() || 0, []);
  const getFrequencyBins = useCallback(() => livePlayerRef.current?.getFrequencyBins() || null, []);

  const isLiveActive =
    voiceState === "connecting" ||
    voiceState === "listening" ||
    voiceState === "speaking" ||
    voiceState === "muted";

  const showCallModal = isLiveActive || (voiceState === "error" && Boolean(voiceError));

  if (!authReady) {
    return (
      <div className="arman-grid-bg flex min-h-[100dvh] flex-col items-center justify-center bg-[#05070e] text-slate-200">
        <ArmanEmblem className="mb-4 h-12 w-12" animated />
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
          <span>Loading ARMAN AI…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <GoogleSignInScreen
          loading={authBusy}
          error={authError}
          onSignIn={() => void handleGoogleSignIn()}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="arman-grid-bg flex h-[100dvh] overflow-hidden bg-[#05070e] text-[#E6F1FF]">
      {/* ChatGPT-Style Left History Sidebar */}
      <ChatSidebar
        user={user}
        threads={threads}
        activeThreadId={activeThreadId}
        view={view}
        isDesktopOpen={isDesktopSidebarOpen}
        isMobileOpen={isMobileSidebarOpen}
        isStreaming={isStreaming}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onToggleDesktop={() => setIsDesktopSidebarOpen((prev) => !prev)}
        onNewChat={handleNewChat}
        onSelectThread={handleSelectThread}
        onDeleteThread={handleDeleteThread}
        onOpenSettings={() => setView("settings")}
        onSignOut={() => void handleSignOut()}
      />

      {/* Right Primary Workspace Pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar with Sidebar Toggle + Corner Voice & Video Call */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#05070e]/90 px-3 backdrop-blur-md sm:h-16 sm:gap-6 sm:px-5">
          {/* Left: Sidebar Trigger + Brand + New Chat */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {/* Mobile drawer toggle */}
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white lg:hidden"
              title="Open chat history"
              aria-label="Open chat history"
            >
              <PanelLeft className="h-5 w-5" />
            </button>

            {/* Desktop sidebar open toggle (visible when collapsed) */}
            {!isDesktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setIsDesktopSidebarOpen(true)}
                className="hidden h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white lg:flex"
                title="Open sidebar"
                aria-label="Open sidebar"
              >
                <PanelLeft className="h-5 w-5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setView("assistant")}
              className="font-display flex items-center gap-2 bg-gradient-to-r from-cyan-300 via-blue-300 to-purple-300 bg-clip-text text-lg font-bold tracking-tight text-transparent whitespace-nowrap shrink-0 sm:text-xl"
            >
              {!isDesktopSidebarOpen && (
                <ArmanEmblem className="hidden h-6 w-6 lg:block" />
              )}
              <span>ARMAN AI</span>
            </button>

            {view === "assistant" && (
              <button
                type="button"
                onClick={handleNewChat}
                disabled={isStreaming || messages.length === 0}
                className="flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#101625] px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.18] hover:text-white disabled:hidden lg:hidden"
                title="New chat"
                aria-label="New chat"
              >
                <SquarePen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New</span>
              </button>
            )}
          </div>

          {/* Center Desktop Navigation */}
          <nav
            className="hidden h-full items-center gap-7 md:flex"
            aria-label="Main navigation"
          >
            {(
              [
                { id: "assistant", label: "Assistant" },
                { id: "settings", label: "Settings" },
              ] as Array<{ id: ViewId; label: string }>
            ).map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? "text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-cyan-400 via-blue-400 to-purple-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Top-Right Corner: Voice Call, Video Call & Mobile Settings */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isLiveActive ? (
              <button
                type="button"
                onClick={handleEndCall}
                className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-rose-400/60 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.28)] transition-all hover:bg-rose-500/30 whitespace-nowrap shrink-0"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span className="sm:hidden">
                  {callMode === "video" ? "End Video" : "End Voice"}
                </span>
                <span className="hidden sm:inline">
                  {callMode === "video" ? "End Video Call" : "End Voice Call"}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStartVoiceCall}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#111726] px-3 py-2 text-xs font-semibold text-slate-100 transition-all hover:border-cyan-400/50 hover:bg-[#172035] hover:text-white whitespace-nowrap shrink-0 sm:px-3.5"
                  title="Start Voice Call (audio only)"
                >
                  <Mic className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="sm:hidden">Voice</span>
                  <span className="hidden sm:inline">Voice Call</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartVideoCall}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 via-blue-600/20 to-purple-600/20 px-3 py-2 text-xs font-semibold text-cyan-100 transition-all hover:border-cyan-300 hover:text-white whitespace-nowrap shrink-0 sm:px-3.5"
                  title="Start Video Call (audio + front/back camera)"
                >
                  <Video className="h-3.5 w-3.5 text-cyan-200" />
                  <span className="sm:hidden">Video</span>
                  <span className="hidden sm:inline">Video Call</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                setView((v) => (v === "settings" ? "assistant" : "settings"))
              }
              className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors md:hidden ${
                view === "settings"
                  ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                  : "border-white/[0.1] bg-[#111726] text-slate-300 hover:text-white"
              }`}
              aria-label={
                view === "settings" ? "Back to Assistant" : "Open Settings"
              }
              title={view === "settings" ? "Back to Assistant" : "Settings"}
            >
              {view === "settings" ? (
                <MessageSquare className="h-4 w-4" />
              ) : (
                <Settings className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main
          className={
            view === "assistant"
              ? "w-full flex-1 min-h-0 overflow-hidden pb-[env(safe-area-inset-bottom)]"
              : "mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-3 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6"
          }
        >
          {view === "assistant" && (
            <ChatWorkspace
              user={user}
              messages={messages}
              settings={settings}
              ttsError={ttsError}
              isStreaming={isStreaming}
              speakingMessageId={speakingMessageId}
              apiKeyConfigured={apiKeyConfigured}
              onSendMessage={handleSendMessage}
              onStopStreaming={handleStopStreaming}
              onToggleSearch={() =>
                setSettings((s) => ({ ...s, useSearch: !s.useSearch }))
              }
              onSpeakMessage={handleSpeakMessage}
              onStartVoiceCall={handleStartVoiceCall}
              onStartVideoCall={handleStartVideoCall}
            />
          )}

          {view === "settings" && (
            <SettingsView
              settings={settings}
              voices={voices}
              usage={usage}
              apiKeyConfigured={apiKeyConfigured}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onResetUsage={() => setUsage(DEFAULT_USAGE)}
            />
          )}
        </main>
      </div>

      <LiveCallModal
        open={showCallModal}
        voiceState={voiceState}
        callMode={callMode}
        voiceError={voiceError}
        cameraError={cameraError}
        liveInputTranscript={liveInputTranscript}
        liveOutputTranscript={liveOutputTranscript}
        isMicMuted={isMicMuted}
        isCameraEnabled={isCameraEnabled}
        cameraFacing={cameraFacing}
        videoStream={videoStream}
        settings={settings}
        getInputLevel={getInputLevel}
        getOutputLevel={getOutputLevel}
        getFrequencyBins={getFrequencyBins}
        onToggleMute={handleToggleMute}
        onToggleCamera={() => void handleToggleCamera()}
        onSwitchCamera={() => void handleSwitchCamera()}
        onEndCall={handleEndCall}
        onInterruptVoice={handleInterruptVoice}
        onDismissError={() => {
          setVoiceError(null);
          setCameraError(null);
          setVoiceState("idle");
          setCallMode("idle");
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
