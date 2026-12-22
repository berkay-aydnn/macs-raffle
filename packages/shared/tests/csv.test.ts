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
