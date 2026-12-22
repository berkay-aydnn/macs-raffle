import type { Winner } from '@macs/shared';

const HEADER = ['Sıra', 'Ödül', 'Kazanan', 'Katılımcı No', 'Çekiliş Zamanı'];

const istanbulTime = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function cell(value: string): string {
  // Spreadsheets run cells that start like this as formulas; the apostrophe makes them text.
  const safe = /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Semicolons and the BOM make Turkish Excel open the file correctly on double click. */
export function winnersCsv(winners: Winner[]): string {
  const rows = winners.map((winner) => [
    String(winner.sequenceNumber),
    winner.prizeName,
    winner.name,
    winner.externalId ?? '',
    istanbulTime.format(new Date(winner.drawnAt)),
  ]);
  return `\uFEFF${[HEADER, ...rows].map((row) => `${row.map(cell).join(';')}\r\n`).join('')}`;
}

/** Content-Disposition with an ASCII fallback and the RFC 5987 UTF-8 name. */
export function exportDisposition(eventName: string): string {
  const name = eventName.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-');
  const ascii = eventName
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const encoded = encodeURIComponent(`${name}-sonuclar.csv`).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii || 'cekilis'}-sonuclar.csv"; filename*=UTF-8''${encoded}`;
}
