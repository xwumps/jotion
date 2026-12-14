-- 1.3.9: Berechtigungsstufe "interact" (Interagieren) zwischen Kommentieren und Bearbeiten.
-- Erlaubt To-dos abhaken, vorhandene Optionen in Datenbanken wählen und Knöpfe drücken.
ALTER TYPE "PermissionLevel" ADD VALUE IF NOT EXISTS 'interact' BEFORE 'comment';

-- Rangfolge neu: full 5, edit 4, interact 3, comment 2, view 1. Prüfungen mit ">= 1" (Lesen)
-- bleiben gültig.
CREATE OR REPLACE FUNCTION jotion_level_rank(level text) RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE level WHEN 'full' THEN 5 WHEN 'edit' THEN 4 WHEN 'interact' THEN 3
                    WHEN 'comment' THEN 2 WHEN 'view' THEN 1 ELSE 0 END
$$;
