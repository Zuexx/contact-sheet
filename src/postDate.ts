const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export function stampDate(local: Date): string {
  const offset = -local.getTimezoneOffset();
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const day = `${pad(local.getFullYear(), 4)}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
  return `${day}T${pad(local.getHours())}:${pad(local.getMinutes())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const KNOWN_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

function readDate(date: string): Date | null {
  const m = KNOWN_DATE.exec(date);
  if (!m) return null;
  const [month, day, hour, minute, second] = [m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const at = new Date(date);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function toLocalInput(date: string): string | null {
  const at = readDate(date);
  if (!at) return null;
  return stampDate(at).slice(0, 16);
}

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function fromLocalInput(value: string): string | null {
  const m = LOCAL_INPUT.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const at = new Date(2000, 0, 1, hour, minute);
  at.setFullYear(year, month - 1, day);
  const same = at.getFullYear() === year && at.getMonth() === month - 1 && at.getDate() === day && at.getHours() === hour && at.getMinutes() === minute;
  return same ? stampDate(at) : null;
}

export function postDateLabel(date: string, timeZone: string): string {
  const at = new Date(date);
  if (Number.isNaN(at.getTime())) return date;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}.${part("month")}.${part("day")}`;
}

const TYPED_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

export function typedDate(text: string): string | null {
  const date = text.trim();
  return TYPED_DATE.test(date) && readDate(date) !== null ? date : null;
}
