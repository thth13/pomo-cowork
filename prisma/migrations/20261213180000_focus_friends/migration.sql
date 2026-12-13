ALTER TYPE "NotificationType" ADD VALUE 'FOCUS_FRIEND';

CREATE TABLE "focus_friends" (
    "id" TEXT PRIMARY KEY,
    "senderId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "recipientId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "notifySender" BOOLEAN NOT NULL DEFAULT false,
    "notifyRecipient" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ("senderId" <> "recipientId")
);
CREATE UNIQUE INDEX "focus_friends_senderId_recipientId_key" ON "focus_friends"("senderId", "recipientId");
CREATE UNIQUE INDEX "focus_friends_unordered_key" ON "focus_friends"(LEAST("senderId", "recipientId"), GREATEST("senderId", "recipientId"));
CREATE INDEX "focus_friends_recipientId_idx" ON "focus_friends"("recipientId");

CREATE TABLE "focus_days" (
    "friendId" TEXT NOT NULL REFERENCES "focus_friends"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "day" DATE NOT NULL,
    "seconds" INTEGER NOT NULL,
    PRIMARY KEY ("friendId", "day")
);

CREATE TABLE "focus_sessions" (
    "id" TEXT PRIMARY KEY,
    "senderId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "recipientId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "joinId" TEXT,
    "minutes" INTEGER NOT NULL,
    "breaks" INTEGER NOT NULL,
    "rest" INTEGER NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'focus',
    "phaseIndex" INTEGER NOT NULL DEFAULT 1,
    "phaseStart" TIMESTAMP(3) NOT NULL,
    "phaseEnd" TIMESTAMP(3) NOT NULL,
    "focusedSeconds" INTEGER NOT NULL DEFAULT 0,
    "senderTask" TEXT,
    "recipientTask" TEXT,
    "senderHeart" TIMESTAMP(3),
    "recipientHeart" TIMESTAMP(3),
    "senderDone" BOOLEAN NOT NULL DEFAULT false,
    "recipientDone" BOOLEAN NOT NULL DEFAULT false,
    CHECK ("senderId" <> "recipientId")
);
CREATE INDEX "focus_sessions_senderId_status_idx" ON "focus_sessions"("senderId", "status");
CREATE INDEX "focus_sessions_recipientId_status_idx" ON "focus_sessions"("recipientId", "status");
