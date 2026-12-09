-- Extend Talabe company directory for customer discovery.
ALTER TABLE companies DROP CONSTRAINT IF EXISTS companies_type_check;
ALTER TABLE companies ADD CONSTRAINT companies_type_check CHECK (type IN ('restaurant','cafe','supermarket','shop','building_materials','car_parts','mechanic','pharmacy','car_dealership','clothing','electronics','other'));
ALTER TABLE companies ADD COLUMN IF NOT EXISTS governorate_id text;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS locality_id uuid REFERENCES localities(id) ON DELETE SET NULL;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS latitude numeric(10,7);
ALTER TABLE companies ADD COLUMN IF NOT EXISTS longitude numeric(10,7);
ALTER TABLE companies ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS is_listed boolean NOT NULL DEFAULT true;
UPDATE companies c SET governorate_id=u.governorate_id, locality_id=u.locality_id FROM users u WHERE u.id=c.owner_id AND c.locality_id IS NULL;
CREATE INDEX IF NOT EXISTS companies_discovery_category_idx ON companies(type,is_listed,governorate_id,locality_id);
CREATE INDEX IF NOT EXISTS companies_discovery_location_idx ON companies(latitude,longitude) WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
