import { photoSyntax } from "./library";
import type { Fields } from "./postFile";

export interface Inserted {
  text: string;
  caret: number;
}

const atLineStart = (text: string, caret: number) => caret === 0 || text[caret - 1] === "\n";

export function insertPhoto(text: string, caret: number, id: string): Inserted {
  const nl = text.indexOf("\n", caret);
  const at = atLineStart(text, caret) ? caret : nl < 0 ? text.length : nl;
  const before = text.slice(0, at).replace(/\n\s*$/, "");
  const after = text.slice(at).replace(/^\s*\n/, "");
  const head = `${before}${before === "" ? "" : "\n\n"}${photoSyntax(id)}\n\n`;
  return { text: head + after, caret: head.length };
}

export function addToPrints(fields: Fields, id: string): Fields {
  return fields.photos.includes(id) ? fields : { ...fields, photos: [...fields.photos, id] };
}

export function setCover(fields: Fields, id: string): Fields {
  return { ...fields, cover: id };
}
