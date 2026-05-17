import React, { useEffect, useMemo, useState } from "react";
import { apiDelete, apiGet, apiPatch, apiPost } from "../api.js";

const STATUS_META = {
  Noua: { label: "Nouă", column: "Noi", badge: "blue" },
  "In procesare": { label: "În procesare", column: "În lucru", badge: "warn" },
  Acceptata: { label: "Acceptată", column: "Acceptate", badge: "ok" },
  Respinsa: { label: "Respinsă", column: "Respinse", badge: "err" }
};

const BOARD_COLUMNS = [
  { key: "Noua", title: STATUS_META.Noua.column },
  { key: "In procesare", title: STATUS_META["In procesare"].column },
  { key: "Acceptata", title: STATUS_META.Acceptata.column },
  { key: "Respinsa", title: STATUS_META.Respinsa.column }
];

const SECTION_META = {
  admin: {
    workspace: {
      eyebrow: "Masa de lucru",
      title: "Panoul administratorului",
      subtitle: "Vezi solicitările noi, leadurile distribuite și deschizi rapid orice lead."
    },
    contacts: {
      eyebrow: "Contacts",
      title: "Solicitări noi",
      subtitle: "Aici apar toate solicitările venite din formularul public înainte să fie trimise managerului."
    },
    leads: {
      eyebrow: "Leads",
      title: "Toate leadurile",
      subtitle: "Adminul vede toate leadurile și poate controla întregul pipeline."
    },
    analytics: {
      eyebrow: "Analitică",
      title: "Indicatori CRM",
      subtitle: "Rezumat rapid pentru contacts, leaduri active, arhivate și statusuri."
    }
  },
  manager: {
    workspace: {
      eyebrow: "Masa de lucru",
      title: "Panoul managerului",
      subtitle: "Vezi leadurile atribuite ție și intri rapid în fiecare lead pentru lucru."
    },
    leads: {
      eyebrow: "Leads",
      title: "Leadurile mele",
      subtitle: "Aici vezi doar leadurile tale și poți lăsa comentarii pe fiecare."
    },
    tasks: {
      eyebrow: "Tasks",
      title: "Taskurile mele",
      subtitle: "Leadurile în procesare pe care trebuie să le urmărești acum."
    }
  }
};

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("ro-RO");
}

function statusLabel(status) {
  return STATUS_META[status]?.label || status;
}

function badgeClass(status) {
  return `badge ${STATUS_META[status]?.badge || "blue"}`;
}

function sectionScope(role, section) {
  if (role === "manager") {
    if (section === "tasks") return "tasks";
    return "mine";
  }

  if (section === "contacts") return "contacts";
  return "all";
}

function SummaryCard({ label, value, tone = "" }) {
  return (
    <div className={`summaryCard ${tone}`.trim()}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function LeadMiniRow({ item, selected, actions, onOpen }) {
  function onKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(item.id);
    }
  }

  return (
    <div
      className={`leadMiniRow ${selected ? "active" : ""}`}
      onClick={() => onOpen(item.id)}
      onKeyDown={onKeyDown}
      role="button"
      tabIndex={0}
    >
      <div className="leadMiniBody">
        <div className="leadMiniName">{item.first_name} {item.last_name}</div>
        <a
          className="leadMiniPhone"
          href={`tel:${item.phone}`}
          onClick={(event) => event.stopPropagation()}
        >
          {item.phone}
        </a>
      </div>

      <div className="leadMiniActions">
        {actions}
      </div>
    </div>
  );
}

function DetailField({ label, value }) {
  return (
    <div className="detailField">
      <span>{label}</span>
      <strong>{value || "-"}</strong>
    </div>
  );
}

function CommentItem({ comment }) {
  const roleLabel = comment.author_role === "system"
    ? "Sistem"
    : comment.author_role === "admin"
      ? "Admin"
      : "Manager";

  return (
    <article className={`commentItem ${comment.kind === "duplicate" ? "duplicate" : ""}`}>
      <div className="commentMeta">
        <div className="commentMetaLeft">
          <strong>{comment.author_name}</strong>
          <span className="commentRole">{roleLabel}</span>
        </div>
        <span className="commentDate">{formatDate(comment.created_at)}</span>
      </div>
      <p>{comment.body}</p>
    </article>
  );
}

