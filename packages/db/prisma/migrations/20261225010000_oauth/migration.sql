-- Programme, die sich über OAuth anmelden (Dynamic Client Registration), z. B. claude.ai
CREATE TABLE "oauth_clients" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "redirect_uris" TEXT[] NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

-- Ein Zugang über OAuth ist ein API-Token, dessen Zugriffs-Token regelmäßig wechselt
ALTER TABLE "api_tokens" ADD COLUMN "client_id" UUID;
ALTER TABLE "api_tokens" ADD COLUMN "refresh_hash" TEXT;
ALTER TABLE "api_tokens" ADD COLUMN "used_refresh_hashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "api_tokens" ADD COLUMN "refresh_expires_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "api_tokens_refresh_hash_key" ON "api_tokens"("refresh_hash");
CREATE INDEX "api_tokens_client_id_idx" ON "api_tokens"("client_id");

ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
