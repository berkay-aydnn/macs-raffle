const dateTime = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

export function formatDateTime(value: string | null): string {
  return value ? dateTime.format(new Date(value)) : '';
}

const ACTIONS: Record<string, string> = {
  'event.created': 'Etkinlik oluşturuldu',
  'event.updated': 'Etkinlik güncellendi',
  'event.deleted': 'Etkinlik silindi',
  'event.locked': 'Liste kilitlendi',
  'event.unlocked': 'Liste kilidi açıldı',
  'event.completed': 'Çekiliş tamamlandı',
  'event.archived': 'Etkinlik arşivlendi',
  'event.anonymized': 'Katılımcı adları anonimleştirildi',
  'participant.created': 'Katılımcı eklendi',
  'participant.updated': 'Katılımcı güncellendi',
  'participant.deleted': 'Katılımcı silindi',
  'participants.imported': 'Katılımcılar içe aktarıldı',
  'participants.deleted': 'Katılımcılar toplu silindi',
  'participants.distinct_confirmed': 'Aynı adlı kişiler onaylandı',
  'prize.created': 'Ödül eklendi',
  'prize.updated': 'Ödül güncellendi',
  'prize.deleted': 'Ödül silindi',
  'prizes.reordered': 'Ödül sırası değişti',
  'draw.completed': 'Çekiliş yapıldı',
  'presentation.link_created': 'Sunum bağlantısı oluşturuldu',
  'presentation.links_revoked': 'Sunum bağlantıları iptal edildi',
};

/** Unknown actions stay readable as they are. */
export function auditLabel(action: string): string {
  return ACTIONS[action] ?? action;
}
