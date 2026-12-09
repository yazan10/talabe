ALTER TABLE localities ADD COLUMN IF NOT EXISTS local_authority_code text;
ALTER TABLE localities ADD COLUMN IF NOT EXISTS local_authority_name_ar text;
ALTER TABLE localities ADD COLUMN IF NOT EXISTS local_authority_type text;
ALTER TABLE localities ADD COLUMN IF NOT EXISTS source_notes text;
CREATE TABLE IF NOT EXISTS locality_external_codes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 locality_id uuid NOT NULL REFERENCES localities(id) ON DELETE CASCADE,
 source_name text NOT NULL,
 source_version text NOT NULL,
 external_code text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source_name,source_version,external_code),
 UNIQUE(locality_id,source_name,source_version)
);
CREATE INDEX IF NOT EXISTS locality_external_codes_locality_idx ON locality_external_codes(locality_id);
CREATE INDEX IF NOT EXISTS locality_external_codes_lookup_idx ON locality_external_codes(source_name,source_version,external_code);