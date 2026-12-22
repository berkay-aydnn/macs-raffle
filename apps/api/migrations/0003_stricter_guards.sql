-- Closes gaps in the guards of 0001: they looked only at the event a row ends up in, nothing kept a
-- started event from going back to DRAFT, and TRUNCATE does not fire row triggers.
-- OR REPLACE: restoring a backup made before this file leaves the function behind, and then it runs again.
CREATE OR REPLACE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%', TG_ARGV[0] USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER participants_stay BEFORE UPDATE ON participants
  FOR EACH ROW WHEN (NEW.event_id <> OLD.event_id)
  EXECUTE FUNCTION refuse('participants cannot move to another event');
CREATE TRIGGER prizes_stay BEFORE UPDATE ON prizes
  FOR EACH ROW WHEN (NEW.event_id <> OLD.event_id)
  EXECUTE FUNCTION refuse('prizes cannot move to another event');

CREATE TRIGGER events_no_way_back BEFORE UPDATE ON events
  FOR EACH ROW WHEN (OLD.status NOT IN ('DRAFT', 'READY') AND NEW.status IN ('DRAFT', 'READY'))
  EXECUTE FUNCTION refuse('a started event cannot be opened again');

CREATE TRIGGER draws_no_truncate BEFORE TRUNCATE ON draws
  FOR EACH STATEMENT EXECUTE FUNCTION reject_change();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_change();
