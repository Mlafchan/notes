CREATE TABLE IF NOT EXISTS notes (
 id serial PRIMARY KEY,
 title varchar(120) NOT NULL,
 body jsonb NOT NULL CHECK (body->>'type' = 'doc'),
 pinned boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
