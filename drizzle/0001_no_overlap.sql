-- The core booking guarantee: no two live bookings (held or confirmed) for one doctor can overlap,
-- including the doctor's buffer. Timestamps are UTC ISO strings, so text comparison is time order.
-- A violation aborts with the message "appointments_no_overlap" (see isSlotTaken in src/lib/db/errors.ts).
CREATE TRIGGER `appointments_no_overlap_insert`
BEFORE INSERT ON `appointments`
WHEN NEW.status IN ('held', 'confirmed')
BEGIN
  SELECT RAISE(ABORT, 'appointments_no_overlap')
  WHERE EXISTS (
    SELECT 1 FROM `appointments` a
    WHERE a.doctor_id = NEW.doctor_id
      AND a.status IN ('held', 'confirmed')
      AND a.start_at < NEW.block_end
      AND NEW.start_at < a.block_end
  );
END;
--> statement-breakpoint
CREATE TRIGGER `appointments_no_overlap_update`
BEFORE UPDATE OF status, doctor_id, start_at, block_end ON `appointments`
WHEN NEW.status IN ('held', 'confirmed')
BEGIN
  SELECT RAISE(ABORT, 'appointments_no_overlap')
  WHERE EXISTS (
    SELECT 1 FROM `appointments` a
    WHERE a.id <> NEW.id
      AND a.doctor_id = NEW.doctor_id
      AND a.status IN ('held', 'confirmed')
      AND a.start_at < NEW.block_end
      AND NEW.start_at < a.block_end
  );
END;