export default function AdminDashboard({ user, section, onSectionChange }) {
  const isAdmin = user?.role === "admin";
  const meta = SECTION_META[user?.role]?.[section] || SECTION_META[user?.role]?.workspace;
  const currentScope = useMemo(() => sectionScope(user?.role, section), [user?.role, section]);

  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [err, setErr] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [commentSaving, setCommentSaving] = useState(false);

  async function loadSummary() {
    try {
      const data = await apiGet("/api/requests/summary", true);
      setSummary(data);
    } catch (error) {
      setErr(error.message);
    }
  }

  async function load() {
    setErr(null);
    setLoading(true);

    try {
      const params = new URLSearchParams();
      params.set("scope", currentScope);
      params.set("limit", section === "workspace" ? "12" : "100");

      if (section === "leads") {
        params.set("archived", archived ? "true" : "false");
      } else {
        params.set("archived", "false");
      }

      if (section === "contacts" || section === "leads" || section === "tasks") {
        if (q) params.set("q", q);
        if (country) params.set("country", country);
        if (status) params.set("status", status);
      }

      const data = await apiGet(`/api/requests?${params.toString()}`, true);
      setItems(data.items || []);
    } catch (error) {
      setErr(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(id) {
    if (!id) {
      setDetail(null);
      return;
    }

    setDetailLoading(true);
    try {
      const data = await apiGet(`/api/requests/${id}`, true);
      setDetail(data);
    } catch (error) {
      setDetail(null);
      setErr(error.message);
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, [user?.role]);

  useEffect(() => {
    setNotice(null);
    load();
  }, [currentScope, section, archived, user?.role]);

  useEffect(() => {
    if (!items.length) {
      setSelectedId(null);
      setDetail(null);
      return;
    }

    if (!items.some((item) => item.id === selectedId)) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId]);

  useEffect(() => {
    setCommentText("");
    loadDetail(selectedId);
  }, [selectedId]);

  async function refreshAfterAction({ message, clearSelection = false } = {}) {
    if (message) setNotice(message);
    await Promise.all([load(), loadSummary()]);
    if (clearSelection) {
      setSelectedId(null);
      setDetail(null);
      return;
    }

    if (selectedId) {
      await loadDetail(selectedId);
    }
  }

  async function markInProgress(item) {
    setErr(null);
    setNotice(null);

    try {
      const data = await apiPatch(`/api/requests/${item.id}/status`, { status: "In procesare" }, true);
      if (isAdmin) {
        const managerName = data.assignedManagerUsername || item.manager_username || "manager";
        await refreshAfterAction({ message: `Leadul a fost trimis în lucru și apare acum la ${managerName}.` });
      } else {
        await refreshAfterAction({ message: "Leadul a fost preluat în procesare." });
      }
    } catch (error) {
      setErr(error.message);
    }
  }

  async function markAccepted(item) {
    setErr(null);
    setNotice(null);

    try {
      await apiPatch(`/api/requests/${item.id}/status`, { status: "Acceptata" }, true);
      await refreshAfterAction({ message: "Leadul a fost acceptat." });
    } catch (error) {
      setErr(error.message);
    }
  }

  async function markRejected(item) {
    setErr(null);
    setNotice(null);

    try {
      await apiPatch(`/api/requests/${item.id}/status`, { status: "Respinsa" }, true);
      await refreshAfterAction({ message: "Leadul a fost respins." });
    } catch (error) {
      setErr(error.message);
    }
  }

  async function archiveLead(item) {
    if (!window.confirm("Arhivezi leadul selectat?")) return;

    setErr(null);
    setNotice(null);

    try {
      await apiDelete(`/api/requests/${item.id}`, true);
      await refreshAfterAction({
        message: "Leadul a fost arhivat.",
        clearSelection: selectedId === item.id
      });
    } catch (error) {
      setErr(error.message);
    }
  }

  async function deleteLead(item) {
    if (!window.confirm("Ștergi definitiv leadul? Acțiunea nu se poate anula.")) return;

    setErr(null);
    setNotice(null);

    try {
      await apiDelete(`/api/requests/${item.id}/permanent`, true);
      await refreshAfterAction({
        message: "Leadul a fost șters definitiv.",
        clearSelection: selectedId === item.id
      });
    } catch (error) {
      setErr(error.message);
    }
  }

  async function saveComment(event) {
    event.preventDefault();
    if (!selectedId || !commentText.trim()) return;

    setErr(null);
    setNotice(null);
    setCommentSaving(true);

    try {
      await apiPost(`/api/requests/${selectedId}/comments`, { body: commentText.trim() }, true);
      setCommentText("");
      await loadDetail(selectedId);
      setNotice("Comentariul a fost salvat.");
    } catch (error) {
      setErr(error.message);
    } finally {
      setCommentSaving(false);
    }
  }

  function quickActions(item) {
    const actions = [
      <button
        key="open"
        className="btn smallBtn"
        onClick={(event) => {
          event.stopPropagation();
          setSelectedId(item.id);
        }}
      >
        Deschide
      </button>
    ];

    if (!item.archived_at && item.status !== "In procesare") {
      actions.push(
        <button
          key="progress"
          className="btn primary smallBtn"
          onClick={(event) => {
            event.stopPropagation();
            markInProgress(item);
          }}
        >
          Preia
        </button>
      );
    }

    return actions;
  }

  function detailActions(item) {
    const actions = [];

    if (isAdmin) {
      if (!item.archived_at && item.status !== "In procesare") {
        actions.push(
          <button key="progress" className="btn" onClick={() => markInProgress(item)}>În procesare</button>
        );
      }

      if (!item.archived_at && item.status !== "Acceptata") {
        actions.push(
          <button key="accept" className="btn" onClick={() => markAccepted(item)}>Acceptă</button>
        );
      }

      if (!item.archived_at && item.status !== "Respinsa") {
        actions.push(
          <button key="reject" className="btn" onClick={() => markRejected(item)}>Respinge</button>
        );
      }

      if (!item.archived_at) {
        actions.push(
          <button key="archive" className="btn danger" onClick={() => archiveLead(item)}>Arhivează</button>
        );
      }

      actions.push(
        <button key="delete" className="btn danger" onClick={() => deleteLead(item)}>Șterge definitiv</button>
      );

      return actions;
    }

    if (!item.archived_at && item.status !== "In procesare") {
      actions.push(
        <button key="progress" className="btn" onClick={() => markInProgress(item)}>În procesare</button>
      );
    }

    if (!item.archived_at) {
      actions.push(
        <button key="archive" className="btn danger" onClick={() => archiveLead(item)}>Arhivează</button>
      );
    }

    return actions;
  }

  function renderLeadRows(rows, emptyMessage) {
    if (!rows.length) {
      return <div className="emptyState">{emptyMessage}</div>;
    }

    return (
      <div className="leadMiniList">
        {rows.map((item) => (
          <LeadMiniRow
            key={item.id}
            item={item}
            selected={selectedId === item.id}
            onOpen={setSelectedId}
            actions={quickActions(item)}
          />
        ))}
      </div>
    );
  }

  function renderLeadInspector() {
    if (!selectedId) {
      return <div className="emptyState">Selectează un lead ca să vezi toate detaliile și comentariile.</div>;
    }

    if (detailLoading) {
      return <div className="emptyState">Se încarcă leadul selectat...</div>;
    }

    if (!detail?.lead) {
      return <div className="emptyState">Leadul selectat nu a putut fi încărcat.</div>;
    }

    const lead = detail.lead;
    const comments = detail.comments || [];
    const duplicateSignals = comments.filter((comment) => comment.kind === "duplicate");
    const hasDuplicateAlert = detail.duplicateInfo?.hasDuplicate || duplicateSignals.length > 0;

    return (
      <div className="leadInspector">
        <section className="detailPanel">
          <div className="detailPanelHead">
            <div>
              <span className="eyebrow">Lead deschis</span>
              <h3>{lead.first_name} {lead.last_name}</h3>
            </div>
            <span className={badgeClass(lead.status)}>{statusLabel(lead.status)}</span>
          </div>

          <a className="phoneHero" href={`tel:${lead.phone}`}>{lead.phone}</a>

          <div className="detailGrid">
            <DetailField label="Prenume" value={lead.first_name} />
            <DetailField label="Nume" value={lead.last_name} />
            <DetailField label="Email" value={lead.email || "-"} />
            <DetailField label="Țară" value={lead.country} />
            <DetailField label="Tip job" value={lead.job_type} />
            <DetailField label="Sursă" value={lead.source || "-"} />
            <DetailField label="Manager" value={lead.manager_username || (lead.assigned_manager_id ? "Atribuit" : "Neatribuit")} />
            <DetailField label="Creat" value={formatDate(lead.created_at)} />
            <DetailField label="Actualizat" value={formatDate(lead.updated_at)} />
            <DetailField label="Arhivat" value={lead.archived_at ? formatDate(lead.archived_at) : "-"} />
          </div>

          <div className="detailMessageBox">
            <span>Mesaj</span>
            <p>{lead.message || "Nu există mesaj suplimentar pentru acest lead."}</p>
          </div>

          <div className="detailActionGrid">
            {detailActions(lead)}
          </div>
        </section>

        <section className="commentsPanel">
          <div className="commentsHead">
            <div>
              <span className="eyebrow">Comentarii</span>
              <h3>Istoric lead</h3>
            </div>
          </div>

          {hasDuplicateAlert ? (
            <div className="duplicateAlert">
              {detail.duplicateInfo?.hasDuplicate
                ? `Acest lead este marcat ca dublură. În CRM există încă ${detail.duplicateInfo.count} lead${detail.duplicateInfo.count === 1 ? "" : "uri"} cu același număr de telefon.`
                : "Acest lead are semnal de dublură. O solicitare nouă cu același număr a fost blocată și notată în comentarii."}
            </div>
          ) : null}

          <div className="commentsList">
            {comments.length ? comments.map((comment) => (
              <CommentItem key={comment.id} comment={comment} />
            )) : (
              <div className="emptyState">Nu există comentarii pe acest lead încă.</div>
            )}
          </div>

          <form className="commentForm" onSubmit={saveComment}>
            <div className="label">Comentariu nou</div>
            <textarea
              className="textarea commentTextarea"
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder="Scrie aici ce s-a discutat cu clientul, pașii următori sau observațiile tale."
            />
            <div className="footerActions">
              <button className="btn primary" disabled={commentSaving} type="submit">
                {commentSaving ? "Se salvează..." : "Adaugă comentariu"}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  function renderWorkspace() {
    const contactsPreview = items.filter((item) => !item.assigned_manager_id).slice(0, 6);
    const assignedPreview = items.filter((item) => item.assigned_manager_id).slice(0, 6);
    const managerTasks = items.filter((item) => item.status === "In procesare").slice(0, 6);

    if (isAdmin) {
      return (
        <>
          <div className="summaryStrip">
            <SummaryCard label="Contacts noi" value={summary?.contact_total ?? 0} />
            <SummaryCard label="Leaduri distribuite" value={summary?.assigned_total ?? 0} />
            <SummaryCard label="În procesare" value={summary?.in_progress_total ?? 0} />
            <SummaryCard label="Arhivate" value={summary?.archived_total ?? 0} />
          </div>

          <div className="workspaceGrid">
            <section className="sectionCard">
              <div className="sectionCardHead">
                <div>
                  <h3>Contacts noi</h3>
                  <p>Solicitările care au intrat în CRM și așteaptă distribuirea către manager.</p>
                </div>
                <button className="btn" onClick={() => onSectionChange("contacts")}>Deschide Contacts</button>
              </div>
              {renderLeadRows(contactsPreview, "Nu există contacts noi.")}
            </section>

            <section className="sectionCard">
              <div className="sectionCardHead">
                <div>
                  <h3>Leaduri distribuite</h3>
                  <p>Leadurile deja preluate și repartizate mai departe în lucru.</p>
                </div>
                <button className="btn" onClick={() => onSectionChange("leads")}>Deschide Leads</button>
              </div>
              {renderLeadRows(assignedPreview, "Nu există leaduri distribuite încă.")}
            </section>
          </div>

          <div className="inspectorWrap">
            {renderLeadInspector()}
          </div>
        </>
      );
    }

    return (
      <>
        <div className="summaryStrip">
          <SummaryCard label="Leadurile mele" value={summary?.active_total ?? 0} />
          <SummaryCard label="În procesare" value={summary?.in_progress_total ?? 0} />
          <SummaryCard label="Acceptate" value={summary?.accepted_total ?? 0} />
          <SummaryCard label="Respinse" value={summary?.rejected_total ?? 0} />
        </div>

        <div className="workspaceGrid">
          <section className="sectionCard">
            <div className="sectionCardHead">
              <div>
                <h3>Leaduri primite</h3>
                <p>Leadurile atribuite de administrator și pregătite pentru lucru.</p>
              </div>
              <button className="btn" onClick={() => onSectionChange("leads")}>Deschide Leads</button>
            </div>
            {renderLeadRows(items.slice(0, 6), "Nu ai leaduri atribuite momentan.")}
          </section>

          <section className="sectionCard">
            <div className="sectionCardHead">
              <div>
                <h3>Tasks active</h3>
                <p>Leadurile aflate deja în procesare și care cer follow-up.</p>
              </div>
              <button className="btn" onClick={() => onSectionChange("tasks")}>Deschide Tasks</button>
            </div>
            {renderLeadRows(managerTasks, "Nu există taskuri active momentan.")}
          </section>
        </div>

        <div className="inspectorWrap">
          {renderLeadInspector()}
        </div>
      </>
    );
  }

  function renderContacts() {
    return (
      <>
        <div className="toolbar">
          <div className="toolbarGroup">
            <input
              className="input"
              placeholder="Caută după nume, telefon sau email"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <input
              className="input"
              placeholder="Filtru țară"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
            />
            <select className="select" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Toate statusurile</option>
              <option value="Noua">Nouă</option>
              <option value="Acceptata">Acceptată</option>
              <option value="Respinsa">Respinsă</option>
            </select>
          </div>

          <div className="toolbarActions">
            <button className="btn primary" onClick={load}>{loading ? "Se încarcă..." : "Aplică filtre"}</button>
          </div>
        </div>

        <div className="leadWorkspace">
          <section className="sectionCard leadListPanel">
            <div className="sectionCardHead simple">
              <div>
                <h3>Lista contacts</h3>
                <p>În listă vezi doar numele, telefonul și intrarea în lead.</p>
              </div>
            </div>
            {renderLeadRows(items, "Nu există solicitări noi în Contacts.")}
          </section>

          <div className="inspectorWrap">
            {renderLeadInspector()}
          </div>
        </div>
      </>
    );
  }

  function renderLeads() {
    const grouped = new Map(BOARD_COLUMNS.map((column) => [column.key, []]));
    for (const item of items) {
      const groupKey = grouped.has(item.status) ? item.status : "Noua";
      grouped.get(groupKey).push(item);
    }

    return (
      <>
        <div className="toolbar">
          <div className="toolbarGroup">
            <input
              className="input"
              placeholder="Caută după nume, telefon sau email"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <input
              className="input"
              placeholder="Filtru țară"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
            />
            <select className="select" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Toate statusurile</option>
              <option value="Noua">Nouă</option>
              <option value="In procesare">În procesare</option>
              <option value="Acceptata">Acceptată</option>
              <option value="Respinsa">Respinsă</option>
            </select>
          </div>

          <div className="toolbarActions">
            <button className="btn" onClick={() => setArchived((value) => !value)}>
              {archived ? "Vezi active" : "Vezi arhivate"}
            </button>
            <button className="btn primary" onClick={load}>{loading ? "Se încarcă..." : "Aplică filtre"}</button>
          </div>
        </div>

        <div className="leadWorkspace">
          <section className="sectionCard boardPanel">
            <div className="boardCompact">
              {BOARD_COLUMNS.map((column) => (
                <div className="columnCompact" key={column.key}>
                  <div className="colHead">
                    <b>{column.title}</b>
                    <span className="count">{(grouped.get(column.key) || []).length}</span>
                  </div>

                  {(grouped.get(column.key) || []).length ? (
                    <div className="leadMiniList">
                      {(grouped.get(column.key) || []).map((item) => (
                        <LeadMiniRow
                          key={item.id}
                          item={item}
                          selected={selectedId === item.id}
                          onOpen={setSelectedId}
                          actions={quickActions(item)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="emptyState">Nu există leaduri în această coloană.</div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <div className="inspectorWrap">
            {renderLeadInspector()}
          </div>
        </div>
      </>
    );
  }

  function renderAnalytics() {
    return (
      <>
        <div className="summaryStrip wide">
          <SummaryCard label="Contacts noi" value={summary?.contact_total ?? 0} />
          <SummaryCard label="Leaduri active" value={summary?.active_total ?? 0} />
          <SummaryCard label="Leaduri arhivate" value={summary?.archived_total ?? 0} />
          <SummaryCard label="În procesare" value={summary?.in_progress_total ?? 0} />
          <SummaryCard label="Acceptate" value={summary?.accepted_total ?? 0} />
          <SummaryCard label="Respinse" value={summary?.rejected_total ?? 0} />
        </div>

        <div className="analyticsGrid">
          <section className="sectionCard">
            <div className="sectionCardHead simple">
              <div>
                <h3>Flux de lucru</h3>
                <p>Cum se mișcă solicitările prin CRM în acest moment.</p>
              </div>
            </div>

            <div className="funnelList">
              <div className="funnelRow">
                <span>Contacts noi</span>
                <strong>{summary?.contact_total ?? 0}</strong>
              </div>
              <div className="funnelRow">
                <span>Leaduri distribuite</span>
                <strong>{summary?.assigned_total ?? 0}</strong>
              </div>
              <div className="funnelRow">
                <span>Leaduri în procesare</span>
                <strong>{summary?.in_progress_total ?? 0}</strong>
              </div>
              <div className="funnelRow">
                <span>Leaduri arhivate</span>
                <strong>{summary?.archived_total ?? 0}</strong>
              </div>
            </div>
          </section>

          <section className="sectionCard">
            <div className="sectionCardHead simple">
              <div>
                <h3>Statusuri finale</h3>
                <p>Distribuția leadurilor decise până acum de administrator.</p>
              </div>
            </div>

            <div className="funnelList">
              <div className="funnelRow">
                <span>Acceptate</span>
                <strong>{summary?.accepted_total ?? 0}</strong>
              </div>
              <div className="funnelRow">
                <span>Respinse</span>
                <strong>{summary?.rejected_total ?? 0}</strong>
              </div>
            </div>
          </section>
        </div>
      </>
    );
  }

  function renderTasks() {
    return (
      <>
        <div className="toolbar">
          <div className="toolbarGroup">
            <input
              className="input"
              placeholder="Caută task după lead"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <input
              className="input"
              placeholder="Filtru țară"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
            />
          </div>

          <div className="toolbarActions">
            <button className="btn primary" onClick={load}>{loading ? "Se încarcă..." : "Aplică filtre"}</button>
          </div>
        </div>

        <div className="leadWorkspace">
          <section className="sectionCard leadListPanel">
            <div className="sectionCardHead simple">
              <div>
                <h3>Taskuri active</h3>
                <p>Leaduri în procesare pe care trebuie să le urmărești mai departe.</p>
              </div>
            </div>
            {renderLeadRows(items, "Nu există taskuri active pentru leadurile tale.")}
          </section>

          <div className="inspectorWrap">
            {renderLeadInspector()}
          </div>
        </div>
      </>
    );
  }

  return (
    <div>
      <div className="dashboardHeader">
        <div>
          <span className="eyebrow">{meta.eyebrow}</span>
          <h1>{meta.title}</h1>
          <p>{meta.subtitle}</p>
        </div>

        <span className={`roleBadge ${isAdmin ? "role-admin" : "role-manager"}`}>
          {isAdmin ? "Admin" : "Manager"}
        </span>
      </div>

      {notice && <div className="alert ok">{notice}</div>}
      {err && <div className="alert err">{err}</div>}

      {section === "workspace" && renderWorkspace()}
      {section === "contacts" && renderContacts()}
      {section === "leads" && renderLeads()}
      {section === "analytics" && renderAnalytics()}
      {section === "tasks" && renderTasks()}
    </div>
  );
}
