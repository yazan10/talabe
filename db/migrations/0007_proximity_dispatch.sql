-- Live proximity-first dispatch with staged 3/5/10/20 km search.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_radius_km smallint;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_tier_km smallint;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_candidates_count integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_status text NOT NULL DEFAULT 'waiting'
  CHECK (dispatch_status IN ('waiting','offered','no_driver_within_20km','assigned'));
ALTER TABLE dispatch_decisions ADD COLUMN IF NOT EXISTS radius_km smallint;
CREATE INDEX IF NOT EXISTS dispatch_decisions_order_rank_idx
  ON dispatch_decisions(order_id,rank,distance_km);
CREATE INDEX IF NOT EXISTS driver_profiles_live_coordinates_idx
  ON driver_profiles(last_location_at,current_lat,current_lng)
  WHERE is_online=true AND license_verified=true AND current_lat IS NOT NULL AND current_lng IS NOT NULL;
