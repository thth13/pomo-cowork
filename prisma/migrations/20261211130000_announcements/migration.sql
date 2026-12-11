CREATE TABLE "announcements" (
    "id" TEXT PRIMARY KEY,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "announcement_receipts" (
    "announcementId" TEXT NOT NULL REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "action" TEXT NOT NULL,
    "guestKey" TEXT,
    "premiumUntil" TIMESTAMP(3),
    PRIMARY KEY ("userId", "announcementId")
);

INSERT INTO "announcements" ("id") VALUES ('stats-upgrade');
