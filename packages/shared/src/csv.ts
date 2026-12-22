import { cleanText } from './index.ts';

interface CsvRecord {
  line: number;
  raw: string;
  cells: string[];
  invalid: boolean;
}

function* records(text: string, delimiter: string): Generator<CsvRecord> {
  let start = 0;
  let line = 1;
  let startLine = 1;
  let cells: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  let invalid = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (quoted && char !== undefined) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          value += char;
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        value += char;
        if (char === '\n' || (char === '\r' && text[i + 1] !== '\n')) line++;
      }
      continue;
    }
    if (char === delimiter || char === '\r' || char === '\n' || char === undefined) {
      cells.push(cleanText(value));
      value = '';
      closed = false;
      if (char === delimiter) continue;
      const raw = text.slice(start, i);
      if (cleanText(raw)) yield { line: startLine, raw, cells, invalid: invalid || quoted };
      if (char === '\r' && text[i + 1] === '\n') i++;
      line++;
      startLine = line;
      start = i + 1;
      cells = [];
      invalid = false;
    } else if (char === '"' && !value.trim() && !closed) {
      quoted = true;
      value = '';
    } else {
      if (char === '"' || (closed && char.trim())) invalid = true;
      value += char;
    }
  }
}

const headerKey = (cell: string) =>
  cell
    .toLowerCase()
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** Clearest first: in many lists “No” or “ID” is only the row number, beside a real “Öğrenci No”. */
const ID_HEADERS = [
  'ogrencino',
  'ogrencinumarasi',
  'okulno',
  'okulnumarasi',
  'participantid',
  'externalid',
  'externalparticipantid',
  'numara',
  'no',
  'id',
];
const FULL_NAME_HEADERS = ['adsoyad', 'adisoyadi', 'isimsoyisim', 'fullname'];
const NAME_HEADERS = [...FULL_NAME_HEADERS, 'ad', 'adi', 'isim', 'name'];
const SURNAME_HEADERS = ['soyad', 'soyadi', 'soyisim'];

function header(cells: string[]) {
  const keys = cells.map(headerKey);
  const column = (names: string[]) => {
    const found = names.find((name) => keys.includes(name));
    return found === undefined ? -1 : keys.indexOf(found);
  };
  const id = column(ID_HEADERS);
  const first = column(NAME_HEADERS);
  if (first < 0) return;
  // Beside a full name, a surname column would only repeat it.
  const last = FULL_NAME_HEADERS.includes(keys[first]!) ? -1 : column(SURNAME_HEADERS);
  const ignored = cells.filter((cell, i) => cell && ![id, first, last].includes(i));
  return { id, first, last, ignored, size: cells.length };
}

/** “1. Ali”, “2) Ece”, “• Can”: numbered lists from a chat or a document. Chats add invisible characters (Cf). */
const LIST_MARKER = /^\p{Cf}*(?:\d{1,4}\s*[.):–-]+|[•●▪◦*–-])[\s\p{Cf}]*(?=\p{L})/u;
const LIST_NUMBER = /^\d{1,4}\s*[.):–-]+$/u;

export type ParticipantImportRow =
  | { line: number; raw: string; name: string; externalId: string | null }
  | { line: number; raw: string; message: string }
  | { ignoredColumns: string[] };

export function* parseParticipantCsv(input: string): Generator<ParticipantImportRow> {
  const text = input.replace(/^\uFEFF/u, '');
  let delimiter = '';
  let best = 0;
  for (const candidate of [',', ';', '\t']) {
    const first = records(text, candidate).next().value;
    if (!first || first.cells.length < 2) continue;
    const score = first.invalid
      ? 1
      : header(first.cells)
        ? 4
        : /\p{Nd}/u.test(first.cells[0]!)
          ? 3
          : 2;
    if (score > best) {
      delimiter = candidate;
      best = score;
    }
  }
  let firstRecord = true;
  let layout: ReturnType<typeof header>;
  for (const { line, raw, cells, invalid } of records(text, delimiter)) {
    if (firstRecord) {
      firstRecord = false;
      layout = invalid ? undefined : header(cells);
      if (layout) {
        if (layout.ignored.length) yield { ignoredColumns: layout.ignored };
        continue;
      }
    }
    if (invalid) {
      yield { line, raw, message: 'Tırnak kullanımı geçersiz.' };
    } else if (layout && cells.length === layout.size) {
      yield {
        line,
        raw,
        name: cleanText([cells[layout.first], cells[layout.last]].join(' ')).replace(
          LIST_MARKER,
          '',
        ),
        externalId: cells[layout.id] || null,
      };
    } else if (!layout && cells.length === 1) {
      yield { line, raw, name: cells[0]!.replace(LIST_MARKER, ''), externalId: null };
    } else if (!layout && cells.length === 2 && /\p{Nd}/u.test(cells[0]!)) {
      const externalId = LIST_NUMBER.test(cells[0]!) ? null : cells[0]!;
      yield { line, raw, name: cells[1]!, externalId };
    } else {
      yield { line, raw, message: 'Ad ve numara sütunlarını kontrol edin.' };
    }
  }
}
