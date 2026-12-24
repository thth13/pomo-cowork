-- CreateTable
CREATE TABLE "apple_identities" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "refreshToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "apple_identities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "apple_identities_userId_idx" ON "apple_identities"("userId");

-- AddForeignKey
ALTER TABLE "apple_identities" ADD CONSTRAINT "apple_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
