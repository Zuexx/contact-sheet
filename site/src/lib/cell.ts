export const cellMeta = (date: string, cameras: readonly string[]) => [date, cameras.join(' / ')].filter(Boolean).join(' · ');

export const frameDigits = (frame: string) => frame.replace(/\D+$/, '');
