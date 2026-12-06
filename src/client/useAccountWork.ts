import { useEffect, useMemo, useRef } from "react";
import { captureAccountWork } from "./api";

export function useAccountWork(accountId: string) {
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, [accountId]);
  return useMemo(
    () => captureAccountWork(accountId, () => live.current),
    [accountId],
  );
}
