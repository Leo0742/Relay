import { useState, useRef, useEffect, useCallback } from "react";
import { createScenario, validateScenario } from "./engine/scenario.js";
import { normalizeScenario } from "./engine/benchmark-v2.js";
import {
  createSimulation,
  advance,
  replanSnapshot,
  attachPlan,
} from "./engine/simulation.js";
function canShareRoadClosures(left, right) {
  return (
    left.benchmark?.id === right.benchmark?.id &&
    left.edges.length === right.edges.length &&
    left.edges.every((edge, index) => edge.id === right.edges[index].id)
  );
}
function restored() {
  try {
    const value = JSON.parse(localStorage.getItem("relay-scenario-v1"));
    if (
      value &&
      validateScenario(value, { initial: true }).valid &&
      value.vans.every((v) => v.load === 0)
    ) {
      return value;
    }
  } catch {
    // Use the default scenario if saved data cannot be read.
  }
  return createScenario();
}
export default function useDispatch() {
  const [scenario, setScenario] = useState(restored);
  const [draft, setDraft] = useState(() => structuredClone(scenario));
  const [plan, setPlan] = useState(null);
  const [planScenario, setPlanScenario] = useState(null);
  const [sim, setSim] = useState(null);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(60);
  const [notice, setNoticeState] = useState(null);
  const noticeSequence = useRef(0);
  const setNotice = useCallback((update) => {
    const id = ++noticeSequence.current;
    setNoticeState((current) => {
      const next = typeof update === "function" ? update(current) : update;
      return next === current ? current : next ? { ...next, id } : null;
    });
  }, []);
  const worker = useRef(null);
  const seq = useRef(0);
  const active = useRef(null);
  const handledEvent = useRef(null);
  const submit = useCallback((s, mode = "initial", current = null, resume = false) => {
    setRunning(false);
    setBusy(true);
    setNotice(null);
    const id = ++seq.current;
    active.current = { id, scenario: s, mode, sim: current, resume };
    worker.current?.postMessage({
      id,
      type: "optimize",
      scenario: s,
      options: { iterations: 650, seed: 14 },
    });
  }, []);
  useEffect(() => {
    const w = new Worker(new URL("./worker.js", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    w.onmessage = ({ data }) => {
      // Ignore replies from an older planning request.
      const job = active.current;
      if (!job || data.id !== job.id) {
        return;
      }
      setBusy(false);
      if (data.error) {
        setNotice({ kind: "error", text: data.error });
        return;
      }
      const p = data.result;
      setPlan(p);
      setPlanScenario(job.scenario);
      setSim(
        job.mode === "replan"
          ? attachPlan(job.sim, p, job.scenario)
          : createSimulation(job.scenario, p),
      );
      if (!p.feasible) {
        setNotice({
          kind: "error",
          text: `Some zones cannot be balanced with these road closures. ${p.unresolved} unresolved inventory units. Reopen a road to continue.`,
        });
      } else if (!p.onTime) {
        setNotice({
          kind: "error",
          text: "The plan resolves demand but exceeds the next time-slot deadline. Add vans or reopen roads.",
        });
      } else if (["replan", "road-change"].includes(job.mode)) {
        setNotice({
          kind: "success",
          text: "Routes updated",
          scope: "operations",
        });
      }
      if (job.resume && p.feasible) {
        setRunning(true);
      }
    };
    w.onerror = () => {
      setBusy(false);
      setRunning(false);
      setNotice({
        kind: "error",
        text: "The planning worker stopped. Reload the page to restart.",
      });
    };
    submit(scenario);
    return () => w.terminate();
  }, [submit]);
  useEffect(() => {
    if (notice?.kind !== "success") {
      return;
    }
    const timer = setTimeout(() => {
      setNotice((current) => (current === notice ? null : current));
    }, 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!running) {
      return;
    }
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = ((Math.min(now - previous, 500) / 1000) * speed) / 60;
      previous = now;
      setSim((s) => (s ? advance(s, dt) : s));
    }, 100);
    return () => clearInterval(timer);
  }, [running, speed]);
  useEffect(() => {
    if (sim?.status === "completed" || sim?.status === "infeasible") {
      setRunning(false);
    }
  }, [sim?.status]);
  useEffect(() => {
    if (sim?.status !== "replan" || busy) {
      return;
    }
    const event = `${sim.nextEvent}:${sim.elapsed}`;
    if (handledEvent.current === event) {
      return;
    }
    handledEvent.current = event;
    const blocked = [...sim.blocked];
    setScenario((current) => ({ ...current, blocked }));
    setDraft((current) =>
      canShareRoadClosures(current, scenario)
        ? { ...current, blocked: [...blocked] }
        : current,
    );
    submit(replanSnapshot(scenario, sim, blocked), "replan", sim, running);
  }, [sim, busy, running, scenario, submit]);
  const load = useCallback(
    (input) => {
      let s;
      try {
        s = normalizeScenario(input);
      } catch (error) {
        setNotice({ kind: "error", text: error.message });
        return false;
      }
      const v = validateScenario(s, { initial: true });
      if (!v.valid) {
        setNotice({ kind: "error", text: v.errors.join(" ") });
        return false;
      }
      active.current = null;
      handledEvent.current = null;
      setScenario(s);
      setDraft(structuredClone(s));
      setPlan(null);
      setSim(null);
      try {
        localStorage.setItem("relay-scenario-v1", JSON.stringify(s));
      } catch {
        // The app can still run when browser storage is unavailable.
      }
      submit(s);
      return true;
    },
    [submit],
  );
  const updateRoads = (blocked) => {
    if (busy) {
      return;
    }
    setScenario((s) => ({ ...s, blocked }));
    setDraft((current) =>
      canShareRoadClosures(current, scenario)
        ? { ...current, blocked: [...blocked] }
        : current,
    );
    // Replan from the actual van positions and loads after playback starts.
    if (sim && sim.elapsed > 0) {
      submit(replanSnapshot(scenario, sim, blocked), "replan", sim);
    } else {
      submit({ ...scenario, blocked }, "road-change");
    }
  };
  const protectedRoads = scenario.benchmark
    ? [
        ...new Set(
          (sim?.events ?? [])
            .slice(0, sim?.nextEvent ?? 0)
            .flatMap((event) => event.edge_ids),
        ),
      ]
    : [];
  const closeRoad = (id) => {
    if (scenario.blocked.includes(id) && protectedRoads.includes(id)) {
      setNotice({ kind: "error", text: "This road is closed by the benchmark." });
      return;
    }
    updateRoads(
      scenario.blocked.includes(id)
        ? scenario.blocked.filter((x) => x !== id)
        : [...scenario.blocked, id],
    );
  };
  const reopenAllRoads = () => {
    if (scenario.blocked.some((id) => !protectedRoads.includes(id))) {
      updateRoads([...protectedRoads]);
    }
  };
  const reset = () => {
    const initial =
      scenario.benchmark?.version === 2 ? { ...scenario, blocked: [] } : scenario;
    handledEvent.current = null;
    setScenario(initial);
    setDraft((current) =>
      current.benchmark?.id === initial.benchmark?.id && initial.benchmark
        ? { ...current, blocked: [] }
        : current,
    );
    submit(initial);
    setSim(null);
    setPlan(null);
  };
  return {
    scenario,
    plan,
    planScenario,
    sim,
    busy,
    running,
    setRunning,
    speed,
    setSpeed,
    notice,
    setNotice,
    draft,
    setDraft,
    reopenAllRoads,
    load,
    closeRoad,
    protectedRoads,
    reset,
  };
}
