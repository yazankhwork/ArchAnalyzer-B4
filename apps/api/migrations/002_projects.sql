CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Names are unique per user, ignoring case. The index starts with user_id, so
-- it also serves the queries that list one user's projects.
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_user_id_name ON projects(user_id, LOWER(name));
