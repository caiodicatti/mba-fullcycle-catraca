CREATE TABLE tickets (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  buyer_email text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('web', 'api')),
  code text NOT NULL UNIQUE CHECK (char_length(code) = 8),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  card_last4 text NOT NULL,
  gateway_result text NOT NULL CHECK (gateway_result IN ('approved', 'declined')),
  gateway_respond_at timestamptz NOT NULL,
  checked_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_id_idx ON tickets (user_id, created_at);
CREATE INDEX tickets_pending_due_idx ON tickets (gateway_respond_at) WHERE status = 'pending';
