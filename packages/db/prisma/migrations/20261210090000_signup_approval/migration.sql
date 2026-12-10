-- 1.2: freie Registrierung mit Freischaltung durch einen Admin
ALTER TABLE "users" ADD COLUMN "approved_at" TIMESTAMPTZ(3);
-- Bestehende Konten sind freigeschaltet
UPDATE "users" SET "approved_at" = "created_at";

