import { expect, it } from 'vitest';
import { parseParticipantCsv } from '../src/index.ts';

it('parses Turkish headers, quoted cells, CRLF and physical line numbers', () => {
  const lines = [
    ...parseParticipantCsv(
      '\uFEFFÖĞRENCİ_NO,AD,SOYAD\r\n001,"İpek, Işıl","Şen\r\nCan"\r\n\r\n002,"Ayşe ""A""",Demir',
    ),
  ];
  expect(lines).toMatchObject([
    { line: 2, externalId: '001', name: 'İpek, Işıl Şen Can' },
    { line: 5, externalId: '002', name: 'Ayşe "A" Demir' },
  ]);
});

it('accepts punctuation in headers and names the columns it does not import', () => {
  expect([...parseParticipantCsv('Ad Soyad;Öğrenci No.\nAyşe Demir;007')]).toMatchObject([
    { line: 2, externalId: '007', name: 'Ayşe Demir' },
  ]);
  expect([...parseParticipantCsv('Ad Soyad;Sicil\nAyşe Demir;007')]).toMatchObject([
    { ignoredColumns: ['Sicil'] },
    { line: 2, externalId: null, name: 'Ayşe Demir' },
  ]);
});

it('supports pasted names and headerless ID rows, and reports invalid quotes', () => {
  expect([...parseParticipantCsv('Ayşe   Demir\n\nIşık Şen')]).toMatchObject([
    { line: 1, externalId: null, name: 'Ayşe Demir' },
    { line: 3, externalId: null, name: 'Işık Şen' },
  ]);
  expect([...parseParticipantCsv('003\tAyşe Demir\n004\t"İpek')]).toMatchObject([
    { line: 1, externalId: '003', name: 'Ayşe Demir' },
    { line: 2, message: expect.any(String) },
  ]);
});

it('takes the clearest header when a row number stands beside the real one', () => {
  for (const [first, name] of [
    ['No', 'Ad Soyad'],
    ['ID', 'Ad Soyad'],
    ['Numara', 'Name'],
  ])
    expect([
      ...parseParticipantCsv(`${first};${name};Öğrenci No\n1;Ayşe Demir;152120191001`),
    ]).toMatchObject([
      { ignoredColumns: [first] },
      { externalId: '152120191001', name: 'Ayşe Demir' },
    ]);
  // An export of a form that has its own, empty name field.
  expect([...parseParticipantCsv('ID;Name;Ad Soyad\n1;;Ayşe Demir')]).toMatchObject([
    { ignoredColumns: ['Name'] },
    { externalId: '1', name: 'Ayşe Demir' },
  ]);
});

it('does not repeat the surname when a full name stands beside its parts', () => {
  for (const text of [
    'Ad;Soyad;Ad Soyad;Öğrenci No\nAyşe;Demir;Ayşe Demir;152120191001',
    'Adı Soyadı;Adı;Soyadı;Öğrenci No\nAyşe Demir;Ayşe;Demir;152120191001',
  ])
    expect([...parseParticipantCsv(text)].at(-1)).toMatchObject({
      name: 'Ayşe Demir',
      externalId: '152120191001',
    });
});

it('drops the numbers and bullets of a pasted list, not the numbers of people', () => {
  const pasted = [
    '1. Ali Yılmaz',
    '2) Ece Kaya',
    '3-Can Arı',
    '4.) İpek Şen',
    '• Işık Şen',
    '- Öykü Al',
  ];
  expect([...parseParticipantCsv(pasted.join('\n'))]).toMatchObject(
    ['Ali Yılmaz', 'Ece Kaya', 'Can Arı', 'İpek Şen', 'Işık Şen', 'Öykü Al'].map((name) => ({
      name,
      externalId: null,
    })),
  );
  // Under a heading, and with the invisible characters that chats put around the number.
  const list = '1. Ali Yılmaz\n2.\u2060 \u2060Ece Kaya\n\u200e3. Can Arı';
  const names = ['Ali Yılmaz', 'Ece Kaya', 'Can Arı'].map((name) => ({ name }));
  expect([...parseParticipantCsv(list)]).toMatchObject(names);
  expect([...parseParticipantCsv(`Ad Soyad\n${list}`)]).toMatchObject(names);
  expect([...parseParticipantCsv('1.\tAli Yılmaz\n12\tEce Kaya')]).toMatchObject([
    { name: 'Ali Yılmaz', externalId: null },
    { name: 'Ece Kaya', externalId: '12' },
  ]);
  expect([...parseParticipantCsv('151220. Ali Yılmaz')]).toMatchObject([
    { name: '151220. Ali Yılmaz' },
  ]);
});
