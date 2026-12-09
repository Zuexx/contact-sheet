import { useCallback } from "react";

export function useClipboard(): (text: string) => Promise<void> {
  return useCallback((text: string) => navigator.clipboard.writeText(text), []);
}
