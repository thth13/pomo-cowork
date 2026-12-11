CREATE TABLE "page_visits" (
    "id" UUID NOT NULL PRIMARY KEY,
    "pagePath" VARCHAR(500) NOT NULL,
    "userId" TEXT REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "visitorId" VARCHAR(80),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (num_nonnulls("userId", "visitorId") = 1)
);
CREATE INDEX "page_visits_createdAt_id_idx" ON "page_visits"("createdAt", "id");
CREATE INDEX "page_visits_userId_idx" ON "page_visits"("userId");

CREATE TABLE "workspace_tool_visits" (
    "id" UUID NOT NULL PRIMARY KEY,
    "tool" VARCHAR(24) NOT NULL,
    "pagePath" VARCHAR(500) NOT NULL,
    "userId" TEXT REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "visitorId" VARCHAR(80),
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (num_nonnulls("userId", "visitorId") = 1)
);
CREATE INDEX "workspace_tool_visits_openedAt_id_idx" ON "workspace_tool_visits"("openedAt", "id");
CREATE INDEX "workspace_tool_visits_closedAt_id_idx" ON "workspace_tool_visits"("closedAt", "id");
CREATE INDEX "workspace_tool_visits_closedAt_lastSeenAt_idx" ON "workspace_tool_visits"("closedAt", "lastSeenAt");
CREATE INDEX "workspace_tool_visits_tool_openedAt_idx" ON "workspace_tool_visits"("tool", "openedAt");
CREATE INDEX "workspace_tool_visits_tool_closedAt_idx" ON "workspace_tool_visits"("tool", "closedAt");
CREATE INDEX "workspace_tool_visits_userId_idx" ON "workspace_tool_visits"("userId");
