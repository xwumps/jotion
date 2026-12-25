-- Noten: Notensystem je Person, Fächer und Noten. Nur die Person selbst liest sie.
CREATE TABLE "grade_profiles" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "scale" TEXT NOT NULL DEFAULT '1-6',
    "abi" JSONB,

    CONSTRAINT "grade_profiles_pkey" PRIMARY KEY ("user_id", "workspace_id")
);
CREATE INDEX "grade_profiles_workspace_id_idx" ON "grade_profiles"("workspace_id");

CREATE TABLE "grade_subjects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "school_row_id" UUID,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'green',
    "weights" JSONB,
    "target" DOUBLE PRECISION,
    "counts" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grade_subjects_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "grade_subjects_user_id_school_row_id_key" ON "grade_subjects"("user_id", "school_row_id");
CREATE INDEX "grade_subjects_user_id_workspace_id_idx" ON "grade_subjects"("user_id", "workspace_id");
CREATE INDEX "grade_subjects_workspace_id_idx" ON "grade_subjects"("workspace_id");
CREATE INDEX "grade_subjects_school_row_id_idx" ON "grade_subjects"("school_row_id");

CREATE TABLE "grades" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "scale" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'written',
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grades_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "grades_subject_id_day_idx" ON "grades"("subject_id", "day");

ALTER TABLE "grade_profiles" ADD CONSTRAINT "grade_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grade_profiles" ADD CONSTRAINT "grade_profiles_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grade_subjects" ADD CONSTRAINT "grade_subjects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grade_subjects" ADD CONSTRAINT "grade_subjects_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grade_subjects" ADD CONSTRAINT "grade_subjects_school_row_id_fkey" FOREIGN KEY ("school_row_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "grades" ADD CONSTRAINT "grades_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "grade_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rückblick: Fokus-Phasen (bisher nur im Browser), Besuche zählen, Stufen abschaltbar
CREATE TABLE "focus_sessions" (
    "user_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "focus_sessions_pkey" PRIMARY KEY ("user_id", "key")
);
CREATE INDEX "focus_sessions_user_id_day_idx" ON "focus_sessions"("user_id", "day");
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "page_visits" ADD COLUMN "count" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "users" ADD COLUMN "show_levels" BOOLEAN NOT NULL DEFAULT true;

-- Bearbeitete Seiten je Person und Stunde. pages.last_edited_at kennt nur die letzte Änderung.
CREATE TABLE "page_edits" (
    "user_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "hour" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "page_edits_pkey" PRIMARY KEY ("user_id", "page_id", "hour")
);
CREATE INDEX "page_edits_user_id_hour_idx" ON "page_edits"("user_id", "hour");
ALTER TABLE "page_edits" ADD CONSTRAINT "page_edits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ein Trigger statt Aufrufen an jeder Stelle, die Seiten ändert (Editor, Zeilen, API, Import)
CREATE FUNCTION jotion_page_edited() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO page_edits (user_id, page_id, hour)
  SELECT u.id, NEW.id, date_trunc('hour', NEW.last_edited_at)
    FROM users u WHERE u.id = NEW.last_edited_by_id
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER pages_edited_insert AFTER INSERT ON pages
  FOR EACH ROW WHEN (NEW.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW'))
  EXECUTE FUNCTION jotion_page_edited();
CREATE TRIGGER pages_edited_update AFTER UPDATE OF last_edited_at ON pages
  FOR EACH ROW WHEN (NEW.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW')
                     AND NEW.last_edited_at IS DISTINCT FROM OLD.last_edited_at)
  EXECUTE FUNCTION jotion_page_edited();

-- Vergangenheit, soweit bekannt: Anlegen, letzte Änderung und gespeicherte Versionen
INSERT INTO page_edits (user_id, page_id, hour)
SELECT u.id, e.page_id, date_trunc('hour', e.at)
  FROM (
    SELECT created_by_id AS user_id, id AS page_id, created_at AS at, kind FROM pages
    UNION ALL
    SELECT last_edited_by_id, id, last_edited_at, kind FROM pages
    UNION ALL
    SELECT s.created_by_id, s.page_id, s.created_at, p.kind
      FROM page_snapshots s JOIN pages p ON p.id = s.page_id
  ) e JOIN users u ON u.id = e.user_id
 WHERE e.kind IN ('PAGE', 'DATABASE', 'DATABASE_ROW')
ON CONFLICT DO NOTHING;
