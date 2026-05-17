import React, { useEffect, useMemo, useState } from "react";
import PublicForm from "./pages/PublicForm.jsx";
import AdminLogin from "./pages/AdminLogin.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import { clearAuth, getAuth } from "./api.js";

const ROLE_NAV = {
  admin: [
    { key: "workspace", label: "Masa de lucru", hint: "Panou principal" },
    { key: "contacts", label: "Contacts", hint: "Solicitări noi" },
    { key: "leads", label: "Leads", hint: "Toate leadurile" },
    { key: "analytics", label: "Analitică", hint: "Indicatori și statusuri" }
  ],
  manager: [
    { key: "workspace", label: "Masa de lucru", hint: "Rezumatul meu" },
    { key: "leads", label: "Leads", hint: "Doar leadurile mele" },
    { key: "tasks", label: "Tasks", hint: "Următorii pași" }
  ]
};

function normalizePath(pathname) {
  const trimmed = (pathname || "/").replace(/\/+$/, "");
  return trimmed || "/";
}

function defaultSection(role) {
  return ROLE_NAV[role]?.[0]?.key || "workspace";
}

function Brand() {
  return (
    <div className="brandLockup">
      <div className="brandMark">TS</div>
      <div>
        <div className="brandName">TS-BASE</div>
        <div className="brandSub">CRM pentru solicitări</div>
      </div>
    </div>
  );
}

function LandingPage({ onNavigate }) {
  return (
    <div className="pageFrame">
      <header className="shellHeader">
        <Brand />
        <div className="shellActionRow">
          <button className="btn ghostDark" onClick={() => onNavigate("/solicitare")}>Solicitare publică</button>
          <button className="btn primary" onClick={() => onNavigate("/crm")}>CRM / DB</button>
        </div>
      </header>

      <section className="heroCard">
        <div className="heroCopy">
          <span className="eyebrow">Acasă</span>
          <h1>Formular public și CRM intern.</h1>
          <p>
            Folosește formularul public pentru solicitări noi, iar CRM-ul intern pentru administrare, distribuire și urmărire leaduri.
          </p>
        </div>

        <div className="heroGrid">
          <button className="choiceCard" onClick={() => onNavigate("/solicitare")}>
            <span className="choiceBadge">Public</span>
            <h2>Solicitare publică</h2>
            <p>Clientul completează formularul, iar solicitarea intră direct în baza de date.</p>
            <span className="ghostLink">Deschide formularul</span>
          </button>

          <button className="choiceCard accent" onClick={() => onNavigate("/crm")}>
            <span className="choiceBadge">Intern</span>
            <h2>CRM / DB</h2>
            <p>Adminul și managerul au meniuri și permisiuni diferite pentru lucru cu leadurile.</p>
            <span className="ghostLink">Intră în CRM</span>
          </button>
        </div>
      </section>
    </div>
  );
}

function PublicPage({ onNavigate }) {
  return (
    <div className="pageFrame">
      <header className="shellHeader">
        <Brand />
        <div className="shellActionRow">
          <button className="btn" onClick={() => onNavigate("/")}>Acasă</button>
          <button className="btn primary" onClick={() => onNavigate("/crm")}>CRM / DB</button>
        </div>
      </header>

      <section className="panel publicPanel">
        <div className="publicIntro">
          <span className="eyebrow">Solicitare publică</span>
          <h1>Lasă o solicitare nouă.</h1>
          <p>
            Datele intră imediat în sistem, iar adminul le vede în `Contacts`. După distribuire, leadul apare la manager în lista lui de lucru.
          </p>
        </div>
        <PublicForm />
      </section>
    </div>
  );
}

