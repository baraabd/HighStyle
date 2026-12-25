CREATE TABLE IF NOT EXISTS ads (
 source text, external_id text, captured_at timestamptz, record jsonb NOT NULL,
 PRIMARY KEY(source, external_id, captured_at)
);
CREATE TABLE IF NOT EXISTS supplier_products (
 sku text, supplier text, warehouse text, supplier_sku text NOT NULL,
 available integer NOT NULL CHECK(available>=0), unit_cost integer NOT NULL CHECK(unit_cost>=0),
 shipping integer NOT NULL CHECK(shipping>=0), days integer NOT NULL CHECK(days BETWEEN 0 AND 5),
 approved boolean NOT NULL DEFAULT false, PRIMARY KEY(sku,supplier,warehouse)
);
CREATE TABLE IF NOT EXISTS fulfillments (
 dispatch_key text PRIMARY KEY, order_id text NOT NULL, supplier text NOT NULL,
 items jsonb NOT NULL, status text NOT NULL DEFAULT 'queued', tracking_number text,
 delivered_at timestamptz, UNIQUE(order_id,supplier)
);
CREATE TABLE IF NOT EXISTS nfc_profiles (
 slug text PRIMARY KEY, owner_hash text NOT NULL, content text NOT NULL DEFAULT '',
 locked boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS webhook_events (
 source text, event_id text, digest text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source,event_id)
);
CREATE TABLE IF NOT EXISTS jobs (
 id text PRIMARY KEY, kind text NOT NULL, payload jsonb NOT NULL, attempts integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'queued', due timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS reservations(id text PRIMARY KEY, sku text NOT NULL,count integer NOT NULL CHECK(count>0),buyer text NOT NULL,decision jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS prices (sku text PRIMARY KEY, price integer NOT NULL CHECK(price>=0), updated timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS preferences(customer text PRIMARY KEY,marketing boolean NOT NULL DEFAULT false,changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS checkout_orders(
 id text PRIMARY KEY, intent text UNIQUE NOT NULL, customer text NOT NULL,
 amount integer NOT NULL CHECK(amount>0), currency text NOT NULL, buyer text NOT NULL,
 lines jsonb NOT NULL, paid boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS reviews (
 order_id text REFERENCES checkout_orders(id), sku text, material text NOT NULL,
 size text NOT NULL, stars smallint NOT NULL CHECK(stars BETWEEN 1 AND 5),
 alt text NOT NULL, photo text NOT NULL, published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(order_id,sku)
);
CREATE TABLE IF NOT EXISTS issued_gifts(
 order_id text REFERENCES checkout_orders(id), sku text, unit integer CHECK(unit>0),
 slug text UNIQUE NOT NULL REFERENCES nfc_profiles(slug), PRIMARY KEY(order_id,sku,unit)
);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs(kind,due) WHERE status IN ('queued','failed','running');
CREATE INDEX IF NOT EXISTS reviews_published ON reviews(published_at DESC);
