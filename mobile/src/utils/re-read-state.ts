import { useCallback, useRef, useState } from "react";
import { estateViewScope } from "./re-navigation";

export function useEstateReadState(initialReady = false) {
  const [ready, setReady] = useState(initialReady);
  const scopeRef = useRef("");
  const revisionRef = useRef(0);

  const begin = useCallback((...filters: unknown[]) => {
    const view = estateViewScope();
    const next = JSON.stringify([view, ...filters]);
    const ticket = ++revisionRef.current;
    const changed = scopeRef.current !== next;
    if (changed) setReady(false);
    scopeRef.current = next;
    const current = () => revisionRef.current === ticket && view === estateViewScope();
    return {
      changed,
      current,
      confirm() {
        if (current()) setReady(true);
      }
    };
  }, []);

  return { ready, setReady, begin };
}
