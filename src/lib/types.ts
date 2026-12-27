export type ViewId = "assistant" | "settings";

export type LanguageMode = "auto" | "english" | "urdu";

export type ThinkingLevel = "minimal" | "low" | "medium" | "high";

export type VoiceState = "idle" | "connecting" | "listening" | "speaking" | "thinking" | "muted" | "error";

export type CameraFacing = "user" | "environment";

export interface UserProfile {
  uid: string;
  displayName: string;
  firstName: string;
  email: string;
  photoURL: string | null;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "pdf" | "text" | "binary";
  /** Data URL for local image thumbnail display (not persisted in localStorage) */
  previewUrl?: string;
  /** Raw base64 payload (no data: prefix) for images/PDFs */
  dataBase64?: string;
  /** Extracted UTF-8 text content for text/code/csv/json files */
  textContent?: string;
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: number;
  mode?: "text" | "voice";
  sources?: SourceCitation[];
  attachments?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    kind: "image" | "pdf" | "text" | "binary";
    previewUrl?: string;
  }>;
  error?: boolean;
  errorCode?: string;
  retryPrompt?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface VoiceOption {
  id: string;
  display_name: string;
  gender?: string;
  description?: string;
  language_code?: string;
}

export interface UsageMetrics {
  chatRequests: number;
  searchGroundedRequests: number;
  voiceSessions: number;
  ttsGenerations: number;
  estimatedOutputChars: number;
}

export interface ArmanSettings {
  language: LanguageMode;
  voice: string;
  useSearch: boolean;
  thinkingLevel: ThinkingLevel;
  autoSpeakChat: boolean;
}
