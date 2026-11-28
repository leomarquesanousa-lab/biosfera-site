CREATE TABLE live_streams (
  id text PRIMARY KEY,
  name varchar(120) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('audio','video')),
  protocol text NOT NULL CHECK (protocol IN ('audio','hls','mp4','embed')),
  public_url text NOT NULL CHECK (public_url LIKE 'https://%'),
  position integer NOT NULL CHECK (position BETWEEN 0 AND 999),
  visible boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'audio') = (protocol = 'audio'))
);
