import React, { useState } from "react";
import { apiPost } from "../api.js";

export default function PublicForm() {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    country: "",
    jobType: "",
    message: "",
    source: "Solicitare publică"
  });
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setMsg(null);
    setErr(null);

    if (!form.firstName || !form.lastName || !form.phone || !form.country || !form.jobType) {
      setErr("Completează toate câmpurile obligatorii.");
      return;
    }

    setLoading(true);
    try {
      await apiPost("/api/requests", form);
      setMsg("Solicitarea a fost trimisă. Vom reveni în cel mai scurt timp.");
      setForm({
        firstName: "",
        lastName: "",
        phone: "",
        email: "",
        country: "",
        jobType: "",
        message: "",
        source: "Solicitare publică"
      });
    } catch (error) {
      setErr(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="sectionHeader">
        <span className="eyebrow">Solicitare publică</span>
        <h1>Trimite solicitarea</h1>
        <p className="sectionText">
          Completează câmpurile de mai jos. Solicitarea intră imediat în CRM și în baza de date.
        </p>
      </div>

      {msg && <div className="alert ok">{msg}</div>}
      {err && <div className="alert err">{err}</div>}

      <form onSubmit={submit} className="formGrid">
        <div>
          <div className="label">Prenume *</div>
          <input className="input" value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} />
        </div>

        <div>
          <div className="label">Nume *</div>
          <input className="input" value={form.lastName} onChange={(e) => setField("lastName", e.target.value)} />
        </div>

        <div>
          <div className="label">Telefon *</div>
          <input className="input" value={form.phone} onChange={(e) => setField("phone", e.target.value)} />
        </div>

        <div>
          <div className="label">Email</div>
          <input className="input" value={form.email} onChange={(e) => setField("email", e.target.value)} />
        </div>

        <div>
          <div className="label">Țara dorită *</div>
          <input className="input" value={form.country} onChange={(e) => setField("country", e.target.value)} />
        </div>

        <div>
          <div className="label">Tip job *</div>
          <input className="input" value={form.jobType} onChange={(e) => setField("jobType", e.target.value)} />
        </div>

        <div className="fullRow">
          <div className="label">Mesaj</div>
          <textarea className="textarea" value={form.message} onChange={(e) => setField("message", e.target.value)} />
        </div>

        <div className="fullRow">
          <div className="label">Sursă</div>
          <input className="input" value={form.source} onChange={(e) => setField("source", e.target.value)} />
        </div>

        <div className="footerActions">
          <button className="btn primary" disabled={loading} type="submit">
            {loading ? "Se trimite..." : "Trimite"}
          </button>
          <span className="small">* câmp obligatoriu</span>
        </div>
      </form>
    </div>
  );
}
