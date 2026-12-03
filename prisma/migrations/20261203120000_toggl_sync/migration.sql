ALTER TABLE "pomodoro_sessions" ADD COLUMN "originalStartedAt" TIMESTAMP(3);

CREATE TABLE "toggl_connections" (
  "userId" TEXT PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tokenCipher" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "workspaceName" TEXT NOT NULL
);

CREATE TABLE "toggl_exports" (
  "sessionId" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "toggl_connections"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
  "description" TEXT NOT NULL,
  "start" TIMESTAMP(3) NOT NULL,
  "seconds" INTEGER NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttempt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
  "togglProjectId" TEXT,
  "lastError" TEXT
);
CREATE INDEX "toggl_exports_nextAttempt_idx" ON "toggl_exports"("nextAttempt");
CREATE INDEX "toggl_exports_userId_idx" ON "toggl_exports"("userId");

CREATE TABLE "toggl_project_mappings" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "toggl_connections"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
  "workProjectId" TEXT REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "projectId" TEXT REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "togglProjectId" TEXT NOT NULL,
  CHECK (num_nonnulls("workProjectId", "projectId") = 1)
);
CREATE UNIQUE INDEX "toggl_project_mappings_workProjectId_key" ON "toggl_project_mappings"("workProjectId");
CREATE UNIQUE INDEX "toggl_project_mappings_projectId_key" ON "toggl_project_mappings"("projectId");
CREATE INDEX "toggl_project_mappings_userId_idx" ON "toggl_project_mappings"("userId");
