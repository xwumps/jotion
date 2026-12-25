-- Bibliothek: Links, Bücher, Filme, Serien und Podcasts, persönlich je Nutzer und Workspace.
CREATE TABLE "library_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT,
    "title" TEXT NOT NULL,
    "author" TEXT,
    "description" TEXT,
    "image" TEXT,
    "site_name" TEXT,
    "favicon" TEXT,
    "status" TEXT NOT NULL DEFAULT 'later',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER,
    "rating" INTEGER,
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "note" TEXT NOT NULL DEFAULT '',
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "page_id" UUID,
    "finished_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_items_pkey" PRIMARY KEY ("id")
);
-- Derselbe Link liegt nur einmal in der Bibliothek (ohne Adresse beliebig oft)
CREATE UNIQUE INDEX "library_items_user_id_workspace_id_url_key" ON "library_items"("user_id", "workspace_id", "url");
CREATE INDEX "library_items_workspace_id_idx" ON "library_items"("workspace_id");
CREATE INDEX "library_items_page_id_idx" ON "library_items"("page_id");

-- Artikeltext getrennt, damit die Liste ihn nicht mitlädt
CREATE TABLE "library_articles" (
    "item_id" UUID NOT NULL,
    "blocks" JSONB NOT NULL,
    "words" INTEGER NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_articles_pkey" PRIMARY KEY ("item_id")
);

CREATE TABLE "library_highlights" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "block" INTEGER,
    "start" INTEGER NOT NULL DEFAULT 0,
    "end" INTEGER NOT NULL DEFAULT 0,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_highlights_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "library_highlights_item_id_idx" ON "library_highlights"("item_id");

-- Jahresziel: so viele Bücher sollen es werden
CREATE TABLE "library_goals" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,

    CONSTRAINT "library_goals_pkey" PRIMARY KEY ("user_id", "workspace_id", "year")
);
CREATE INDEX "library_goals_workspace_id_idx" ON "library_goals"("workspace_id");

ALTER TABLE "library_items" ADD CONSTRAINT "library_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "library_articles" ADD CONSTRAINT "library_articles_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_highlights" ADD CONSTRAINT "library_highlights_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_goals" ADD CONSTRAINT "library_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_goals" ADD CONSTRAINT "library_goals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
