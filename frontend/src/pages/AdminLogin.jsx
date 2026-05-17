import React, { useState } from "react";
import { apiPost, setAuth } from "../api.js";

const ROLE_META = {
  admin: {
    label: "Admin",
    username: "admin",
    password: "Admin123!",
    note: "Acceptă, respinge, arhivează și șterge leaduri."
  },
  manager: {
    label: "Manager",
    username: "manager",
    password: "Manager123!",
    note: "Preia leaduri în lucru și le arhivează."
  }
};

export default function AdminLogin({ onLoggedIn }) {
  const [role, setRole] = useState("admin");
  const [username, setUsername] = useState(ROLE_META.admin.username);
  const [password, setPassword] = useState(ROLE_META.admin.password);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);

  function chooseRole(nextRole) {
    setRole(nextRole);
    setUsername(ROLE_META[nextRole].username);
    setPassword(ROLE_META[nextRole].password);
    setErr(null);
  }

  async function submit(event) {
    event.preventDefault();
    setErr(null);
    setLoading(true);

    try {
      const data = await apiPost("/api/auth/login", { username, password, role });
      setAuth(data);
      onLoggedIn?.(data);
    } catch (error) {
      setErr(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="sectionHeader">
        <span className="eyebrow">Login CRM</span>
        <h1>Autentificare în CRM</h1>
        <p className="sectionText">Selectează rolul și intră în contul tău.</p>
      </div>

      <div className="rolePicker">
        {Object.entries(ROLE_META).map(([key, meta]) => (
          <button
            type="button"
            key={key}
            className={`roleCard ${role === key ? "active" : ""}`}
            onClick={() => chooseRole(key)}
          >
            <strong>{meta.label}</strong>
            <p>{meta.note}</p>
          </button>
        ))}
      </div>

      {err && <div className="alert err">{err}</div>}

      <form onSubmit={submit} className="formGrid">
        <div>
          <div className="label">Rol</div>
          <input className="input" value={ROLE_META[role].label} readOnly />
        </div>

        <div>
          <div className="label">Utilizator</div>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>

        <div>
          <div className="label">Parolă</div>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        <div>
          <div className="label">Permisiuni</div>
          <input className="input" value={ROLE_META[role].note} readOnly />
        </div>

        <div className="footerActions">
          <button className="btn primary" disabled={loading} type="submit">
            {loading ? "Se autentifică..." : `Intră ca ${ROLE_META[role].label}`}
          </button>
          <span className="small">Conturile implicite se creează automat la prima pornire.</span>
        </div>
      </form>
    </div>
  );
}