function CrmPage({ onNavigate, session, onLoggedIn, onLogout }) {
  const user = session?.user;
  const [section, setSection] = useState(() => defaultSection(session?.user?.role));
  const navItems = ROLE_NAV[user?.role] || [];

  useEffect(() => {
    setSection(defaultSection(user?.role));
  }, [user?.role]);

  if (!session?.token) {
    return (
      <div className="pageFrame">
        <header className="shellHeader">
          <Brand />
          <div className="shellActionRow">
            <button className="btn" onClick={() => onNavigate("/")}>Acasă</button>
            <button className="btn" onClick={() => onNavigate("/solicitare")}>Solicitare publică</button>
          </div>
        </header>

        <div className="splitLayout">
          <aside className="panel panelAccent">
            <span className="eyebrow">CRM intern</span>
            <h2>Autentificare pe roluri.</h2>
            <p>
              Adminul gestionează contacts, distribuie leadurile și vede toată baza. Managerul vede doar leadurile lui și tasks.
            </p>
            <div className="miniList">
              <div className="miniItem">Admin: Masa de lucru, Contacts, Leads, Analitică</div>
              <div className="miniItem">Manager: Masa de lucru, Leads, Tasks</div>
              <div className="miniItem">Leadurile noi ajung mai întâi la admin</div>
            </div>
          </aside>

          <main className="panel">
            <AdminLogin onLoggedIn={onLoggedIn} />
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="pageFrame crmFrame">
      <div className="crmLayout">
        <aside className="crmSidebar">
          <Brand />

          <div className="sidebarCard">
            <span className={`roleBadge ${user?.role === "admin" ? "role-admin" : "role-manager"}`}>
              {user?.role === "admin" ? "Administrator" : "Manager"}
            </span>
            <h3>{user?.username}</h3>
            <p>
              {user?.role === "admin"
                ? "Primești solicitările noi, le distribui și vezi întregul pipeline."
                : "Primești leadurile distribuite de admin și lucrezi doar pe portofoliul tău."}
            </p>
          </div>

          <nav className="crmMenu" aria-label="Secțiuni CRM">
            {navItems.map((item) => (
              <button
                key={item.key}
                className={`crmMenuItem ${section === item.key ? "active" : ""}`}
                onClick={() => setSection(item.key)}
              >
                <span className="crmMenuItemTitle">{item.label}</span>
                <span className="crmMenuItemHint">{item.hint}</span>
              </button>
            ))}
          </nav>

          <div className="sidebarTools">
            <button className="btn sideBtn" onClick={() => onNavigate("/solicitare")}>Solicitare publică</button>
            <button className="btn danger sideBtn" onClick={onLogout}>Ieșire</button>
          </div>
        </aside>

        <main className="panel dashboardPanel">
          <AdminDashboard
            user={user}
            section={section}
            onSectionChange={setSection}
          />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [path, setPath] = useState(() => normalizePath(window.location.pathname));
  const [session, setSession] = useState(() => getAuth());

  useEffect(() => {
    const syncPath = () => setPath(normalizePath(window.location.pathname));
    const syncSession = () => setSession(getAuth());

    window.addEventListener("popstate", syncPath);
    window.addEventListener("storage", syncSession);
    return () => {
      window.removeEventListener("popstate", syncPath);
      window.removeEventListener("storage", syncSession);
    };
  }, []);

  useEffect(() => {
    if (path === "/crm" && session?.token) {
      window.history.replaceState({}, "", "/crm/dashboard");
      setPath("/crm/dashboard");
      return;
    }

    if (path === "/crm/dashboard" && !session?.token) {
      window.history.replaceState({}, "", "/crm");
      setPath("/crm");
    }
  }, [path, session?.token]);

  function onNavigate(next) {
    const normalized = normalizePath(next);
    if (normalized === path) return;
    window.history.pushState({}, "", normalized);
    setPath(normalized);
  }

  function handleLoggedIn(authData) {
    setSession(authData);
    onNavigate("/crm/dashboard");
  }

  function handleLogout() {
    clearAuth();
    setSession(null);
    onNavigate("/crm");
  }

  const screen = useMemo(() => {
    if (path === "/solicitare") return "public";
    if (path === "/crm" || path === "/crm/dashboard") return "crm";
    return "landing";
  }, [path]);

  if (screen === "public") {
    return <PublicPage onNavigate={onNavigate} />;
  }

  if (screen === "crm") {
    return (
      <CrmPage
        onNavigate={onNavigate}
        session={session}
        onLoggedIn={handleLoggedIn}
        onLogout={handleLogout}
      />
    );
  }

  return <LandingPage onNavigate={onNavigate} />;
}
