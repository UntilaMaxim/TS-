import pg from "pg";
import bcrypt from "bcrypt";
import dotenv from "dotenv";

dotenv.config();

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

export function normalizePhone(phone) {
  return String(phone || "").replace(/\D+/g, "");
}

const bootstrapStatements = [
  `CREATE TABLE IF NOT EXISTS admins (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'manager',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS persons (
    id SERIAL PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone_normalized TEXT,
    email TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS requests (
    id SERIAL PRIMARY KEY,
    person_id INT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    country TEXT NOT NULL,
    job_type TEXT NOT NULL,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'Noua',
    source TEXT,
    assigned_manager_id INT REFERENCES admins(id) ON DELETE SET NULL,
    assigned_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    archived_at TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS request_comments (
    id SERIAL PRIMARY KEY,
    request_id INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    author_id INT REFERENCES admins(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT 'system',
    kind TEXT NOT NULL DEFAULT 'note',
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status)`,
  `CREATE INDEX IF NOT EXISTS idx_requests_country ON requests(country)`,
  `CREATE INDEX IF NOT EXISTS idx_requests_created_at ON requests(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_request_comments_request_id ON request_comments(request_id)`,
  `CREATE INDEX IF NOT EXISTS idx_request_comments_created_at ON request_comments(created_at)`
];

async function ensureRoleColumn() {
  await pool.query(`
    ALTER TABLE admins
    ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'manager'
  `);

  await pool.query(`
    UPDATE admins
    SET role = 'admin'
    WHERE role IS NULL OR role = ''
  `);
}

async function ensureRequestColumns() {
  await pool.query(`
    ALTER TABLE requests
    ADD COLUMN IF NOT EXISTS assigned_manager_id INT REFERENCES admins(id) ON DELETE SET NULL
  `);

  await pool.query(`
    ALTER TABLE requests
    ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_requests_assigned_manager_id
    ON requests(assigned_manager_id)
  `);
}

async function ensurePhoneNormalization() {
  await pool.query(`
    ALTER TABLE persons
    ADD COLUMN IF NOT EXISTS phone_normalized TEXT
  `);

  await pool.query(`
    UPDATE persons
    SET phone_normalized = REGEXP_REPLACE(phone, '[^0-9]+', '', 'g')
    WHERE phone_normalized IS NULL OR phone_normalized = ''
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_persons_phone_normalized
    ON persons(phone_normalized)
  `);
}

async function ensureCommentTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS request_comments (
      id SERIAL PRIMARY KEY,
      request_id INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      author_id INT REFERENCES admins(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'system',
      kind TEXT NOT NULL DEFAULT 'note',
      body TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    ALTER TABLE request_comments
    ADD COLUMN IF NOT EXISTS author_id INT REFERENCES admins(id) ON DELETE SET NULL
  `);

  await pool.query(`
    ALTER TABLE request_comments
    ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT 'Sistem'
  `);

  await pool.query(`
    ALTER TABLE request_comments
    ADD COLUMN IF NOT EXISTS author_role TEXT NOT NULL DEFAULT 'system'
  `);

  await pool.query(`
    ALTER TABLE request_comments
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'note'
  `);
}

async function seedDefaultUser({ username, password, role }) {
  const existing = await pool.query(
    "SELECT id FROM admins WHERE username = $1",
    [username]
  );

  if (existing.rows.length > 0) {
    await pool.query(
      "UPDATE admins SET role = $1 WHERE username = $2 AND role <> $1",
      [role, username]
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO admins(username, password_hash, role)
     VALUES ($1, $2, $3)`,
    [username, passwordHash, role]
  );
}

export async function initDb() {
  for (const statement of bootstrapStatements) {
    await pool.query(statement);
  }

  await ensureRoleColumn();
  await ensureRequestColumns();
  await ensurePhoneNormalization();
  await ensureCommentTable();

  const defaultUsers = [
    {
      username: process.env.DEFAULT_ADMIN_USERNAME || "admin",
      password: process.env.DEFAULT_ADMIN_PASSWORD || "Admin123!",
      role: "admin"
    },
    {
      username: process.env.DEFAULT_MANAGER_USERNAME || "manager",
      password: process.env.DEFAULT_MANAGER_PASSWORD || "Manager123!",
      role: "manager"
    }
  ];

  for (const user of defaultUsers) {
    await seedDefaultUser(user);
  }
}
