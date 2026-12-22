# Changelog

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
