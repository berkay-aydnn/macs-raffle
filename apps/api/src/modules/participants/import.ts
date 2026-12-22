import { and, eq, inArray } from 'drizzle-orm';
import {
  LIMITS,
  cleanNumber,
  normalizeName,
  parseParticipantCsv,
  type ImportReport,
} from '@macs/shared';
import type { Tx } from '../../database/client.ts';
import { participants } from '../../database/schema.ts';

/**
 * "These are different people" was said about the group as it was. A new member opens the question
 * again for everyone in it. Call this before adding someone.
 */
export async function reopenNames(tx: Tx, eventId: string, names: string[]): Promise<void> {
  await tx
    .update(participants)
    .set({ distinctConfirmed: false })
    .where(
      and(
        eq(participants.eventId, eventId),
        eq(participants.distinctConfirmed, true),
        inArray(participants.normalizedName, names),
      ),
    );
}

/** Excel shows a long number as 1,5122E+11 and writes it to the CSV like that: its digits are gone. */
const SHORTENED_NUMBER = /^\d(?:[.,]\d+)?E\+\d+$/iu;

export async function importParticipants(
  tx: Tx,
  eventId: string,
  text: string,
  dryRun: boolean,
): Promise<ImportReport> {
  const existing = await tx
    .select({
      externalId: participants.externalId,
      normalizedName: participants.normalizedName,
      displayName: participants.displayName,
      distinctConfirmed: participants.distinctConfirmed,
    })
    .from(participants)
    .where(eq(participants.eventId, eventId));
  const ids = new Map<string, string>();
  const names = new Map<
    string,
    { count: number; missingId: boolean; unresolved: boolean; name: string }
  >();
  function track(row: (typeof existing)[number], added: boolean) {
    if (row.externalId !== null) ids.set(row.externalId, row.normalizedName);
    const group = names.get(row.normalizedName) ?? {
      count: 0,
      missingId: false,
      unresolved: false,
      name: row.displayName,
    };
    group.count++;
    group.missingId ||= row.externalId === null;
    group.unresolved ||= added
      ? group.missingId
      : row.externalId === null && !row.distinctConfirmed;
    names.set(row.normalizedName, group);
  }
  existing.forEach((row) => track(row, false));

  const additions: (typeof participants.$inferInsert)[] = [];
  const report: ImportReport = {
    dryRun,
    added: 0,
    duplicates: [],
    errors: [],
    ambiguousNames: [],
    ignoredColumns: [],
    preview: [],
  };
  for (const row of parseParticipantCsv(text)) {
    if ('ignoredColumns' in row) {
      report.ignoredColumns = row.ignoredColumns.map((cell) => cell.slice(0, 60)).slice(0, 20);
      continue;
    }
    if ('message' in row) {
      report.errors.push(row);
      continue;
    }
    const { line, raw, name } = row;
    // A dash or a dot in the number column stands for “none”.
    const externalId = /[\p{L}\p{N}]/u.test(row.externalId ?? '')
      ? cleanNumber(row.externalId!)
      : null;
    const normalizedName = normalizeName(name);
    const knownName = externalId === null ? undefined : ids.get(externalId);
    let message: string;
    if (
      !name ||
      name.length > LIMITS.nameLength ||
      (externalId?.length ?? 0) > LIMITS.externalIdLength ||
      raw.includes('\0')
    ) {
      message = 'Ad veya numara geçersiz.';
    } else if (externalId !== null && SHORTENED_NUMBER.test(externalId)) {
      message =
        'Excel bu numarayı kısaltmış. Asıl dosyada sütunu ondalıksız “Sayı” biçimine alıp CSV’yi yeniden kaydedin.';
    } else if (/\d{5}/u.test(name)) {
      // It would be shown to the hall as part of the name.
      message = 'Adın içinde numara var. Numarayı CSV dosyasında ayrı bir sütuna yazın.';
    } else if (knownName === normalizedName) {
      report.duplicates.push({ line, name, externalId });
      continue;
    } else if (knownName !== undefined) {
      message = 'Bu numaraya farklı bir ad kayıtlı.';
    } else if (existing.length + additions.length >= LIMITS.participantsPerEvent) {
      message = 'Katılımcı sınırına ulaşıldı.';
    } else {
      const entry = { externalId, normalizedName, displayName: name, distinctConfirmed: false };
      additions.push({ eventId, ...entry });
      track(entry, true);
      if (report.preview.length < 10) report.preview.push({ name, externalId });
      continue;
    }
    report.errors.push({ line, raw, message });
  }
  report.added = additions.length;
  report.ambiguousNames = [...names.values()]
    .filter((group) => group.count > 1 && group.unresolved)
    .map((group) => group.name);
  if (!dryRun) {
    for (let offset = 0; offset < additions.length; offset += 1000) {
      const batch = additions.slice(offset, offset + 1000);
      await reopenNames(
        tx,
        eventId,
        batch.map((row) => row.normalizedName),
      );
      await tx.insert(participants).values(batch);
    }
  }
  return report;
}
