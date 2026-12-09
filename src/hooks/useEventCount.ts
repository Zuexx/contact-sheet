import { useEffect, useState } from "react";
import { events } from "../ipc/bindings";

export function useEventCount(name: keyof typeof events): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const off = events[name].listen(() => setCount((n) => n + 1));
    return () => { void off.then((f) => f()); };
  }, [name]);
  return count;
}
