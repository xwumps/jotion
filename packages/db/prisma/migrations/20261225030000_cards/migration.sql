-- Karteikarten: Tageslimit je Mitglied, Lernstand je Nutzer und Karte, Protokoll der Bewertungen
ALTER TABLE "workspace_members" ADD COLUMN "new_cards" INTEGER NOT NULL DEFAULT 20;

CREATE TABLE "card_states" (
    "user_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "block_id" TEXT NOT NULL,
    "reverse" BOOLEAN NOT NULL DEFAULT false,
    "due" TIMESTAMPTZ(3) NOT NULL,
    "last_review" TIMESTAMPTZ(3) NOT NULL,
    "fsrs" JSONB NOT NULL,

    CONSTRAINT "card_states_pkey" PRIMARY KEY ("user_id","page_id","block_id","reverse")
);

CREATE TABLE "card_reviews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "page_id" UUID,
    "block_id" TEXT NOT NULL,
    "reverse" BOOLEAN NOT NULL DEFAULT false,
    "rating" SMALLINT NOT NULL,
    "previous" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_reviews_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "card_states_page_id_idx" ON "card_states"("page_id");
CREATE INDEX "card_reviews_user_id_workspace_id_created_at_idx" ON "card_reviews"("user_id", "workspace_id", "created_at");
CREATE INDEX "card_reviews_page_id_idx" ON "card_reviews"("page_id");

ALTER TABLE "card_states" ADD CONSTRAINT "card_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "card_states" ADD CONSTRAINT "card_states_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "card_reviews" ADD CONSTRAINT "card_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "card_reviews" ADD CONSTRAINT "card_reviews_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "card_reviews" ADD CONSTRAINT "card_reviews_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Stapel eines Bereichs (Seiteneinstellung "deck")
CREATE INDEX "pages_deck_idx" ON "pages"("workspace_id") WHERE "settings"->>'deck' = 'true';
