import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 top-16 z-50 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-950/90 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md sm:inset-x-auto sm:bottom-4 sm:left-4 sm:top-auto"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      Offline mode — cached interface active. Reconnect for live AI chat and voice.
    </div>
  );
}
