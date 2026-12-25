-- Lernplan: Datenbank und Spalten-IDs je Mitglied, damit alles umbenannt und ergänzt werden darf
ALTER TABLE "workspace_members" ADD COLUMN "study_plan" JSONB;
