-- CreateTable
CREATE TABLE "support_replies" (
    "id" TEXT NOT NULL,
    "supportMessageId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "support_replies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "support_replies_supportMessageId_createdAt_idx" ON "support_replies"("supportMessageId", "createdAt");

-- AddForeignKey
ALTER TABLE "support_replies" ADD CONSTRAINT "support_replies_supportMessageId_fkey" FOREIGN KEY ("supportMessageId") REFERENCES "support_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

