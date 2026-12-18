CREATE TABLE "api_rate_limit_buckets" (
    "id" TEXT NOT NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "api_rate_limit_buckets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "api_rate_limit_buckets_windowStart_idx" ON "api_rate_limit_buckets"("windowStart");
