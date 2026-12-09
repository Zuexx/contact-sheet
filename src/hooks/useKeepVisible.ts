import { useEffect, type RefObject } from "react";

export function useKeepVisible(ref: RefObject<HTMLElement | null>, top: number | null, height: number) {
  useEffect(() => {
    const el = ref.current;
    if (el === null || top === null) return;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + height > el.scrollTop + el.clientHeight) el.scrollTop = top + height - el.clientHeight;
  }, [ref, top, height]);
}
