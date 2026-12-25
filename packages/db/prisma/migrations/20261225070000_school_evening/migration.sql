-- Vorschau auf den nächsten Schultag: Stunde am Abend (NULL: aus) und der zuletzt bearbeitete Tag
ALTER TABLE "school_areas" ADD COLUMN "evening_hour" INTEGER,
                           ADD COLUMN "evening_day" DATE;
