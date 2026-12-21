export function dayIn(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const shouldSendView = (lastSent: string | null, today: string) => lastSent !== today;

export const countLabel = (n: number) => (n > 0 ? `被圈 ${n} 次` : null);
