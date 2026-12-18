-- Contadores do limite de tentativas por IP, compartilhados entre as instâncias da Lambda.
CREATE TABLE "throttler_hits" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "blocked_until" TIMESTAMP(3),

    CONSTRAINT "throttler_hits_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "throttler_hits_expires_at_idx" ON "throttler_hits"("expires_at");
