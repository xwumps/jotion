-- Bereich Schule: eigene Farben der Fächer im Stundenplan
ALTER TABLE "school_areas" ADD COLUMN "subject_colors" JSONB NOT NULL DEFAULT '{}';
