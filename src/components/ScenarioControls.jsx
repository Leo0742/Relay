import { MapPin, Clock3, Truck, Layers, Route } from "lucide-react";
import { SLOTS } from "../engine/scenario.js";

export default function ScenarioControls({ scenario: s, onChange, disabled = false }) {
  if (s.benchmark?.version === 2) {
    return (
      <div className="benchmark-summary">
        <div>
          <strong>{s.benchmark.id}</strong>
          <span>
            Benchmark v2 · {s.nodes.length} junctions · {s.edges.length} one-way roads ·{" "}
            {s.vans.length} vans
          </span>
          <p>
            This benchmark cannot be edited. Choose a preset to use your own settings.
          </p>
        </div>
        <label>
          Custom preset
          <select
            aria-label="Custom preset"
            value="benchmark"
            disabled={disabled}
            onChange={(event) => onChange({ difficulty: event.target.value })}
          >
            <option value="benchmark" disabled>
              Choose a preset
            </option>
            <option value="easy">Easy</option>
            <option value="medium">Standard</option>
            <option value="hard">Hard</option>
          </select>
        </label>
      </div>
    );
  }
  return (
    <div className="scenario-bar">
      <label className="scenario-control">
        <MapPin />
        <span>
          Preset
          <select
            aria-label="Scenario difficulty"
            value={s.difficulty}
            disabled={disabled}
            onChange={(e) => onChange({ difficulty: e.target.value })}
          >
            <option value="easy">Easy</option>
            <option value="medium">Standard</option>
            <option value="hard">Hard</option>
          </select>
        </span>
      </label>
      <label className="scenario-control">
        <Clock3 />
        <span>
          Time slot
          <select
            aria-label="Time slot"
            value={s.slot}
            disabled={disabled}
            onChange={(e) => onChange({ slot: e.target.value })}
          >
            {Object.entries(SLOTS).map(([id, slot]) => (
              <option value={id} key={id}>
                {slot.label} ({slot.range})
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="scenario-control compact">
        <Truck />
        <span>
          Vans
          <select
            aria-label="Number of vans"
            value={s.vans.length}
            disabled={disabled}
            onChange={(e) => onChange({ vanCount: +e.target.value })}
          >
            {[2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} vans
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="scenario-control compact">
        <Layers />
        <span>
          Total scooters
          <select
            aria-label="Number of scooters"
            value={s.scooterTotal}
            disabled={disabled}
            onChange={(e) => onChange({ scooterTotal: +e.target.value })}
          >
            {[...new Set([150, 160, 170, 180, 190, 200, s.scooterTotal])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
          </select>
        </span>
      </label>
      <label className="scenario-control compact">
        <Route />
        <span>
          Traffic
          <select
            aria-label="Traffic level"
            value={s.traffic}
            disabled={disabled}
            onChange={(e) => onChange({ traffic: e.target.value })}
          >
            <option value="normal">Normal</option>
            <option value="heavy">Heavy</option>
            <option value="light">Light</option>
          </select>
        </span>
      </label>
    </div>
  );
}
