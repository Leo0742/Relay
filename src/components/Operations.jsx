import { useState, useEffect, useRef } from "react";
import {
  Truck,
  Clock3,
  Route,
  Layers,
  Play,
  Pause,
  RotateCcw,
  ChevronRight,
  X,
  Download,
} from "lucide-react";
import CityMap from "./CityMap.jsx";
import RoadControls from "./RoadControls.jsx";
import { Button, Modal, Pill, num, clockTime } from "./ui.jsx";
import { SLOTS } from "../engine/scenario.js";
import { download, csvExport } from "../engine/export.js";
export default function Operations({ d, onOpenSetup }) {
  const { scenario: s, plan: p, sim, busy } = d;
  const [selectedVan, setSelectedVan] = useState(null);
  const [selectedZone, setSelectedZone] = useState(null);
  const [roadMode, setRoadMode] = useState(null);
  const [roadSelections, setRoadSelections] = useState({ close: "", reopen: "" });
  const [highlightedRoad, setHighlightedRoad] = useState("");
  const mapPanel = useRef(null);
  const roadPanels = useRef({});
  const roadActions = useRef({});
  const roadPickers = useRef({});
  const inventory = sim?.inventory ?? s.zones.map((z) => z.stock);
  const balanced = inventory.filter((n, i) => n === s.zones[i].target).length;
  const remaining = inventory.reduce(
    (a, n, i) => a + Math.max(0, s.zones[i].target - n),
    0,
  );
  const travelledKm = sim?.vans.reduce((sum, van) => sum + van.km, 0) ?? 0;
  const plannedKm = (sim?.baseKm ?? 0) + (p?.totalKm ?? 0);
  const end = (sim?.epoch ?? 0) + (p?.makespan ?? 0);
  const activeRoute = p?.routes.find((v) => v.vanId === selectedVan);
  const zone = s.zones.find((z) => z.id === selectedZone);
  const zi = s.zones.findIndex((z) => z.id === selectedZone);
  const nextClosure = (sim?.events ?? s.events ?? [])[sim?.nextEvent ?? 0];
  const scrollBehavior = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  function cancelRoadSelection() {
    const action = roadMode;
    setRoadMode(null);
    requestAnimationFrame(() => {
      roadPanels.current[action]?.scrollIntoView({
        block: "nearest",
        behavior: scrollBehavior(),
      });
      roadPickers.current[action]?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (!roadMode) {
      return;
    }
    const cancel = (e) => {
      if (e.key === "Escape") {
        cancelRoadSelection();
      }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [roadMode]);
  useEffect(() => {
    if (busy) {
      setRoadMode(null);
    }
  }, [busy]);
  function chooseOnMap(action) {
    if (roadMode === action) {
      cancelRoadSelection();
      return;
    }
    setRoadMode(action);
    setSelectedZone(null);
    requestAnimationFrame(() => {
      mapPanel.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
      const targets = [...mapPanel.current.querySelectorAll(".road-hit")].filter(
        (el) => el.getAttribute("aria-disabled") !== "true",
      );
      (
        targets.find((el) => el.dataset.roadId === roadSelections[action]) ?? targets[0]
      )?.focus({ preventScroll: true });
    });
  }
  function selectRoad(action, id) {
    setRoadSelections((current) => ({ ...current, [action]: id }));
    setHighlightedRoad(id);
    setRoadMode(null);
  }
  function selectMapRoad(id) {
    if (busy) {
      return;
    }
    const closed = s.blocked.includes(id);
    const action = roadMode ?? (closed ? "reopen" : "close");
    if (closed !== (action === "reopen")) {
      return;
    }
    selectRoad(action, id);
    requestAnimationFrame(() => {
      roadPanels.current[action]?.scrollIntoView({
        block: "nearest",
        behavior: scrollBehavior(),
      });
      roadActions.current[action]?.focus({ preventScroll: true });
    });
  }
  function roadAction(action, id) {
    if (busy || s.blocked.includes(id) !== (action === "reopen")) {
      return;
    }
    d.closeRoad(id);
    setRoadSelections((current) => ({ ...current, [action]: "" }));
    setHighlightedRoad(id);
    setRoadMode(null);
  }
  return (
    <>
      <div className="mission-summary" aria-label="Current scenario">
        <div>
          {s.benchmark && <span className="mission-case">{s.benchmark.id}</span>}
          <span>{SLOTS[s.slot].label}</span>
          <span>{s.vans.length} vans</span>
          <span>{s.scooterTotal} scooters</span>
          {!s.benchmark && (
            <span>
              {{ normal: "Normal", heavy: "Heavy", light: "Light" }[s.traffic]} traffic
            </span>
          )}
        </div>
        <Button onClick={onOpenSetup}>Edit setup</Button>
      </div>
      {(s.events?.length ?? 0) > 0 && (
        <div className="scheduled-closures">
          <Clock3 size={17} />
          <span>
            {nextClosure
              ? `Next road closure: ${nextClosure.at_minute} min · ${nextClosure.edge_ids.length} road${nextClosure.edge_ids.length === 1 ? "" : "s"}. Routes update automatically.`
              : "All scheduled road closures have taken place."}
          </span>
        </div>
      )}
      <div className="metrics-row">
        {[
          {
            icon: Truck,
            label: "Scooters to move",
            value: remaining,
            unit: "",
            note: null,
          },
          {
            icon: Clock3,
            label: "Elapsed time",
            value: num(sim?.elapsed ?? 0),
            unit: "min",
            note: p
              ? `${sim?.status === "completed" ? "Finished" : "Est. finish"} ${clockTime(SLOTS[s.slot].start, end)}${p.onTime ? "" : " · late"}`
              : "Calculating routes",
          },
          {
            icon: Route,
            label: "Distance travelled",
            value: num(travelledKm),
            unit: "km",
            note:
              p && sim?.status !== "completed" ? `Planned ${num(plannedKm)} km` : null,
          },
          {
            icon: Layers,
            label: "Zones balanced",
            value: `${balanced}`,
            unit: `/ ${s.zones.length}`,
            note: null,
          },
        ].map(({ icon: Icon, label, value, unit, note }) => (
          <div className="metric" key={label}>
            <Icon className="metric-icon" size={23} />
            <div>
              <div className="metric-label">{label}</div>
              <div className="metric-value">
                {value} <span>{unit}</span>
              </div>
              {note && <div className="metric-note">{note}</div>}
            </div>
          </div>
        ))}
      </div>
      <div className="operations-grid">
        <section className="map-panel" ref={mapPanel}>
          <div className="panel-heading">
            <h2>City overview</h2>
          </div>
          <CityMap
            scenario={s}
            plan={p}
            sim={sim}
            selectedVan={selectedVan}
            onSelectVan={setSelectedVan}
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            roadMode={roadMode}
            onRoad={selectMapRoad}
            selectedRoad={highlightedRoad}
            disabled={busy}
            onCancelRoad={cancelRoadSelection}
            protectedRoads={d.protectedRoads}
          />
          <div className="map-legend">
            <span>
              <i style={{ background: "#10a79b" }} />
              Surplus
            </span>
            <span>
              <i style={{ background: "#ee8276" }} />
              Shortage
            </span>
            <span>
              <i style={{ background: "#97a6ae" }} />
              Balanced
            </span>
            <span className="road-count">
              {s.edges.length - s.blocked.length}/{s.edges.length} roads open
            </span>
            {s.edges.some((edge) => edge.directed) && (
              <span className="direction-legend">→ One-way road</span>
            )}
          </div>
          {zone && (
            <div className="zone-detail">
              <div>
                <strong>{zone.name}</strong>
                <span>
                  {zone.type} · {inventory[zi]} scooters / target {zone.target}
                </span>
              </div>
              <Pill tone={inventory[zi] === zone.target ? "teal" : "neutral"}>
                {inventory[zi] === zone.target
                  ? "Balanced"
                  : `${Math.abs(inventory[zi] - zone.target)} ${inventory[zi] > zone.target ? "to collect" : "needed"}`}
              </Pill>
              <button
                className="icon-button"
                aria-label="Close zone details"
                onClick={() => setSelectedZone(null)}
              >
                <X size={17} />
              </button>
            </div>
          )}
        </section>
        <aside className="dispatch-panel">
          <div className="panel-heading">
            <h2>Fleet progress</h2>
          </div>
          <div className="van-list">
            {s.vans.map((v, i) => {
              const route = p?.routes.find((r) => r.vanId === v.id);
              const actual = sim?.vans.find((x) => x.id === v.id);
              const completedStops = actual?.completedStops ?? 0;
              const totalStops = route
                ? completedStops - (actual?.stopIndex ?? 0) + route.stops.length
                : null;
              return (
                <button
                  className="van-row"
                  style={{ "--van-color": v.color }}
                  key={v.id}
                  onClick={() => setSelectedVan(v.id)}
                  disabled={!p || busy}
                >
                  <span className="van-badge">
                    <Truck size={21} />
                  </span>
                  <span className="van-content">
                    <strong>{v.name}</strong>
                    <span className="van-stop-progress">
                      {completedStops} of {totalStops ?? "—"} stops
                    </span>
                    {route && (
                      <span className="van-estimate">Est. {num(route.minutes)} min</span>
                    )}
                    <span className="load-meter">
                      <span
                        style={{
                          width: `${((actual?.load ?? 0) / (v.capacity ?? 10)) * 100}%`,
                        }}
                      />
                    </span>
                  </span>
                  <span
                    className="van-load"
                    aria-label={`Load: ${actual?.load ?? 0} of ${v.capacity ?? 10} scooters`}
                    title="Current load"
                  >
                    {actual?.load ?? 0}
                    <small>/{v.capacity ?? 10}</small>
                    <ChevronRight size={15} />
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
      <section className="playback" aria-label="Simulation controls">
        <Button
          icon={d.running ? Pause : Play}
          variant="primary"
          disabled={busy || !p?.feasible || sim?.status === "completed"}
          onClick={() => d.setRunning((v) => !v)}
        >
          {d.running
            ? "Pause simulation"
            : sim?.status === "completed"
              ? "Completed"
              : "Start simulation"}
        </Button>
        <button
          className="icon-button"
          title="Reset simulation"
          aria-label="Reset simulation"
          onClick={d.reset}
          disabled={busy}
        >
          <RotateCcw size={18} />
        </button>
        <div className="playback-time">
          <strong>{clockTime(SLOTS[s.slot].start, sim?.elapsed ?? 0)}</strong>
          <span>{num(sim?.elapsed ?? 0)} min elapsed</span>
        </div>
        <div className="timeline">
          <div className="timeline-bar">
            <div
              style={{
                width: `${Math.min(100, ((sim?.elapsed ?? 0) / (end || 1)) * 100)}%`,
              }}
            />
          </div>
          <div className="timeline-labels">
            <span>
              {sim?.status === "completed"
                ? "Redistribution complete"
                : d.running
                  ? "Fleet in motion"
                  : sim?.elapsed > 0
                    ? "Paused"
                    : ""}
            </span>
            <span>
              {p
                ? `${sim?.status === "completed" ? "Finished" : "Est. finish"} ${clockTime(SLOTS[s.slot].start, end)}`
                : "Calculating"}
            </span>
          </div>
        </div>
        <select
          aria-label="Simulation speed"
          value={d.speed}
          onChange={(e) => d.setSpeed(+e.target.value)}
        >
          {[6, 20, 60, 180, 600].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </section>
      <RoadControls
        scenario={s}
        busy={busy}
        selections={roadSelections}
        onSelect={selectRoad}
        onCommit={roadAction}
        onReopenAll={() => {
          d.reopenAllRoads();
          setRoadSelections({ close: "", reopen: "" });
          setHighlightedRoad("");
          setRoadMode(null);
        }}
        onPick={chooseOnMap}
        selecting={roadMode}
        panelRefs={roadPanels}
        actionRefs={roadActions}
        pickerRefs={roadPickers}
        protectedRoads={d.protectedRoads}
      />
      {activeRoute && (
        <Modal
          title={`${activeRoute.name} · Planned route`}
          onClose={() => setSelectedVan(null)}
          wide
        >
          <div className="route-summary">
            <Pill>{activeRoute.stops.length} stops</Pill>
            <span className="route-metric">
              <small>Distance</small>
              <strong>{num(activeRoute.km)} km</strong>
            </span>
            <span className="route-metric">
              <small>Estimated duration</small>
              <strong>{num(activeRoute.minutes)} min</strong>
            </span>
            <Button
              icon={Download}
              onClick={() =>
                download(
                  `relay-${activeRoute.vanId}-route.csv`,
                  csvExport(d.planScenario ?? s, { ...p, routes: [activeRoute] }),
                  "text/csv",
                )
              }
            >
              Export CSV
            </Button>
          </div>
          {activeRoute.stops.length > 0 && (
            <div className="route-columns" aria-hidden="true">
              <span>Stop</span>
              <span>Action</span>
              <span>Planned arrival</span>
              <span>Load after stop</span>
            </div>
          )}
          <div className="route-sheet">
            {activeRoute.stops.length === 0 ? (
              <div className="empty-state">No stops needed.</div>
            ) : (
              activeRoute.stops.map((st, i) => (
                <details key={i}>
                  <summary>
                    <span
                      className="stop-number"
                      style={{ background: activeRoute.color }}
                    >
                      {i + 1}
                    </span>
                    <strong>{st.name}</strong>
                    <span className={st.action === "pickup" ? "pickup" : "dropoff"}>
                      {st.parking
                        ? "Park"
                        : `${st.action === "pickup" ? "Pick up" : "Drop off"} ${st.quantity}`}
                    </span>
                    <span
                      className="stop-arrival"
                      aria-label={`Planned arrival ${clockTime(SLOTS[s.slot].start, (sim?.epoch ?? 0) + st.arrival)}`}
                    >
                      <small className="route-mobile-label">Planned arrival</small>
                      <time>
                        {clockTime(SLOTS[s.slot].start, (sim?.epoch ?? 0) + st.arrival)}
                      </time>
                    </span>
                    <span
                      className="stop-load"
                      aria-label={`Load after stop: ${st.load} of 10 scooters`}
                    >
                      <small className="route-mobile-label">Load after stop</small>
                      <span className="load-tag">{st.load}/10</span>
                    </span>
                  </summary>
                  <div className="leg-details">
                    <p>
                      <strong>Path</strong> {st.path.nodes.join(" → ")}
                    </p>
                    <p>
                      <strong>Roads</strong>{" "}
                      {st.path.edges.join(" → ") || "Already at this zone"}
                    </p>
                    <p>
                      <strong>This leg</strong> {num(st.path.km)} km ·{" "}
                      {num(st.path.minutes)} min travel · {num(st.service)} min handling
                    </p>
                  </div>
                </details>
              ))
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
