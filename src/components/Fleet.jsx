import { useState, useRef, useEffect } from "react";
import { Upload, Download, Check, RotateCcw, Truck } from "lucide-react";
import ScenarioControls from "./ScenarioControls.jsx";
import { Button, Pill, Modal } from "./ui.jsx";
import { createScenario, validateScenario, updateScenario } from "../engine/scenario.js";
import { download } from "../engine/export.js";
import { normalizeScenario } from "../engine/benchmark-v2.js";
import { parseBenchmarkArchive } from "../engine/benchmark-import.js";
export default function Fleet({ d }) {
  const { draft, setDraft } = d;
  const [errors, setErrors] = useState([]);
  const [pending, setPending] = useState(null);
  const [archive, setArchive] = useState(null);
  const [caseFilter, setCaseFilter] = useState("");
  const [importing, setImporting] = useState(false);
  const input = useRef();
  const importRequest = useRef(0);
  useEffect(
    () => () => {
      importRequest.current++;
    },
    [],
  );
  const stocks = draft.zones.reduce(
    (a, z) => a + (Number.isFinite(z.stock) ? z.stock : 0),
    0,
  );
  const targets = draft.zones.reduce(
    (a, z) => a + (Number.isFinite(z.target) ? z.target : 0),
    0,
  );
  const edit = (id, key, value) => {
    setDraft((s) => {
      const zones = s.zones.map((z) =>
        z.id === id ? { ...z, [key]: value === "" ? NaN : Number(value) } : z,
      );
      const total = zones.reduce((sum, z) => sum + z.stock, 0);
      return {
        ...s,
        zones,
        scooterTotal: Number.isFinite(total) && total > 0 ? total : s.scooterTotal,
      };
    });
  };
  function save() {
    const candidate = { ...draft, scooterTotal: stocks };
    const v = validateScenario(candidate, { initial: true });
    setErrors(v.errors);
    if (!v.valid) {
      return;
    }
    if (d.sim?.elapsed > 0) {
      setPending(candidate);
    } else {
      apply(candidate);
    }
  }
  function apply(candidate) {
    if (d.load(candidate)) {
      setPending(null);
      d.setNotice({ kind: "success", text: "Changes saved", scope: "fleet" });
    }
  }
  function changeSettings(changes) {
    if (draft.benchmark) {
      setDraft(createScenario(changes));
      setErrors([]);
      return;
    }
    if (
      (changes.scooterTotal || changes.slot) &&
      (draft.zones.some(
        (z) =>
          !Number.isFinite(z.stock) ||
          !Number.isFinite(z.target) ||
          z.stock < 0 ||
          z.target < 0,
      ) ||
        stocks <= 0 ||
        targets <= 0)
    ) {
      setErrors(["Enter valid zone counts before changing the total or time slot."]);
      return;
    }
    setDraft((current) => updateScenario(current, changes));
    setErrors([]);
  }
  async function importFile(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) {
      return;
    }
    const request = ++importRequest.current;
    const currentRequest = () => request === importRequest.current;
    const zip = /\.zip$/i.test(f.name) || f.type === "application/zip";
    if (f.size > (zip ? 25 * 1024 * 1024 : 1000000)) {
      setImporting(false);
      setErrors([
        zip
          ? "Use a ZIP file smaller than 25 MB."
          : "Use a scenario JSON file smaller than 1 MB.",
      ]);
      return;
    }
    setImporting(true);
    try {
      if (zip) {
        const bytes = await f.arrayBuffer();
        if (!currentRequest()) return;
        const parsed = await parseBenchmarkArchive(bytes);
        if (!currentRequest()) return;
        const cases = parsed.cases.filter((item) => item.scenario);
        if (!cases.length) {
          throw Error(
            "This ZIP has no supported scenarios. Choose a v2 benchmark ZIP or a scenario JSON file.",
          );
        }
        setArchive(cases);
        setCaseFilter("");
        setDraft(structuredClone(cases[0].scenario));
        setErrors([]);
        return;
      }
      const text = await f.text();
      if (!currentRequest()) return;
      let s = JSON.parse(text);
      s = normalizeScenario(s.scenario ?? s);
      const v = validateScenario(s, { initial: true });
      if (s.vans?.some((v) => v.load !== 0)) {
        v.errors.push("Imported scenarios must start with empty vans.");
      }
      if (v.errors.length) {
        setErrors(v.errors);
        return;
      }
      s.scooterTotal = s.zones.reduce((a, z) => a + z.stock, 0);
      s.difficulty = s.difficulty ?? "medium";
      s.traffic = s.traffic ?? "normal";
      setDraft(s);
      setArchive(null);
      setCaseFilter("");
      setErrors([]);
    } catch (error) {
      if (!currentRequest()) return;
      setErrors([
        error instanceof SyntaxError
          ? "This file is not valid scenario JSON. Export a sample scenario to see the format."
          : error.message,
      ]);
    } finally {
      if (currentRequest()) setImporting(false);
    }
  }
  const visibleCases =
    archive?.filter((item) => item.id.toLowerCase().includes(caseFilter.toLowerCase())) ??
    [];
  return (
    <div className="content-page">
      <div className="page-tools">
        <div className="button-group">
          <input
            ref={input}
            hidden
            type="file"
            accept=".json,.zip,application/json,application/zip"
            onChange={importFile}
          />
          <Button
            icon={Upload}
            busy={importing}
            disabled={importing}
            onClick={() => input.current.click()}
          >
            {importing ? "Reading file…" : "Import scenario"}
          </Button>
          <Button
            icon={Download}
            onClick={() =>
              download("relay-scenario.json", JSON.stringify(draft, null, 2))
            }
          >
            Export scenario
          </Button>
        </div>
      </div>
      {archive && (
        <section className="benchmark-picker table-panel" aria-label="Benchmark cases">
          <div className="panel-heading">
            <h2>Benchmark cases</h2>
            <span>{archive.length} cases</span>
          </div>
          <div className="benchmark-picker-fields">
            <label>
              Find a case
              <input
                type="search"
                aria-label="Find a case"
                value={caseFilter}
                onChange={(event) => setCaseFilter(event.target.value)}
                placeholder="Enter a case ID"
              />
            </label>
            <label>
              Benchmark case
              <select
                aria-label="Benchmark case"
                value={draft.benchmark?.id ?? ""}
                onChange={(event) => {
                  const selected = archive.find((item) => item.id === event.target.value);
                  if (selected) {
                    setDraft(structuredClone(selected.scenario));
                    setErrors([]);
                  }
                }}
              >
                {!visibleCases.some((item) => item.id === draft.benchmark?.id) && (
                  <option value="">Choose a case</option>
                )}
                {visibleCases.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!visibleCases.length && (
            <p className="benchmark-empty">No cases match your search.</p>
          )}
        </section>
      )}
      <section className="setup-conditions" aria-label="Scenario settings">
        <h2>Scenario settings</h2>
        <ScenarioControls scenario={draft} onChange={changeSettings} disabled={d.busy} />
      </section>
      {errors.length > 0 && (
        <div role="alert" className="validation-errors">
          {errors.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </div>
      )}
      <section className="table-panel">
        <div className="panel-heading">
          <h2>Zone inventory</h2>
          {(stocks !== targets || stocks < 150 || stocks > 200) && (
            <span className="inventory-check">
              Stock {stocks} · Target {targets}
            </span>
          )}
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zone</th>
                <th>Area</th>
                <th>Current stock</th>
                <th>Target stock</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {draft.zones.map((z) => (
                <tr key={z.id}>
                  <td>
                    <strong>{z.name}</strong>
                    <small>{z.node}</small>
                  </td>
                  <td>{z.type}</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      step="1"
                      disabled={!!draft.benchmark}
                      aria-label={`${z.name} current stock`}
                      value={Number.isFinite(z.stock) ? z.stock : ""}
                      onChange={(e) => edit(z.id, "stock", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      step="1"
                      disabled={!!draft.benchmark}
                      aria-label={`${z.name} target stock`}
                      value={Number.isFinite(z.target) ? z.target : ""}
                      onChange={(e) => edit(z.id, "target", e.target.value)}
                    />
                  </td>
                  <td>
                    <Pill
                      tone={
                        z.stock === z.target
                          ? "neutral"
                          : z.stock > z.target
                            ? "teal"
                            : "coral"
                      }
                    >
                      {z.stock === z.target
                        ? "Balanced"
                        : `${Math.abs(z.stock - z.target)} ${z.stock > z.target ? "surplus" : "shortage"}`}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="table-panel van-settings">
        <div className="panel-heading">
          <h2>Van starting positions</h2>
        </div>
        <div className="van-settings-grid">
          {draft.vans.map((v) => (
            <label key={v.id}>
              <Truck size={21} color={v.color} />
              <strong>{v.name}</strong>
              <select
                aria-label={`${v.name} starting node`}
                value={v.node}
                disabled={!!draft.benchmark}
                onChange={(e) => {
                  setDraft((s) => ({
                    ...s,
                    vans: s.vans.map((x) =>
                      x.id === v.id ? { ...x, node: e.target.value } : x,
                    ),
                  }));
                }}
              >
                {draft.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.id}
                    {draft.zones.some((z) => z.node === n.id)
                      ? ` · ${draft.zones.find((z) => z.node === n.id).name}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      <div className="form-actions">
        <Button
          icon={RotateCcw}
          onClick={() => {
            setDraft(structuredClone(d.scenario));
            setErrors([]);
          }}
        >
          Discard edits
        </Button>
        <Button
          variant="primary"
          icon={Check}
          onClick={save}
          disabled={d.busy || importing}
        >
          Apply changes
        </Button>
      </div>
      {pending && (
        <Modal title="Start a new simulation?" onClose={() => setPending(null)}>
          <p className="restart-message">
            Applying these settings resets the current simulation progress.
          </p>
          <div className="restart-actions">
            <Button onClick={() => setPending(null)}>Keep editing</Button>
            <Button variant="primary" onClick={() => apply(pending)} disabled={d.busy}>
              Apply and restart
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
