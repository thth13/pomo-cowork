CREATE INDEX "chat_messages_userId_type_createdAt_idx"
    ON "chat_messages"("userId", "type", "createdAt");
