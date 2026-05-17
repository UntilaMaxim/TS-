import { Router } from "express";
import { normalizePhone, pool } from "../db.js";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const statusSchema = z.enum(["Noua", "In procesare", "Acceptata", "Respinsa"]);
const listScopeSchema = z.enum(["all", "contacts", "mine", "tasks"]).catch("all");
const commentSchema = z.object({
  body: z.string().trim().min(1).max(2000)
});

const createSchema = z.object({
  firstName: z.string().trim().min(2),
  lastName: z.string().trim().min(2),
  phone: z.string().trim().min(6),
  email: z.string().email().optional().or(z.literal("")),
  country: z.string().trim().min(2),
  jobType: z.string().trim().min(2),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  source: z.string().trim().max(200).optional().or(z.literal(""))
});

function parseFilters(req) {
  return {
    q: String(req.query.q || ""),
    status: String(req.query.status || ""),
    country: String(req.query.country || ""),
    page: Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(String(req.query.limit || "50"), 10) || 50)),
    archived: String(req.query.archived || "false") === "true",
    scope: listScopeSchema.parse(req.query.scope || "all")
  };
}

function pushScopedFilters({ req, filters, where, params }) {
  if (filters.archived) where.push("r.archived_at IS NOT NULL");
  else where.push("r.archived_at IS NULL");

  if (req.user.role === "manager") {
    params.push(req.user.adminId);
    where.push(`r.assigned_manager_id = $${params.length}`);
  } else if (filters.scope === "contacts") {
    where.push("r.assigned_manager_id IS NULL");
  } else if (filters.scope === "mine") {
    params.push(req.user.adminId);
    where.push(`r.assigned_manager_id = $${params.length}`);
  }

  if (filters.scope === "tasks") {
    where.push("r.status = 'In procesare'");
  }

  if (filters.status) {
    params.push(filters.status);
    where.push(`r.status = $${params.length}`);
  }

  if (filters.country) {
    params.push(filters.country);
    where.push(`r.country = $${params.length}`);
  }

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const idx = params.length;
    where.push(`(
      p.first_name ILIKE $${idx} OR
      p.last_name ILIKE $${idx} OR
      p.phone ILIKE $${idx} OR
      COALESCE(p.email, '') ILIKE $${idx}
    )`);
  }
}

function requestSelect(whereSql, paramsLength) {
  return `
    SELECT
      r.id,
      r.country,
      r.job_type,
      r.message,
      r.source,
      r.status,
      r.created_at,
      r.updated_at,
      r.archived_at,
      r.assigned_at,
      r.assigned_manager_id,
      p.first_name,
      p.last_name,
      p.phone,
      p.phone_normalized,
      p.email,
      m.username AS manager_username
    FROM requests r
    JOIN persons p ON p.id = r.person_id
    LEFT JOIN admins m ON m.id = r.assigned_manager_id
    ${whereSql}
    ORDER BY r.created_at DESC
    LIMIT $${paramsLength + 1}
    OFFSET $${paramsLength + 2}
  `;
}

async function getDefaultManager(client = pool) {
  const { rows } = await client.query(
    `SELECT id, username
     FROM admins
     WHERE role = 'manager'
     ORDER BY id ASC
     LIMIT 1`
  );

  return rows[0] || null;
}

async function getRequestById(id, client = pool) {
  const { rows } = await client.query(
    `SELECT
       r.id,
       r.person_id,
       r.status,
       r.archived_at,
       r.assigned_manager_id,
       p.phone,
       p.phone_normalized,
       p.first_name,
       p.last_name
     FROM requests r
     JOIN persons p ON p.id = r.person_id
     WHERE r.id = $1`,
    [id]
  );

  return rows[0] || null;
}

function ensureManagerOwnsRequest(req, request) {
  return req.user.role === "manager" && request.assigned_manager_id !== req.user.adminId;
}

async function insertComment(client, { requestId, authorId = null, authorName = "Sistem", authorRole = "system", kind = "note", body }) {
  await client.query(
    `INSERT INTO request_comments(request_id, author_id, author_name, author_role, kind, body)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [requestId, authorId, authorName, authorRole, kind, body]
  );
}

async function loadRequestDetails(id) {
  const { rows } = await pool.query(
    `SELECT
       r.id,
       r.country,
       r.job_type,
       r.message,
       r.source,
       r.status,
       r.created_at,
       r.updated_at,
       r.archived_at,
       r.assigned_at,
       r.assigned_manager_id,
       p.first_name,
       p.last_name,
       p.phone,
       p.phone_normalized,
       p.email,
       m.username AS manager_username
     FROM requests r
     JOIN persons p ON p.id = r.person_id
     LEFT JOIN admins m ON m.id = r.assigned_manager_id
     WHERE r.id = $1`,
    [id]
  );

  return rows[0] || null;
}

async function loadRequestComments(id) {
  const { rows } = await pool.query(
    `SELECT
       id,
       author_name,
       author_role,
       kind,
       body,
       created_at
     FROM request_comments
     WHERE request_id = $1
     ORDER BY created_at ASC, id ASC`,
    [id]
  );

  return rows;
}

async function loadDuplicateInfo(phoneNormalized, requestId) {
  if (!phoneNormalized) {
    return { hasDuplicate: false, count: 0 };
  }

  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM requests r
     JOIN persons p ON p.id = r.person_id
     WHERE p.phone_normalized = $1
       AND r.id <> $2`,
    [phoneNormalized, requestId]
  );

  const count = rows[0]?.total || 0;
  return {
    hasDuplicate: count > 0,
    count
  };
}

