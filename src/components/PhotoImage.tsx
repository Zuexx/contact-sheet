import { usePhotoImage } from "../hooks/usePhotoImage";
import type { Photo } from "../library";

export function PhotoImage({ photo, size }: { photo: Photo; size: number }) {
  const url = usePhotoImage(photo.id, size);
  return url === null ? null : <img src={url} alt={photo.title} draggable={false} />;
}
