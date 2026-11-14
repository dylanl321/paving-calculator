-- Where each load went down, so spread rate can be checked stretch by stretch
-- and painted on the map (Quality lens). Feet along the job's road line from
-- its start, the same basis the GPS station service uses (station = ft / 100).
-- Both are optional: older loads and loads logged without a station stay NULL.
ALTER TABLE loads ADD COLUMN station_start_ft REAL;
ALTER TABLE loads ADD COLUMN station_end_ft REAL;

CREATE INDEX IF NOT EXISTS idx_loads_station ON loads(job_site_id, station_end_ft);
