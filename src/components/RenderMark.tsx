import { tr } from "../i18n";
import type { Photo } from "../library";
import { isRender } from "../renderInfo";

export function RenderMark({ photo }: { photo: Photo }) {
  if (!isRender(photo)) return null;
  return <span className="render-mark" title={tr("{tool} 生成的圖", { tool: photo.render.tool })}>GEN</span>;
}
