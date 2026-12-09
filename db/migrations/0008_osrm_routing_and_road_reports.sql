ALTER TABLE orders ADD COLUMN IF NOT EXISTS routing_provider text NOT NULL DEFAULT 'haversine';
ALTER TABLE dispatch_decisions ADD COLUMN IF NOT EXISTS route_distance_km numeric(10,3);
ALTER TABLE dispatch_decisions ADD COLUMN IF NOT EXISTS route_duration_seconds integer;
ALTER TABLE dispatch_decisions ADD COLUMN IF NOT EXISTS routing_provider text NOT NULL DEFAULT 'haversine';
CREATE INDEX IF NOT EXISTS dispatch_decisions_route_eta_idx ON dispatch_decisions(order_id, route_duration_seconds) WHERE route_duration_seconds IS NOT NULL;
CREATE TABLE IF NOT EXISTS road_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 report_type text NOT NULL CHECK (report_type IN ('closure','congestion','checkpoint','hazard')),
 severity smallint NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 3),
 latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
 longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
 description text,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '90 minutes',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS road_reports_active_geo_idx ON road_reports(status,expires_at,latitude,longitude);
