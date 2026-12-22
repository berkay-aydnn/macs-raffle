import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { ResultsResponse as Results } from '@macs/shared';
import { E2E_PASSWORD, E2E_USER } from './credentials.ts';

// SCREENSHOTS=dir also saves every main screen at the reviewed widths.
const shots = process.env.SCREENSHOTS;
const WIDTHS = [360, 390, 768, 1024, 1440, 1920];

async function review(page: Page, name: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
    name,
  ).toEqual([]);
  const original = page.viewportSize()!;
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : Math.round((width * 9) / 16) });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, `${name} overflows at ${width}px`).toBeLessThanOrEqual(0);
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize(original);
}

async function signIn(page: Page) {
  await expect(page).toHaveURL(/admin\/giris/);
  await page.getByLabel('Kullanıcı adı').fill(E2E_USER);
  await page.getByLabel('Şifre').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}

const csv = [
  'participant_id,name',
  '001,Deniz Yılmaz',
  '002,Ece Kaya',
  '003,Ayşe Demir',
  '004,İpek Çağlayan Öztürk',
  '005,Şükrü Güneş',
  '005,Şükrü Güneş',
  '006,Deniz Yılmaz',
  '007,Işıl Doğan',
].join('\r\n');

test('people join by QR and the organizer runs the raffle to CSV', async ({
  page,
  context,
  browser,
}) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await expect(page.getByText('QR kodunu telefonunuzla okutun')).toBeVisible();
  await review(page, 'welcome');
  await page.goto('/admin');
  await expect(page).toHaveURL(/admin\/giris/);
  await page.getByLabel('Kullanıcı adı').fill(E2E_USER);
  await page.getByLabel('Şifre').fill(E2E_PASSWORD);
  await review(page, 'login');
  await page.getByRole('button', { name: 'Giriş yap' }).click();

  await page.getByRole('button', { name: 'Yeni çekiliş' }).click();
  await page.getByLabel('Çekiliş adı').fill('Kış Buluşması');
  await page.getByRole('button', { name: 'Çekilişi oluştur' }).click();

  // Prizes can be entered before anyone has arrived.
  await page.getByRole('link', { name: 'Ödüllere geç' }).click();
  await page.getByLabel('Ödül adı').fill('Mekanik klavye');
  await page.getByRole('button', { name: 'Ödül ekle' }).click();
  await expect(page.getByText('en az 1 katılımcı gerekir')).toBeVisible();
  await page.getByRole('link', { name: 'Son kontrole geç' }).click();
  await expect(page.getByRole('button', { name: 'Listeyi kilitle' })).toBeDisabled();
  await page.getByRole('link', { name: 'Katılımcılar', exact: true }).click();

  // Rehearsal people come and go with one click.
  for (const total of [20, 40]) {
    await page.getByRole('button', { name: '20 örnek kişi ekle' }).click();
    await expect(page.getByText(`${total} kayıtlı`)).toBeVisible();
  }
  await page.getByRole('link', { name: 'Son kontrol', exact: true }).click();
  await expect(page.getByText('Listede 40 örnek kişi var')).toBeVisible();
  await page.getByRole('link', { name: 'Katılımcılar', exact: true }).click();
  await page.getByRole('button', { name: 'Örnek kişileri sil (40)' }).click();
  await expect(page.getByText('0 kayıtlı', { exact: true })).toBeVisible();

  // The door: one screen shows the code, a phone registers through its address.
  const poster = context.waitForEvent('page');
  await page.getByRole('link', { name: 'QR kodunu göster' }).click();
  const door = await poster;
  await expect(door.getByRole('img', { name: 'Kayıt için QR kodu' })).toBeVisible();
  await review(door, 'qr');
  if (shots) await door.pdf({ path: `${shots}/qr.pdf`, format: 'A4' });
  const id = page.url().match(/etkinlik\/([^/]+)/)![1]!;
  const joinCode = await page.evaluate(
    async (id) => (await (await fetch(`/api/events/${id}`)).json()).event.joinCode as string,
    id,
  );
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await phoneContext.newPage();
  await phone.goto(`/katil/${joinCode}`);
  await review(phone, 'join-form');
  await phone.getByLabel('Ad soyad').fill('Zeynep');
  await phone.getByLabel('Öğrenci numarası').fill('152120191001');
  await phone.getByRole('button', { name: 'Çekilişe katıl' }).click();
  await expect(phone.getByText('Adınızı ve soyadınızı yazın.')).toBeVisible();
  await phone.getByLabel('Ad soyad').fill('Zeynep Aksoy');
  await phone.getByRole('button', { name: 'Çekilişe katıl' }).click();
  await expect(phone.getByRole('heading', { name: 'Çekilişe katıldınız' })).toBeVisible();
  await review(phone, 'join-done');
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Çekilişe katıldınız' })).toBeVisible();
  await expect(door.getByText('1 kişi katıldı')).toBeVisible();
  await expect(page.getByText('1 kayıtlı')).toBeVisible();
  await door.close();

  await page.getByText('Elle ekle').click();
  await page.getByText('CSV dosyası', { exact: true }).first().click();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'liste.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await page.locator('form:visible').getByRole('button', { name: 'Önizle' }).click();
  await expect(page.getByText('7 katılımcı eklenecek')).toBeVisible();
  await expect(page.getByText('1 tekrar, 0 hata')).toBeVisible();
  await page.getByRole('button', { name: 'Katılımcıları ekle' }).click();
  await expect(page.getByText('8 kayıtlı')).toBeVisible();

  // Two people without an ID share a name: must be resolved before locking.
  await page.getByText('Metin yapıştır', { exact: true }).click();
  await page.getByLabel('Katılımcı adları').fill('Can Arı\n\n  Can   Arı \n');
  await page.locator('form:visible').getByRole('button', { name: 'Önizle' }).click();
  await page.getByRole('button', { name: 'Katılımcıları ekle' }).click();
  await expect(page.getByText('10 kayıtlı')).toBeVisible();
  await review(page, 'setup-participants');
  await phoneContext.clearCookies();
  await phone.reload();
  await phone.getByLabel('Ad soyad').fill('Geç Kalan');
  await phone.getByLabel('Öğrenci numarası').fill('152120191999');
  await page.getByRole('button', { name: 'Kaydı kapat' }).click();
  await expect(page.getByRole('heading', { name: 'QR kaydı kapalı' })).toBeVisible();
  await phone.getByRole('button', { name: 'Çekilişe katıl' }).click();
  await expect(phone.getByRole('heading', { name: 'Kayıt şu an kapalı' })).toBeVisible();
  // Closed is not over: the form comes back, without the old error, once registration opens again.
  await page.getByRole('button', { name: 'Kaydı aç' }).click();
  await expect(page.getByRole('heading', { name: 'QR kaydı açık' })).toBeVisible();
  await phone.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(phone.getByLabel('Ad soyad')).toBeVisible();
  await expect(phone.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Kaydı kapat' }).click();
  await expect(page.getByRole('heading', { name: 'QR kaydı kapalı' })).toBeVisible();
  await page.getByRole('button', { name: 'Farklı kişiler: Can Arı' }).first().click();
  await expect(page.getByText('Adı netleştirin')).toHaveCount(0);

  await page.getByRole('link', { name: 'Ödüllere geç' }).click();
  for (const [name, count] of [['Kitap seti', '2']]) {
    await page.getByLabel('Ödül adı').fill(name!);
    await page.getByLabel('Kazanan sayısı').fill(count!);
    await page.getByRole('button', { name: 'Ödül ekle' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: name! })).toBeVisible();
  }
  await review(page, 'setup-prizes');
  await page.getByRole('link', { name: 'Son kontrole geç' }).click();
  await review(page, 'setup-review');
  await page.getByRole('button', { name: 'Listeyi kilitle' }).click();
  await page.getByRole('link', { name: 'Çekiliş ekranına geç' }).click();
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Kayıtlar kapandı' })).toBeVisible();
  await phoneContext.close();

  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Sunum ekranını aç' }).click();
  const projector = await popup;
  await expect(projector.getByText('Mekanik klavye')).toBeVisible();
  await review(projector, 'presentation-idle');
  await review(page, 'draw-idle');

  const drawButton = page.locator('.btn-draw');
  const response = page.waitForResponse((r) => r.url().endsWith('/draw'));
  await drawButton.dblclick();
  const first = (await (await response).json()) as { winners: { name: string }[] };
  const winner = first.winners[0]!.name;
  await expect(page.locator('p.winner')).toHaveText(winner, { timeout: 15_000 });
  await expect(projector.locator('p.winner')).toHaveText(winner, { timeout: 15_000 });
  await review(page, 'draw-result');
  await review(projector, 'presentation-result');

  // Earlier winners are kept for the closing screen.
  await page.reload();
  await expect(page.getByText('0 / 2 çekildi')).toBeVisible();
  await expect(page.getByText(winner)).toHaveCount(0);

  const eventId = page.url().match(/etkinlik\/([^/]+)/)![1]!;
  // One click draws both winners of the second prize, one after the other, around a stage that stays put.
  const middle = () =>
    page.locator('.area').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Math.round(box.left + box.width / 2 - document.documentElement.clientWidth / 2);
    });
  expect(await middle()).toBe(0);
  await page.getByLabel(/Kalanların hepsi, sırayla/).check();
  await page.getByRole('button', { name: 'Çekilişi başlat' }).click();
  for (const place of [1, 2])
    for (const screen of [page, projector])
      await expect(screen.locator('.side li')).toHaveCount(place, { timeout: 20_000 });
  expect(await middle()).toBe(0);
  await review(page, 'draw-series');
  await review(projector, 'presentation-series');
  const results = await page.evaluate<Results, string>(
    async (id) => (await fetch(`/api/events/${id}/results`)).json(),
    eventId,
  );
  const ids = results.winners.map((w) => w.participantId);
  expect(ids).toHaveLength(3);
  expect(new Set(ids).size).toBe(3);
  expect(results.winners[0]!.name).toBe(winner);

  // The closing screen stays on the stage, for the operator and the projector alike.
  await page.getByRole('button', { name: 'Kazananları göster' }).click();
  for (const screen of [page, projector])
    await expect(screen.locator('.board dd')).toHaveText(
      results.winners.map((w) => new RegExp(w.name)),
    );
  await expect(page).toHaveURL(/cekilis$/);
  await review(page, 'draw-final');
  await review(projector, 'presentation-final');
  await page.reload();
  await expect(page.locator('.board dd')).toHaveCount(3);
  await page.getByRole('link', { name: 'Sonuç listesi ve CSV' }).click();
  await expect(page).toHaveURL(/sonuclar/);
  await expect(page.getByRole('row')).toHaveCount(4);
  await review(page, 'results');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'CSV indir' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain(`1;Mekanik klavye;${winner};`);
  expect(text.trim().split('\r\n')).toHaveLength(4);

  await page.goto('/admin');
  await expect(page.getByRole('link', { name: /Kış Buluşması/ })).toBeVisible();
  await review(page, 'admin');
  expect(problems).toEqual([]);
});

