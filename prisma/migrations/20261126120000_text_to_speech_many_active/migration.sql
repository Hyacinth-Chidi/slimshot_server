-- Text to speech may have more than one provider on: each voice speaks through
-- its own. Speech to text keeps exactly one.
DROP INDEX "ProviderCredential_one_active";
CREATE UNIQUE INDEX "ProviderCredential_one_active" ON "ProviderCredential"("capability") WHERE "isActive" AND "capability" <> 'text_to_speech';
