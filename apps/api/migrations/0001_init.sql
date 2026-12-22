CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'organizer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Shared across instances, so login throttling also works on serverless hosts.
CREATE TABLE rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  window_ends_at timestamptz NOT NULL
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'READY', 'ACTIVE', 'COMPLETED', 'ARCHIVED')),
  created_by uuid NOT NULL REFERENCES users(id),
  revision integer NOT NULL DEFAULT 0,
  participant_list_hash text,
  animation_ms integer NOT NULL DEFAULT 4000 CHECK (animation_ms BETWEEN 2000 AND 10000),
  sound_enabled boolean NOT NULL DEFAULT false,
  mask_names boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);
CREATE INDEX events_owner_idx ON events (created_by, created_at DESC);

CREATE TABLE participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  external_participant_id text,
  display_name text NOT NULL,
  normalized_name text NOT NULL,
  distinct_confirmed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, external_participant_id),
  UNIQUE (event_id, id)
);
CREATE INDEX participants_name_idx ON participants (event_id, normalized_name);

CREATE TABLE prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  draw_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, id)
);
CREATE INDEX prizes_order_idx ON prizes (event_id, draw_order);

-- One row per operator click. A request may select several winners atomically.
-- reveal_at is presentation timing only and is the single mutable column.
CREATE TABLE draw_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id),
  prize_id uuid NOT NULL,
  idempotency_key uuid NOT NULL,
  winner_count integer NOT NULL CHECK (winner_count > 0),
  operator_id uuid NOT NULL REFERENCES users(id),
  reveal_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, idempotency_key),
  UNIQUE (event_id, id),
  FOREIGN KEY (event_id, prize_id) REFERENCES prizes (event_id, id)
);

CREATE TABLE draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id),
  request_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  prize_id uuid NOT NULL,
  sequence_number integer NOT NULL CHECK (sequence_number > 0),
  operator_id uuid NOT NULL REFERENCES users(id),
  eligible_count integer NOT NULL CHECK (eligible_count > 0),
  algorithm_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- THE invariant: a participant wins at most once per event.
  CONSTRAINT draws_one_win_per_event UNIQUE (event_id, participant_id),
  UNIQUE (event_id, sequence_number),
  FOREIGN KEY (event_id, participant_id) REFERENCES participants (event_id, id),
  FOREIGN KEY (event_id, prize_id) REFERENCES prizes (event_id, id),
  FOREIGN KEY (event_id, request_id) REFERENCES draw_requests (event_id, id)
);
CREATE INDEX draws_prize_idx ON draws (prize_id);

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid, -- no FK: the trail outlives a deleted draft
  actor_id uuid,
  action text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_event_idx ON audit_logs (event_id, id);

CREATE TABLE presentation_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX presentation_event_idx ON presentation_access (event_id);

-- Results and the audit trail are append-only.
CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END $$;
CREATE TRIGGER draws_append_only BEFORE UPDATE OR DELETE ON draws
  FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_change();

-- Participants and prizes are frozen once the event leaves DRAFT.
-- Only the retention script may anonymise names: SET LOCAL raffle.retention = 'on'.
CREATE FUNCTION require_draft_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status text;
BEGIN
  SELECT status INTO current_status FROM events
    WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
  IF current_status IS NOT NULL AND current_status <> 'DRAFT'
     AND NOT (TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'participants'
              AND coalesce(current_setting('raffle.retention', true), '') = 'on') THEN
    RAISE EXCEPTION 'event is locked' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER participants_locked BEFORE INSERT OR UPDATE OR DELETE ON participants
  FOR EACH ROW EXECUTE FUNCTION require_draft_event();
CREATE TRIGGER prizes_locked BEFORE INSERT OR UPDATE OR DELETE ON prizes
  FOR EACH ROW EXECUTE FUNCTION require_draft_event();

-- Last line of defence for prize capacity; the draw transaction checks it first.
CREATE FUNCTION check_prize_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM events WHERE id = NEW.event_id AND status = 'ACTIVE' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'event is not active' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (SELECT count(*) FROM draws WHERE prize_id = NEW.prize_id)
     >= (SELECT quantity FROM prizes WHERE id = NEW.prize_id) THEN
    RAISE EXCEPTION 'prize capacity exceeded' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER draws_capacity BEFORE INSERT ON draws
  FOR EACH ROW EXECUTE FUNCTION check_prize_capacity();