test('an ended session leads to the login page and back', async ({ page, context }) => {
  await page.goto('/admin');
  await signIn(page);
  await page.getByRole('button', { name: 'Yeni çekiliş' }).click();
  await page.getByLabel('Çekiliş adı').fill('Oturum denemesi');
  await page.getByRole('button', { name: 'Çekilişi oluştur' }).click();
  await page.getByRole('button', { name: 'Kaydı kapat' }).click();
  await expect(page.getByRole('heading', { name: 'QR kaydı kapalı' })).toBeVisible();
  const setup = page.url();

  await context.clearCookies();
  await page.getByRole('button', { name: 'Kaydı aç' }).click();
  await signIn(page);
  await expect(page).toHaveURL(setup);

  await page.getByRole('link', { name: 'MACS Çekiliş yönetim' }).click();
  await page.getByRole('button', { name: 'Yeni çekiliş' }).click();
  await page.getByLabel('Çekiliş adı').fill('Kaydedilemeyen');
  await context.clearCookies();
  await page.getByRole('button', { name: 'Çekilişi oluştur' }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Devam eden çekilişler' })).toBeVisible();

  await page.getByRole('button', { name: 'Çıkış' }).click();
  await expect(page).toHaveURL(/admin\/giris$/);
});

test('the draw page never draws without a click and lists winners drawn elsewhere', async ({
  page,
  context,
}) => {
  await page.goto('/admin');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Çekilişler', exact: true })).toBeVisible();
  const id = await page.evaluate(async () => {
    const send = async (path: string, body: object, method = 'POST') => {
      const response = await fetch(`/api/events${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    };
    const { event } = await send('', { name: 'Kopan bağlantı' });
    const path = `/${event.id}`;
    await send(`${path}/participants/import`, { text: 'Ali Can\nEce Kaya\nIşık Şen\nCan Arı' });
    for (const name of ['Kitap', 'Termos', 'Defter', 'Kalem'])
      await send(`${path}/prizes`, { name, quantity: 1 });
    await send(path, { animationMs: 2000 }, 'PATCH');
    const closed = await send(`${path}/registration`, { open: false });
    await send(`${path}/lock`, { revision: closed.event.revision });
    return event.id as string;
  });
  const drawn = () =>
    page.evaluate(
      async (id) =>
        ((await (await fetch(`/api/events/${id}/results`)).json()) as Results).winners.length,
      id,
    );
  const winner = page.locator('p.winner');
  const start = page.getByRole('button', { name: 'Çekilişi başlat' });
  await page.goto(`/admin/etkinlik/${id}/cekilis`);

  // The request never arrives. Loading the page again must not start the draw in front of the hall.
  await expect(start).toBeEnabled();
  await context.setOffline(true);
  await start.click();
  await expect(page.getByText('Sunucuya ulaşılamadı')).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByText('Yarım kalan çekiliş yapılmadı')).toBeVisible();
  await expect(start).toBeEnabled();
  expect(await drawn()).toBe(0);

  // The answer gets lost: loading the page again shows the winner that was drawn, and draws nobody else.
  await page.route(
    '**/draw',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await start.click();
  await expect(page.getByText('Sunucuya ulaşılamadı')).toBeVisible();
  await page.reload();
  await expect(winner).toBeVisible();
  expect(await drawn()).toBe(1);

  // A link that another tab has revoked is not handed out again.
  const open = async () => {
    const popup = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Sunum ekranını aç' }).click();
    return popup;
  };
  await expect((await open()).locator('p.winner')).toBeVisible();
  await page.evaluate(
    (id) => fetch(`/api/events/${id}/presentation-access`, { method: 'DELETE' }),
    id,
  );
  await expect((await open()).locator('p.winner')).toBeVisible();

  // Someone draws the second prize on a phone. Changing the sound brings this page up to date.
  const phone = await context.newPage();
  await phone.goto(page.url());
  await phone.getByRole('button', { name: 'Çekilişi başlat' }).click();
  await expect(phone.locator('p.winner')).toBeVisible();
  await page.getByRole('button', { name: 'Ses kapalı' }).click();
  await expect(page.getByRole('button', { name: 'Ses açık' })).toBeVisible();
  await page.getByRole('button', { name: 'Sıradaki çekiliş' }).click();
  // A click right after the last one is ignored on purpose.
  await page.waitForTimeout(500);
  await start.click();
  await expect(winner).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sıradaki çekiliş' })).toBeEnabled();

  // The phone draws the last prize, and this page asks for the winners before that name is revealed.
  await phone.reload();
  const answer = phone.waitForResponse('**/draw');
  await phone.getByRole('button', { name: 'Çekilişi başlat' }).click();
  await answer;
  await page.getByRole('button', { name: 'Ses açık' }).click();
  await page.getByRole('button', { name: 'Kazananları göster' }).click();
  await expect(page.locator('.board dd')).toHaveCount(4);
});

test('reduced motion shows a calm state and the projector rejects a bad link', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/presentation/00000000-0000-4000-8000-000000000000#t=yanlis');
  await expect(page.getByRole('heading', { name: 'Sunum bağlantısı geçersiz' })).toBeVisible();
  await context.close();
});

test('anyone can try the demo without an account', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && calls.push(request.url()));
  await page.goto('/demo');
  await review(page, 'demo-idle');
  const winners: string[] = [];
  for (const button of ['Deneme çekilişi yap', 'Sıradaki ödülü çek', 'Sıradaki ödülü çek']) {
    await page.getByRole('button', { name: button }).click();
    await expect(page.locator('p.winner')).toBeVisible();
    winners.push((await page.locator('p.winner').textContent())!);
  }
  expect(new Set(winners).size).toBe(3);
  await review(page, 'demo-result');
  await page.getByRole('button', { name: 'Kazananları göster' }).click();
  await expect(page.locator('.board dd')).toHaveCount(3);
  await review(page, 'demo-final');
  // Clicks within half a second of the last one are ignored on purpose.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Baştan başla' }).click();
  await expect(page.getByRole('button', { name: 'Deneme çekilişi yap' })).toBeEnabled();
  expect(calls).toEqual([]);
});
