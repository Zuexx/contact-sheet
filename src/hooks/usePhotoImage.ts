import { useEffect, useState } from "react";
import { commands } from "../ipc/bindings";

type ImageRequest =
  | { kind: "photo"; id: string; size: number }
  | { kind: "importThumbnail"; source: string };

function keyOf(r: ImageRequest): string {
  return r.kind === "photo" ? `photo:${r.id}/${r.size}` : `thumb:${r.source}`;
}

function fetchImage(r: ImageRequest): Promise<Blob> {
  return r.kind === "photo"
    ? commands.photoImage(r.id, r.size).then((bytes) => new Blob([bytes], { type: "image/webp" }))
    : commands.importThumbnail(r.source).then((bytes) => new Blob([bytes], { type: "image/jpeg" }));
}

function useImage(request: ImageRequest): string | null {
  const key = keyOf(request);
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);
  const [current, setCurrent] = useState(request);
  if (keyOf(current) !== key) setCurrent(request);

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    fetchImage(current).then((blob) => {
      if (!alive) return;
      url = URL.createObjectURL(blob);
      setLoaded({ key: keyOf(current), url });
    }).catch(() => {
      if (alive) setLoaded(null);
    });
    return () => {
      alive = false;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [current]);

  return loaded?.key === key ? loaded.url : null;
}

export function usePhotoImage(id: string, size: number): string | null {
  return useImage({ kind: "photo", id, size });
}

export function useImportThumbnail(source: string): string | null {
  return useImage({ kind: "importThumbnail", source });
}
