-- Existing D1 databases: apply once before deploying the Worker claim endpoints.
ALTER TABLE submissions ADD COLUMN claim_token TEXT;
ALTER TABLE submissions ADD COLUMN claim_until TEXT;
