-- People register themselves by scanning the QR code at the door.
-- join_code is printed on a poster, so it is stored readable; it only allows adding oneself.
ALTER TABLE events
  ADD COLUMN join_code text UNIQUE,
  ADD COLUMN registration_open boolean NOT NULL DEFAULT false;

-- Keyed hash of a random browser cookie: one registration per phone. NULL when an organizer added the row.
ALTER TABLE participants ADD COLUMN device_hash text;
CREATE UNIQUE INDEX participants_device_idx ON participants (event_id, device_hash)
  WHERE device_hash IS NOT NULL;
