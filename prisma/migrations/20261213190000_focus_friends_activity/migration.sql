CREATE TABLE "focus_friends_activity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "partnerId" TEXT REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "focus_friends_activity_createdAt_id_idx" ON "focus_friends_activity"("createdAt", "id");
CREATE INDEX "focus_friends_activity_userId_idx" ON "focus_friends_activity"("userId");
CREATE INDEX "focus_friends_activity_partnerId_idx" ON "focus_friends_activity"("partnerId");
