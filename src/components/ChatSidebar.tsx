import { useMemo, useState } from "react";
import {
  LogOut,
  MessageSquare,
  PanelLeftClose,
  Search,
  Settings,
  SquarePen,
  Trash2,
} from "lucide-react";
import { ArmanEmblem } from "./ArmanEmblem";
import type { ChatThread, UserProfile, ViewId } from "../lib/types";

interface ChatSidebarProps {
  user: UserProfile;
  threads: ChatThread[];
  activeThreadId: string | null;
  view: ViewId;
  isDesktopOpen: boolean;
  isMobileOpen: boolean;
  isStreaming: boolean;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
  onNewChat: () => void;
  onSelectThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

interface ThreadGroup {
  label: string;
  items: ChatThread[];
}

function groupThreadsByDate(threads: ChatThread[]): ThreadGroup[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const prev7Days: ChatThread[] = [];
  const older: ChatThread[] = [];

  for (const thread of threads) {
    if (thread.updatedAt >= startOfToday) {
      today.push(thread);
    } else if (thread.updatedAt >= startOfYesterday) {
      yesterday.push(thread);
    } else if (thread.updatedAt >= startOfWeek) {
      prev7Days.push(thread);
    } else {
      older.push(thread);
    }
  }

  return [
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 Days", items: prev7Days },
    { label: "Earlier", items: older },
  ].filter((group) => group.items.length > 0);
}

function UserAvatar({ user }: { user: UserProfile }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (user.firstName || user.displayName || "U").charAt(0).toUpperCase();

  if (user.photoURL && !imgFailed) {
    return (
      <img
        src={user.photoURL}
        alt={user.displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
      />
    );
  }

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-400/35 bg-gradient-to-br from-cyan-500/25 via-blue-600/25 to-purple-600/25 font-display text-sm font-semibold text-white">
      {initial}
    </div>
  );
}

export function ChatSidebar({
  user,
  threads,
  activeThreadId,
  view,
  isDesktopOpen,
  isMobileOpen,
  isStreaming,
  onCloseMobile,
  onToggleDesktop,
  onNewChat,
  onSelectThread,
  onDeleteThread,
  onOpenSettings,
  onSignOut,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [threads, searchQuery]);

  const groups = useMemo(() => groupThreadsByDate(filteredThreads), [filteredThreads]);

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-[#090d17] text-slate-100">
      {/* Sidebar Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 sm:h-16">
        <div className="flex min-w-0 items-center gap-2.5">
          <ArmanEmblem className="h-7 w-7 shrink-0" />
          <span className="font-display truncate text-base font-bold tracking-tight text-white">
            ARMAN AI
          </span>
        </div>

        <button
          type="button"
          onClick={isMobileDrawer ? onCloseMobile : onToggleDesktop}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
          title="Close sidebar"
          aria-label="Close sidebar"
        >
          <PanelLeftClose className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Primary Action: New Chat + Search */}
      <div className="shrink-0 space-y-2.5 px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (isMobileDrawer) onCloseMobile();
          }}
          disabled={isStreaming}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-[#111828] px-3.5 py-2.5 text-sm font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all hover:border-cyan-400/40 hover:bg-[#162035] disabled:opacity-45"
        >
          <span className="flex items-center gap-2.5">
            <SquarePen className="h-4 w-4 text-cyan-300" />
            <span>New Chat</span>
          </span>
        </button>

        {threads.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search history…"
              className="min-h-[38px] w-full rounded-xl border border-white/[0.07] bg-[#0e1422] py-1.5 pl-8.5 pr-3 text-base text-slate-200 placeholder-slate-500 transition-colors focus:border-cyan-400/40 focus:outline-none sm:text-xs"
            />
          </div>
        )}
      </div>

      {/* Scrollable Chat History Threads */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2">
        {groups.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-slate-500">
              {searchQuery.trim()
                ? "No matching chats found."
                : "Your conversations will appear here."}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 px-2.5 text-[11px] font-medium text-slate-500">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((thread) => {
                    const isActive =
                      view === "assistant" && thread.id === activeThreadId;
                    return (
                      <div
                        key={thread.id}
                        className={`group relative flex items-center rounded-xl transition-colors ${
                          isActive
                            ? "border border-white/[0.1] bg-[#151e32] text-white"
                            : "border border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectThread(thread.id);
                            if (isMobileDrawer) onCloseMobile();
                          }}
                          disabled={isStreaming && !isActive}
                          className="flex min-h-[42px] min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-[13px] font-medium disabled:opacity-50"
                        >
                          <MessageSquare
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive ? "text-cyan-300" : "text-slate-500"
                            }`}
                          />
                          <span className="truncate">{thread.title}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteThread(thread.id);
                          }}
                          disabled={isStreaming && isActive}
                          className={`mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-opacity hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-30 ${
                            isActive
                              ? "opacity-80"
                              : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
                          }`}
                          title="Delete chat"
                          aria-label={`Delete ${thread.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Google Account & Settings Footer */}
      <div className="shrink-0 border-t border-white/[0.07] bg-[#070b14] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#0e1422] p-2.5">
          <UserAvatar user={user} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              {user.displayName}
            </p>
            <p className="truncate text-[11px] text-slate-400">{user.email}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                view === "settings"
                  ? "bg-cyan-500/20 text-cyan-200"
                  : "text-slate-400 hover:bg-white/[0.07] hover:text-white"
              }`}
              title="Settings"
              aria-label="Open Settings"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Left Sidebar */}
      {isDesktopOpen && (
        <aside
          aria-label="Chat history"
          className="hidden h-full w-[276px] shrink-0 border-r border-white/[0.07] lg:block"
        >
          {renderSidebarBody(false)}
        </aside>
      )}

      {/* Mobile / Tablet Slide-Over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Chat history">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-[288px] max-w-[85vw] border-r border-white/[0.1] shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
