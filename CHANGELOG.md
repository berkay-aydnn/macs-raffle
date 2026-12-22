# Changelog

## Unreleased

- People who scan the QR code type only their name: the student number and the "Öğrenci değilim" box are gone. Numbers given
  before stay in the list, and the same name from a second phone is still shown to the organizer before locking
- One request without a login, such as `POST /`, no longer ends the server process
- Someone flooding the site from the hall's shared address can no longer block the organizer or the projector: signed-in
  users and valid projector links have request limits of their own
- Login attempts are counted before the password is checked, so guesses sent together cannot pass the limit
- The large body of a list upload is read only after the session check; before, a tiny compressed request from anyone could
  make the server unpack 12 MB
- A draw that never reached the server no longer starts by itself when the page is reloaded or after signing in again: the
  page says that nobody was picked and waits for a click
- The closing screen fits long winner lists and also names winners drawn on another device
- A series of draws keeps its pace while the organizer looks at another tab
- "Sunum ekranını aç" and "Bağlantıyı kopyala" create a new link each time, so a revoked or expired one is never handed out
- The projector no longer announces a finished raffle when the only prize is deleted before the start
- When a session ends in an open tab, the preparation page and the raffle list also lead to the login page and back
- Adding or editing a participant with a number that is already used says whose it is
- CSV import prefers the "Öğrenci No" column to a "No" or "ID" column, drops the numbering of a pasted list, and refuses
  names with a number inside and numbers that Excel has turned into 1,52E+11
- Student numbers in the results CSV stay text in spreadsheets, with their leading zeros
- Phones that scan the code before registration opens read that it is closed for now and can try again
- Deleting or sorting something that changed in another tab loads the current state instead of repeating the error
- The sample people box says that a raffle cannot be reopened after its first winner, so rehearse in a separate one
- The site works on phones and computers whose browsers are a few years old (checked with Chromium 109)
- A database connection lost in the middle of a transaction no longer ends the API process
- Migration 0003 closes gaps in the database guards: people and prizes cannot move to another event, a started event cannot
  go back to preparation, and results cannot be truncated
- The retention command is documented for Docker Compose, where the old one could not work; the installation and update
  steps also work for a user who is not root and after a rollback

## 1.4.0 - 2026-12-22

- Several winners of one prize are drawn one after another with a single click, each with its own animation; those
  already drawn gather at the side while the stage stays in the middle. The series can be stopped between two draws
- The closing screen shows each prize on its own card with its winners; cards appear one after another
- Other winners are listed only on that closing screen; the permanent panel is gone
- The animation can no longer be skipped, neither with a button nor with Escape

## 1.3.1 - 2026-12-22

- "20 örnek kişi ekle" adds made-up people for a rehearsal, one more click removes them; the last check warns about them

## 1.3.0 - 2026-12-22

- The raffle ends on the stage: "Kazananları göster" lists every winner, one per line, on the operator and projector screens instead of
  leaving for the admin pages
- Winners so far, with their prizes, stand beside the stage; the club logo is at the top left
- Prizes can be entered before anyone has registered; only locking still needs enough participants
- Animation length changes in half seconds; the current step and focused fields are marked once, not twice

## 1.2.0 - 2026-12-22

- QR registration: everyone who scans the code at the entrance adds themselves, one registration per phone and per
  student number; a printable, full-screen QR page shows the live count
- Registration is opened, closed and its code renewed by the organizer; a list cannot be locked while it is open
- Management moved under `/admin` (old addresses redirect); the landing page is gone, `/` only asks to scan the code
- Manual and CSV entry remain for people without a phone and are labelled in the list

## 1.1.0 - 2026-12-22

- Winter event theme: night scene with falling snow, larger winner name, snow burst on the reveal
- 3-2-1 countdown on the operator and projector screens; new events default to 7 seconds
- `/demo`: try a draw with made-up names, without an account

## 1.0.0 - 2026-12-22

- Organizer sign-in, events, participants (single, paste, CSV), prizes and list locking
- Transactional draw engine with idempotent requests, revision checks and database-enforced single win per event
- Live draw screen, read-only presentation mode, results, CSV export, print view and audit trail
- Docker Compose, Vercel and CI/CD configuration
- Unit, integration, stress, end-to-end and accessibility tests
- Final review fixes: stale confirmations and deletions are refused, a new namesake reopens its group, a draw waits
  for the previous reveal (see docs/reviews/final-review.md)
