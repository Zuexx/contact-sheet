import { useEffect, useState } from "react";
import { commands } from "../ipc/bindings";

export function usePhotoImage(id: string, size: number): string | null {
  const key = `${id}/${size}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    commands.photoImage(id, size).then((bytes) => {
      if (!alive) return;
      url = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
      setLoaded({ key, url });
    }).catch(() => {
      if (alive) setLoaded(null);
    });
    return () => {
      alive = false;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [id, size, key]);

  return loaded?.key === key ? loaded.url : null;
}
