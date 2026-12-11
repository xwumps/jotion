-- 1.3.1: Sichtbarkeit einer Eigenschaft auf der Zeilenseite (show, hide_empty, hide)
ALTER TABLE "db_properties" ADD COLUMN "page_visibility" TEXT NOT NULL DEFAULT 'show';
