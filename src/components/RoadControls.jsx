import { Map, UnlockKeyhole, Ban, X } from "lucide-react";
import { Button } from "./ui.jsx";
import { roadLabel, roadEndpoints } from "./roadLabels.js";

export default function RoadControls({
  scenario,
  busy,
  selections,
  onSelect,
  onCommit,
  onReopenAll,
  onPick,
  selecting,
  panelRefs,
  actionRefs,
  pickerRefs,
  protectedRoads = [],
}) {
  return (
    <div className="road-controls">
      {["close", "reopen"].map((action) => {
        const reopening = action === "reopen";
        const title = reopening ? "Reopen road" : "Close road";
        const roads = scenario.edges.filter(
          (edge) => scenario.blocked.includes(edge.id) === reopening,
        );
        const selected = roads.find((edge) => edge.id === selections[action]);
        const protectedSelection = reopening && protectedRoads.includes(selected?.id);
        const picking = selecting === action;
        const pickLabel = reopening
          ? "Choose a closed road on the map"
          : "Choose an open road on the map";
        return (
          <section
            key={action}
            className={`road-operation ${action}`}
            aria-label={title}
            ref={(el) => {
              panelRefs.current[action] = el;
            }}
          >
            <div className="road-operation-heading">
              <h3>{title}</h3>
              {reopening && roads.length > 0 && <span>{roads.length} closed</span>}
            </div>
            <label className="road-select-label" htmlFor={`road-${action}`}>
              {reopening ? "Closed road" : "Open road"}
            </label>
            <select
              id={`road-${action}`}
              aria-label={`Road to ${action}`}
              value={selected?.id ?? ""}
              disabled={busy || !roads.length}
              onChange={(e) => onSelect(action, e.target.value)}
            >
              <option value="" disabled>
                {reopening ? "Select a closed road" : "Select an open road"}
              </option>
              {roads.map((edge) => (
                <option key={edge.id} value={edge.id}>
                  {roadLabel(edge, scenario)}
                </option>
              ))}
            </select>
            {selected && (
              <p className="road-endpoints">{roadEndpoints(selected, scenario)}</p>
            )}
            {protectedSelection && (
              <p className="road-endpoints">This road is closed by the benchmark.</p>
            )}
            {!roads.length && (
              <p className="road-empty">
                {reopening ? "No closed roads" : "All roads are closed"}
              </p>
            )}
            <div className="road-operation-actions">
              <button
                ref={(el) => {
                  pickerRefs.current[action] = el;
                }}
                className={`road-map-picker ${picking ? "active" : ""}`}
                onClick={() => onPick(action)}
                disabled={busy || !roads.length}
                aria-label={picking ? `Cancel ${action} selection` : pickLabel}
                aria-pressed={picking}
              >
                {picking ? <X size={16} /> : <Map size={16} />}
                {picking ? "Cancel selection" : "Choose on map"}
              </button>
              <Button
                ref={(el) => {
                  actionRefs.current[action] = el;
                }}
                className={`road-commit ${reopening ? "reopen" : "close-road"}`}
                icon={reopening ? UnlockKeyhole : Ban}
                disabled={busy || !selected || protectedSelection}
                onClick={() => onCommit(action, selected.id)}
              >
                {title}
              </Button>
            </div>
            {reopening && (
              <Button
                className="reopen-all"
                icon={UnlockKeyhole}
                disabled={
                  busy || !roads.some((edge) => !protectedRoads.includes(edge.id))
                }
                onClick={onReopenAll}
              >
                {scenario.benchmark ? "Reopen manual closures" : "Reopen all roads"}
              </Button>
            )}
          </section>
        );
      })}
    </div>
  );
}
