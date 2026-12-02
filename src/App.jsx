import { useState } from "react";
import { MapPin, Truck, Download, Menu } from "lucide-react";
import useDispatch from "./useDispatch.js";
import Operations from "./components/Operations.jsx";
import Fleet from "./components/Fleet.jsx";
import Notice from "./components/Notice.jsx";
import { Button, Modal } from "./components/ui.jsx";
import { download, planExport, csvExport } from "./engine/export.js";
const pages = [
  {
    id: "operations",
    label: "Operations",
    icon: MapPin,
  },
  {
    id: "fleet",
    label: "Scenario setup",
    icon: Truck,
  },
];
export default function App() {
  const dispatch = useDispatch();
  const [page, setPage] = useState("operations");
  const [exporting, setExporting] = useState(false);
  const [mobile, setMobile] = useState(false);
  const current = pages.find((x) => x.id === page);
  const visibleNotice =
    dispatch.notice &&
    (dispatch.notice.kind === "error" ||
      (dispatch.notice.scope ?? "operations") === page);
  const navigate = (id) => {
    dispatch.setNotice((current) => (current?.kind === "success" ? null : current));
    setPage(id);
    setMobile(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <a
          className="brand"
          href="#operations"
          onClick={(e) => {
            e.preventDefault();
            navigate("operations");
          }}
          aria-label="Relay operations"
        >
          <svg width="35" height="37" viewBox="0 0 35 37" fill="none">
            <path
              d="M7 29L16 22L27 7"
              stroke="#5ce2d6"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle
              cx="7"
              cy="29"
              r="5"
              stroke="#5ce2d6"
              strokeWidth="3.5"
              fill="#142b38"
            />
            <circle
              cx="27"
              cy="7"
              r="5"
              stroke="#5ce2d6"
              strokeWidth="3.5"
              fill="#142b38"
            />
          </svg>
          <span>Relay</span>
        </a>
        <nav aria-label="Main navigation">
          {pages.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              aria-current={page === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
      </aside>
      {mobile && <div className="mobile-scrim" onClick={() => setMobile(false)} />}
      <main>
        <header className="app-header">
          <button
            className="mobile-menu icon-button"
            aria-label="Open navigation"
            onClick={() => setMobile((v) => !v)}
          >
            <Menu />
          </button>
          <div>
            <h1>{current.label}</h1>
          </div>
          {page === "operations" && (
            <div className="header-actions">
              <Button
                icon={Download}
                disabled={!dispatch.plan || dispatch.busy}
                busy={dispatch.busy}
                onClick={() => setExporting(true)}
              >
                {dispatch.busy ? "Planning…" : "Export plan"}
              </Button>
            </div>
          )}
        </header>
        {visibleNotice && (
          <Notice
            key={dispatch.notice.id}
            notice={dispatch.notice}
            onDismiss={() => dispatch.setNotice(null)}
          />
        )}
        {page === "operations" ? (
          <Operations d={dispatch} onOpenSetup={() => navigate("fleet")} />
        ) : (
          <Fleet d={dispatch} />
        )}
      </main>
      {exporting && dispatch.plan && (
        <Modal title="Export dispatch plan" onClose={() => setExporting(false)}>
          <div className="export-options">
            <button
              onClick={() => {
                download(
                  "relay-dispatch-plan.json",
                  JSON.stringify(
                    planExport(
                      dispatch.planScenario ?? dispatch.scenario,
                      dispatch.plan,
                      dispatch.sim,
                    ),
                    null,
                    2,
                  ),
                );
                setExporting(false);
              }}
            >
              <strong>Complete plan · JSON</strong>
              <span>Scenario, routes and current progress.</span>
              <Download size={20} />
            </button>
            <button
              onClick={() => {
                download(
                  "relay-route-sheets.csv",
                  csvExport(dispatch.planScenario ?? dispatch.scenario, dispatch.plan),
                  "text/csv",
                );
                setExporting(false);
              }}
            >
              <strong>Route sheets · CSV</strong>
              <span>Stops, loads and travel times.</span>
              <Download size={20} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