router.post("/", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Date invalide.", details: parsed.error.issues });
  }

  const { firstName, lastName, phone, email, country, jobType, message, source } = parsed.data;
  const phoneNormalized = normalizePhone(phone);

  if (phoneNormalized.length < 6) {
    return res.status(400).json({ error: "Numărul de telefon nu este valid." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const duplicateResult = await client.query(
      `SELECT
         r.id,
         p.first_name,
         p.last_name
       FROM requests r
       JOIN persons p ON p.id = r.person_id
       WHERE p.phone_normalized = $1
       ORDER BY r.created_at ASC, r.id ASC
       LIMIT 1`,
      [phoneNormalized]
    );

    const originalRequest = duplicateResult.rows[0];

    if (originalRequest) {
      await insertComment(client, {
        requestId: originalRequest.id,
        kind: "duplicate",
        body: `S-a blocat o solicitare duplicat pentru telefonul ${phone}. Date primite: ${firstName} ${lastName}, țară ${country}, job ${jobType}${source ? `, sursă ${source}` : ""}.`
      });

      await client.query("COMMIT");
      return res.status(409).json({
        error: "Există deja o solicitare cu acest număr de telefon. Dublura a fost notată în CRM.",
        duplicateOf: originalRequest.id
      });
    }

    const personResult = await client.query(
      `INSERT INTO persons(first_name, last_name, phone, phone_normalized, email)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [firstName, lastName, phone, phoneNormalized, email || null]
    );

    const personId = personResult.rows[0].id;

    const requestResult = await client.query(
      `INSERT INTO requests(person_id, country, job_type, message, source)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, status, created_at`,
      [personId, country, jobType, message || null, source || null]
    );

    await client.query("COMMIT");
    return res.status(201).json({ ok: true, request: requestResult.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Eroare server.", details: String(error) });
  } finally {
    client.release();
  }
});

router.get("/summary", requireAuth, async (req, res) => {
  const params = [];
  const where = [];

  if (req.user.role === "manager") {
    params.push(req.user.adminId);
    where.push(`r.assigned_manager_id = $${params.length}`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const { rows } = await pool.query(
    `
      SELECT
        COUNT(*) FILTER (WHERE r.archived_at IS NULL)::int AS active_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NOT NULL)::int AS archived_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.status = 'Noua')::int AS new_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.status = 'In procesare')::int AS in_progress_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.status = 'Acceptata')::int AS accepted_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.status = 'Respinsa')::int AS rejected_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.assigned_manager_id IS NULL)::int AS contact_total,
        COUNT(*) FILTER (WHERE r.archived_at IS NULL AND r.assigned_manager_id IS NOT NULL)::int AS assigned_total
      FROM requests r
      ${whereSql}
    `,
    params
  );

  return res.json(rows[0] || {});
});

router.get("/", requireAuth, async (req, res) => {
  const filters = parseFilters(req);
  const offset = (filters.page - 1) * filters.limit;
  const where = [];
  const params = [];

  pushScopedFilters({ req, filters, where, params });

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const countQuery = `
    SELECT COUNT(*)::int AS total
    FROM requests r
    JOIN persons p ON p.id = r.person_id
    ${whereSql}
  `;
  const dataQuery = requestSelect(whereSql, params.length);

  const { rows: countRows } = await pool.query(countQuery, params);
  const { rows } = await pool.query(dataQuery, [...params, filters.limit, offset]);

  return res.json({
    page: filters.page,
    limit: filters.limit,
    total: countRows[0]?.total || 0,
    items: rows
  });
});

router.get("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "ID invalid." });

  const lead = await loadRequestDetails(id);
  if (!lead) {
    return res.status(404).json({ error: "Leadul nu a fost găsit." });
  }

  if (ensureManagerOwnsRequest(req, lead)) {
    return res.status(403).json({ error: "Nu ai acces la acest lead." });
  }

  const [comments, duplicateInfo] = await Promise.all([
    loadRequestComments(id),
    loadDuplicateInfo(lead.phone_normalized, id)
  ]);

  return res.json({
    lead,
    comments,
    duplicateInfo
  });
});

router.post("/:id/comments", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "ID invalid." });

  const parsed = commentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Comentariu invalid." });

  const request = await getRequestById(id);
  if (!request) {
    return res.status(404).json({ error: "Leadul nu a fost găsit." });
  }

  if (ensureManagerOwnsRequest(req, request)) {
    return res.status(403).json({ error: "Nu ai acces la acest lead." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await insertComment(client, {
      requestId: id,
      authorId: req.user.adminId,
      authorName: req.user.username,
      authorRole: req.user.role,
      kind: "note",
      body: parsed.data.body
    });

    await client.query(
      `UPDATE requests
       SET updated_at = NOW()
       WHERE id = $1`,
      [id]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      ok: true
    });
  } catch (error) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Comentariul nu a putut fi salvat.", details: String(error) });
  } finally {
    client.release();
  }
});

router.patch("/:id/status", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "ID invalid." });

  let bodyPayload = req.body;
  if (typeof bodyPayload === "string") {
    try {
      bodyPayload = JSON.parse(bodyPayload);
    } catch {
      bodyPayload = { status: bodyPayload };
    }
  }

  const parsedStatus = statusSchema.safeParse(String(bodyPayload?.status || "").trim());
  if (!parsedStatus.success) return res.status(400).json({ error: "Status invalid." });

  const status = parsedStatus.data;
  const request = await getRequestById(id);

  if (!request) {
    return res.status(404).json({ error: "Leadul nu a fost găsit." });
  }

  if (ensureManagerOwnsRequest(req, request)) {
    return res.status(403).json({ error: "Nu ai acces la acest lead." });
  }

  if (req.user.role === "manager" && status !== "In procesare") {
    return res.status(403).json({ error: "Managerul poate muta leadul doar în procesare." });
  }

  let assignedManagerId = request.assigned_manager_id;
  let assignedManagerUsername = null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (req.user.role === "admin" && status === "In procesare" && !assignedManagerId) {
      const manager = await getDefaultManager(client);

      if (!manager) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "Nu există niciun manager disponibil." });
      }

      assignedManagerId = manager.id;
      assignedManagerUsername = manager.username;
    }

    if (req.user.role === "manager" && !assignedManagerId) {
      assignedManagerId = req.user.adminId;
      assignedManagerUsername = req.user.username;
    }

    const { rows } = await client.query(
      `UPDATE requests
       SET
         status = $1,
         assigned_manager_id = COALESCE($2, assigned_manager_id),
         assigned_at = CASE
           WHEN $2 IS NOT NULL AND assigned_manager_id IS NULL THEN NOW()
           ELSE assigned_at
         END,
         updated_at = NOW()
       WHERE id = $3
       RETURNING id, status, updated_at, assigned_manager_id, assigned_at`,
      [status, assignedManagerId, id]
    );

    if (assignedManagerId && !request.assigned_manager_id && status === "In procesare") {
      const targetName = assignedManagerUsername || "manager";
      await insertComment(client, {
        requestId: id,
        authorId: req.user.adminId,
        authorName: req.user.username,
        authorRole: req.user.role,
        kind: "system",
        body: `Leadul a fost trimis în lucru către ${targetName}.`
      });
    }

    if (request.status !== status) {
      await insertComment(client, {
        requestId: id,
        authorId: req.user.adminId,
        authorName: req.user.username,
        authorRole: req.user.role,
        kind: "system",
        body: `Status schimbat din ${request.status} în ${status}.`
      });
    }

    await client.query("COMMIT");

    return res.json({
      ok: true,
      request: rows[0],
      assignedManagerUsername
    });
  } catch (error) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Statusul nu a putut fi actualizat.", details: String(error) });
  } finally {
    client.release();
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "ID invalid." });

  const request = await getRequestById(id);
  if (!request) {
    return res.status(404).json({ error: "Leadul nu a fost găsit sau este deja arhivat." });
  }

  if (ensureManagerOwnsRequest(req, request)) {
    return res.status(403).json({ error: "Nu ai acces la acest lead." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `UPDATE requests
       SET archived_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND archived_at IS NULL
       RETURNING id, archived_at`,
      [id]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Leadul nu a fost găsit sau este deja arhivat." });
    }

    await insertComment(client, {
      requestId: id,
      authorId: req.user.adminId,
      authorName: req.user.username,
      authorRole: req.user.role,
      kind: "system",
      body: "Leadul a fost arhivat."
    });

    await client.query("COMMIT");
    return res.json({ ok: true, request: rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Leadul nu a putut fi arhivat.", details: String(error) });
  } finally {
    client.release();
  }
});

router.delete("/:id/permanent", requireAuth, requireRole("admin"), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "ID invalid." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `SELECT id, person_id
       FROM requests
       WHERE id = $1`,
      [id]
    );

    if (rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Leadul nu a fost găsit." });
    }

    const request = rows[0];

    await client.query("DELETE FROM requests WHERE id = $1", [id]);
    await client.query(
      `DELETE FROM persons
       WHERE id = $1
         AND NOT EXISTS (
           SELECT 1 FROM requests WHERE person_id = $1
         )`,
      [request.person_id]
    );

    await client.query("COMMIT");
    return res.json({ ok: true, deletedId: id });
  } catch (error) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Eroare la ștergerea leadului.", details: String(error) });
  } finally {
    client.release();
  }
});

export default router;
