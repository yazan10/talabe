-- Talabe global geography catalogue and location-aware dispatch foundation.
-- Source for the initial Palestinian catalogue: PCBS GIS Localities_LIST2017 layer (West Bank region).
-- Locality rows are imported separately from the source CSV; never infer governorate membership.
CREATE TABLE IF NOT EXISTS countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO countries(code,name_ar,name_en,enabled)
VALUES ('PS','فلسطين','Palestine',true)
ON CONFLICT (code) DO UPDATE SET name_ar=EXCLUDED.name_ar,name_en=EXCLUDED.name_en,enabled=true;

CREATE TABLE IF NOT EXISTS governorates (
  id text PRIMARY KEY,
  country_code text NOT NULL REFERENCES countries(code),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  official_code text,
  sort_order smallint NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  source_name text NOT NULL DEFAULT 'PCBS',
  source_updated_at date,
  UNIQUE(country_code,name_ar)
);
INSERT INTO governorates(id,country_code,name_ar,name_en,sort_order,source_name,source_updated_at) VALUES
 ('jenin','PS','جنين','Jenin',1,'PCBS',DATE '2017-11-07'),
 ('tubas','PS','طوباس والأغوار الشمالية','Tubas & Northern Valleys',2,'PCBS',DATE '2017-11-07'),
 ('tulkarm','PS','طولكرم','Tulkarm',3,'PCBS',DATE '2017-11-07'),
 ('nablus','PS','نابلس','Nablus',4,'PCBS',DATE '2017-11-07'),
 ('qalqilya','PS','قلقيلية','Qalqilya',5,'PCBS',DATE '2017-11-07'),
 ('salfit','PS','سلفيت','Salfit',6,'PCBS',DATE '2017-11-07'),
 ('ramallah','PS','رام الله والبيرة','Ramallah & Al-Bireh',7,'PCBS',DATE '2017-11-07'),
 ('jericho','PS','أريحا والأغوار','Jericho & Al-Aghwar',8,'PCBS',DATE '2017-11-07'),
 ('jerusalem','PS','القدس','Jerusalem',9,'PCBS',DATE '2017-11-07'),
 ('bethlehem','PS','بيت لحم','Bethlehem',10,'PCBS',DATE '2017-11-07'),
 ('hebron','PS','الخليل','Hebron',11,'PCBS',DATE '2017-11-07')
ON CONFLICT (id) DO UPDATE SET country_code=EXCLUDED.country_code,name_ar=EXCLUDED.name_ar,name_en=EXCLUDED.name_en,sort_order=EXCLUDED.sort_order,active=true;
UPDATE governorates SET official_code=CASE id WHEN 'jenin' THEN '1101' WHEN 'tubas' THEN '1105' WHEN 'tulkarm' THEN '1110' WHEN 'nablus' THEN '1115' WHEN 'qalqilya' THEN '1120' WHEN 'salfit' THEN '1125' WHEN 'ramallah' THEN '1230' WHEN 'jericho' THEN '1235' WHEN 'jerusalem' THEN '1240' WHEN 'bethlehem' THEN '1345' WHEN 'hebron' THEN '1350' END,source_name='PCBS GIS Localities_LIST2017' WHERE id IN ('jenin','tubas','tulkarm','nablus','qalqilya','salfit','ramallah','jericho','jerusalem','bethlehem','hebron');

CREATE TABLE IF NOT EXISTS localities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL REFERENCES countries(code),
  governorate_id text NOT NULL REFERENCES governorates(id),
  official_code text,
  name_ar text NOT NULL,
  name_en text,
  locality_type text NOT NULL DEFAULT 'unknown'
    CHECK (locality_type IN ('city','town','village','camp','bedouin_community','other','unknown')),
  latitude numeric(10,7),
  longitude numeric(10,7),
  source_name text NOT NULL,
  source_version text NOT NULL,
  source_updated_at date,
  verified boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((latitude IS NULL AND longitude IS NULL) OR
         (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
CREATE UNIQUE INDEX IF NOT EXISTS localities_official_code_uq
  ON localities(country_code,official_code) WHERE official_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS localities_governorate_name_uq
  ON localities(country_code,governorate_id,name_ar);
CREATE INDEX IF NOT EXISTS localities_search_idx
  ON localities(country_code,governorate_id,lower(name_ar));
CREATE INDEX IF NOT EXISTS localities_active_idx
  ON localities(country_code,governorate_id,active);

CREATE TABLE IF NOT EXISTS locality_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  locality_id uuid NOT NULL REFERENCES localities(id) ON DELETE CASCADE,
  alias text NOT NULL,
  language_code text NOT NULL DEFAULT 'ar',
  UNIQUE(locality_id,alias)
);
CREATE INDEX IF NOT EXISTS locality_aliases_search_idx ON locality_aliases(lower(alias));

ALTER TABLE users ADD COLUMN IF NOT EXISTS locality_id uuid REFERENCES localities(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS locality_id uuid REFERENCES localities(id);
ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS preferred_locality_id uuid REFERENCES localities(id);

CREATE INDEX IF NOT EXISTS users_locality_idx ON users(country_code,governorate_id,locality_id);
CREATE INDEX IF NOT EXISTS orders_locality_dispatch_idx
  ON orders(country_code,governorate_id,locality_id,status,created_at)
  WHERE status='pending' AND driver_id IS NULL;
CREATE INDEX IF NOT EXISTS drivers_live_dispatch_idx
  ON driver_profiles(is_online,license_verified,last_location_at,active_orders)
  WHERE is_online=true AND license_verified=true;

CREATE TABLE IF NOT EXISTS dispatch_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rank smallint NOT NULL,
  score numeric(12,4) NOT NULL,
  distance_km numeric(10,3),
  factors jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id,driver_id),
  UNIQUE(order_id,rank)
);
CREATE INDEX IF NOT EXISTS dispatch_decisions_driver_idx ON dispatch_decisions(driver_id,created_at DESC);
