import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Fuel,
  Wrench,
  Hammer,
  Cog,
  Receipt,
  Bell,
  BarChart3,
  Bike,
  RefreshCw,
  Settings as Gear,
  Plus,
  Menu,
  X,
  BookOpen,
} from "lucide-react";
import { useStore, sync } from "./store";
import { useDialog } from "./dialog";
import { forBike, odometer } from "./calc";
import { Editing, RecordForm } from "./forms";
import {
  BikePage,
  Dashboard,
  FuelPage,
  ListPage,
  P,
  Reminders,
  Reports,
  Settings,
  SyncPage,
} from "./pages";

const NAV = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["fuel", "Fuel log", Fuel],
  ["maintenance", "Maintenance", Wrench],
  ["repairs", "Repairs", Hammer],
  ["parts", "Parts history", Cog],
  ["expenses", "All expenses", Receipt],
  ["reminders", "Reminders", Bell],
  ["reports", "Reports", BarChart3],
  ["bike", "Bike profile", Bike],
  ["sync", "Google Sheets sync", RefreshCw],
  ["settings", "Settings", Gear],
] as const;
const fromHash = () => {
  const h = location.hash.slice(1);
  return NAV.some((n) => n[0] === h) ? h : "dashboard";
};

export default function App() {
  const { s, view, syncing } = useStore();
  const [page, setPage] = useState(fromHash);
  const [editing, setEditing] = useState<Editing | null>(() =>
    new URLSearchParams(location.search).has("fuel") ? { table: "fuel" } : null,
  );
  const [menu, setMenu] = useState<"" | "add" | "nav">("");
  const [toast, setToast] = useState("");
  const menuRef = useDialog<HTMLDivElement>(!!menu, () => setMenu(""));

  useEffect(() => {
    const onHash = () => {
      setPage(fromHash());
      window.scrollTo(0, 0);
    };
    const wake = () => document.visibilityState === "visible" && sync();
    addEventListener("hashchange", onHash);
    addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    const timer = setInterval(wake, 180000);
    sync();
    navigator.storage?.persist?.();
    return () => {
      removeEventListener("hashchange", onHash);
      removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = s.theme;
  }, [s.theme]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const d = forBike(view, s.bike);
  const go = (p: string) => {
    location.hash = p;
    setMenu("");
  };
  const props: P = { d, all: view, s, syncing, edit: setEditing, go };
  const problems = s.outbox.filter((o) => o.conflict || o.error).length;
  const status = !s.url
    ? ["warnc", "Not connected"]
    : problems
      ? ["bad", `${problems} need attention`]
      : !navigator.onLine
        ? ["warnc", `Offline · ${s.outbox.length} waiting`]
        : syncing
          ? ["warnc", "Syncing…"]
          : s.syncError
            ? ["bad", "Sync failed"]
            : s.outbox.length
              ? ["warnc", `${s.outbox.length} waiting`]
              : s.lastSync
                ? ["good", "Synced"]
                : ["warnc", "Not synced yet"];
  const links = NAV.map(([id, label, Icon]) => (
    <button key={id} className={page === id ? "on" : ""} onClick={() => go(id)}>
      <Icon size={18} /> {label}
    </button>
  ));
  const current = odometer(d);
  const bikeName = d.bikes[0]?.Name || "My motorcycle";
  const title = NAV.find((n) => n[0] === page)![1];

  return (
    <div className="app">
      <aside>
        <h1>
          BIKE<em>LOG</em>
        </h1>
        <nav>{links}</nav>
      </aside>
      <main>
        <header className="top">
          <div>
            <h2>{page === "dashboard" ? bikeName : title}</h2>
            {page !== "dashboard" && (
              <p>
                {bikeName}
                {current !== null
                  ? `, ${current.toLocaleString("en-PK")} km`
                  : ""}
              </p>
            )}
          </div>
          <button className={"status " + status[0]} onClick={() => go("sync")}>
            <span />
            {status[1]}
          </button>
        </header>
        {page === "dashboard" && <Dashboard {...props} />}
        {page === "fuel" && <FuelPage {...props} />}
        {(page === "maintenance" ||
          page === "repairs" ||
          page === "parts" ||
          page === "expenses") && (
          <ListPage key={page} kind={page} {...props} />
        )}
        {page === "reminders" && <Reminders {...props} />}
        {page === "reports" && <Reports {...props} />}
        {page === "bike" && <BikePage {...props} />}
        {page === "sync" && <SyncPage {...props} />}
        {page === "settings" && <Settings {...props} />}
      </main>
      <nav className="bottom">
        <button
          className={page === "dashboard" ? "on" : ""}
          onClick={() => go("dashboard")}
        >
          <LayoutDashboard />
          Home
        </button>
        <button
          className={page === "fuel" ? "on" : ""}
          onClick={() => go("fuel")}
        >
          <BookOpen />
          Fuel log
        </button>
        <button
          className="fab"
          onClick={() => setEditing({ table: "fuel" })}
          aria-label="Quick add fuel"
        >
          <Fuel />
          Add fuel
        </button>
        <button onClick={() => setMenu("add")}>
          <Plus />
          Other
        </button>
        <button onClick={() => setMenu("nav")}>
          <Menu />
          More
        </button>
      </nav>
      {menu && (
        <div className="modal" onClick={() => setMenu("")}>
          <div
            className="sheet"
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="menu-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <h2 id="menu-title">
                {menu === "add" ? "Add an entry" : "Menu"}
              </h2>
              <button
                className="icon"
                onClick={() => setMenu("")}
                aria-label="Close"
              >
                <X />
              </button>
            </header>
            <div className="menu">
              {menu === "nav"
                ? links
                : (
                    [
                      "fuel",
                      "maintenance",
                      "repairs",
                      "parts",
                      "expenses",
                    ] as const
                  ).map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setMenu("");
                        setEditing({ table: t });
                      }}
                    >
                      <Plus size={18} />{" "}
                      {t === "parts"
                        ? "Part replacement"
                        : t === "repairs"
                          ? "Repair"
                          : t === "expenses"
                            ? "Other expense"
                            : t[0].toUpperCase() + t.slice(1)}
                    </button>
                  ))}
            </div>
          </div>
        </div>
      )}
      {editing && (
        <RecordForm
          edit={editing}
          close={() => setEditing(null)}
          done={setToast}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
