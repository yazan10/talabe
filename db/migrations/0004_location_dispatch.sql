-- Country and locality identity for future multi-country expansion.
ALTER TABLE users ADD COLUMN IF NOT EXISTS country_code text NOT NULL DEFAULT 'PS';
ALTER TABLE users ADD COLUMN IF NOT EXISTS locality_name text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS country_code text NOT NULL DEFAULT 'PS';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS locality_name text;
CREATE INDEX IF NOT EXISTS users_location_match_idx ON users(country_code,governorate_id,region_id);
CREATE INDEX IF NOT EXISTS driver_dispatch_candidates_idx ON driver_profiles(is_online,license_verified,last_location_at,active_orders);
CREATE INDEX IF NOT EXISTS orders_country_locality_idx ON orders(country_code,governorate_id,region_id,status);
