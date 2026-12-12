ALTER TABLE "user_settings"
  ADD COLUMN "hideTimerStats" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "timerStatsBelow" BOOLEAN NOT NULL DEFAULT false;
