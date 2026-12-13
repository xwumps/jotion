-- 1.3.6: Konten löschen (anonymisiert) und Server-Einladungslinks
ALTER TABLE "users" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);

CREATE TABLE "server_invites" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "server_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "server_invites_token_hash_key" ON "server_invites"("token_hash");
