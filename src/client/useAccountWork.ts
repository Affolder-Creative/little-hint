import { useEffect, useMemo, useRef } from "react";
import { captureAccountWork, currentBrowserSession } from "./api";

export function useAccountWork(accountId: string) {
  const sessionId = currentBrowserSession();
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, [accountId, sessionId]);
  return useMemo(
    () => captureAccountWork(accountId, () => live.current),
    [accountId, sessionId],
  );
}
