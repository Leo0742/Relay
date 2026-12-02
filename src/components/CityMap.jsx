import { useMemo, useState, useEffect, useRef } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { roadName } from "./roadLabels.js";
import { vanPosition } from "../engine/simulation.js";
export default function CityMap({
  scenario,
  plan,
  sim,
  selectedVan,
  onSelectVan,
  selectedZone,
  onSelectZone,
  roadMode,
  onRoad,
  selectedRoad,
  disabled = false,
  onCancelRoad,
  protectedRoads = [],
}) {
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState({ width: 1000, height: 700 });
  const viewHeight = 700;
  const compact = viewport.width < 760;
  const pixelsPerUnit = Math.max(
    0.1,
    Math.min(viewport.width / 1000, viewport.height / 700) * zoom,
  );
  const container = useRef(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setViewport((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height },
        );
      }
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const nodes = useMemo(
    () => new Map(scenario.nodes.map((n) => [n.id, n])),
    [scenario.nodes, viewHeight],
  );
  const closed = new Set(scenario.blocked);
  const routeLines = useMemo(
    () =>
      plan?.routes.map((r) => ({
        id: r.vanId,
        color: r.color,
        points: r.stops
          .flatMap((st) => st.path.nodes)
          .map((id) => {
            const n = nodes.get(id);
            return `${n.x},${n.y}`;
          })
          .join(" "),
      })) ?? [],
    [plan, nodes],
  );
  return (
    <>
      <div ref={container} className={`map-canvas ${roadMode ? "road-mode" : ""}`}>
        <svg
          viewBox={`${500 - 500 / zoom} ${viewHeight / 2 - viewHeight / 2 / zoom} ${1000 / zoom} ${viewHeight / zoom}`}
          role="group"
          aria-label={`Interactive city map. ${scenario.edges.some((edge) => edge.directed) ? "Arrows show the allowed direction on one-way roads. " : ""}Select a zone for inventory details, a van for its route, or a road to select it before closing or reopening it.`}
        >
          <defs>
            <pattern
              id="blocks"
              width="76"
              height="62"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-9)"
            >
              <rect width="76" height="62" fill="#edf0f2" />
              <rect x="8" y="8" width="58" height="43" rx="5" fill="#e3e8eb" />
              <path d="M0 0H76M0 0V62" stroke="white" strokeWidth="7" />
            </pattern>
            <filter id="marker-shadow">
              <feDropShadow
                dx="0"
                dy="2"
                stdDeviation="3"
                floodColor="#18323b"
                floodOpacity=".18"
              />
            </filter>
          </defs>
          <g transform={`scale(1 ${viewHeight / 700})`}>
            <rect width="1000" height="700" fill="url(#blocks)" />
            {!scenario.benchmark && (
              <g>
                <path
                  d="M390 -30C420 80 505 80 490 190S475 290 510 360S540 440 480 530S510 670 590 740"
                  fill="none"
                  stroke="#b5e0ef"
                  strokeWidth="65"
                />
                <path
                  d="M-30 360Q70 300 120 355T190 490L135 570L-20 530Z"
                  fill="#cee6d4"
                />
                <path d="M760 390L900 400L955 510L845 555L760 490Z" fill="#cde4d2" />
                <path d="M610 30L715 25L730 125L650 170L600 110Z" fill="#d4e7d5" />
                <g opacity=".6" fill="#719b7b">
                  <circle cx="65" cy="403" r="10" />
                  <circle cx="110" cy="470" r="12" />
                  <circle cx="810" cy="455" r="11" />
                  <circle cx="873" cy="470" r="13" />
                  <circle cx="670" cy="90" r="12" />
                </g>
              </g>
            )}
          </g>
          {scenario.edges.map((e) => {
            const a = nodes.get(e.a);
            const b = nodes.get(e.b);
            return (
              <g key={e.id}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#d5dfe2"
                  strokeWidth="17"
                />
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={closed.has(e.id) ? "#fbe1df" : "#fff"}
                  strokeWidth="12"
                />
                {e.arterial && !closed.has(e.id) && (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={scenario.traffic === "heavy" ? "#e6ae79" : "#e6d8ac"}
                    strokeDasharray="4 6"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })}
          {!scenario.benchmark && (
            <g
              transform={`scale(1 ${viewHeight / 700})`}
              fill="#81969e"
              fontSize="13"
              fontWeight="600"
              letterSpacing="2"
            >
              <text x="170" y="165">
                NORTH QUARTER
              </text>
              <text x="645" y="312">
                CITY CENTRE
              </text>
              <text x="180" y="570">
                SOUTH BANK
              </text>
              <text x="790" y="580">
                ARTS DISTRICT
              </text>
              <text x="490" y="320" fill="#68a6c0" transform="rotate(74 490 320)">
                RIVER AVON
              </text>
            </g>
          )}
          {routeLines.map((r, i) => (
            <polyline
              key={r.id}
              points={r.points}
              fill="none"
              stroke={r.color}
              strokeWidth={selectedVan === r.id ? 4 : 2.4}
              vectorEffect="non-scaling-stroke"
              strokeDasharray={i === 1 ? "9 4" : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={selectedVan && selectedVan !== r.id ? 0.35 : 0.85}
              style={{ pointerEvents: "none" }}
            />
          ))}
          {scenario.edges.map((e) => {
            const a = nodes.get(e.a);
            const b = nodes.get(e.b);
            const blocked = closed.has(e.id);
            const unavailable =
              disabled ||
              (roadMode && blocked !== (roadMode === "reopen")) ||
              (roadMode === "reopen" && protectedRoads.includes(e.id));
            return (
              <g key={e.id} className="road-segment">
                {e.directed && (
                  <path
                    className="road-direction"
                    d="M-6-4L0 0L-6 4"
                    transform={`translate(${a.x + (b.x - a.x) * 0.62},${a.y + (b.y - a.y) * 0.62}) rotate(${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI}) scale(${1 / pixelsPerUnit})`}
                    fill="none"
                    stroke={blocked ? "#b9615b" : "#4a777f"}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />
                )}
                <line
                  className="road-hover"
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#087f78"
                  strokeWidth="9"
                  opacity="0"
                  pointerEvents="none"
                />
                {e.id === selectedRoad && (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#087f78"
                    strokeWidth="17"
                    opacity=".3"
                    pointerEvents="none"
                  />
                )}
                {blocked && (
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#dc655e"
                    strokeWidth="6"
                    strokeDasharray="8 6"
                    pointerEvents="none"
                  />
                )}
                {
                  <line
                    role="button"
                    tabIndex={unavailable || !roadMode ? -1 : 0}
                    aria-disabled={!!unavailable}
                    pointerEvents={unavailable ? "none" : undefined}
                    aria-pressed={e.id === selectedRoad}
                    data-road-id={e.id}
                    aria-label={`Select ${roadName(e, scenario)} (${e.id})`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="transparent"
                    strokeWidth="28"
                    vectorEffect="non-scaling-stroke"
                    className="road-hit"
                    onClick={() => !unavailable && onRoad(e.id)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        if (!unavailable) {
                          onRoad(e.id);
                        }
                      }
                    }}
                  >
                    <title>
                      {roadName(e, scenario)} · {e.km.toFixed(2)} km
                    </title>
                  </line>
                }
                {blocked && (
                  <g pointerEvents="none">
                    <circle
                      cx={(a.x + b.x) / 2}
                      cy={(a.y + b.y) / 2}
                      r="12"
                      fill="#d95750"
                    />
                    <path
                      d={`M${(a.x + b.x) / 2 - 5} ${(a.y + b.y) / 2}h10`}
                      stroke="white"
                      strokeWidth="3"
                    />
                  </g>
                )}
              </g>
            );
          })}
          {scenario.benchmark &&
            scenario.nodes
              .filter((node) => !scenario.zones.some((zone) => zone.node === node.id))
              .map((node) => (
                <g key={node.id} pointerEvents="none">
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={4 / pixelsPerUnit}
                    fill="#718e98"
                    stroke="white"
                    strokeWidth={1.5 / pixelsPerUnit}
                  />
                  <text
                    x={node.x + 8 / pixelsPerUnit}
                    y={node.y - 8 / pixelsPerUnit}
                    fontSize={11 / pixelsPerUnit}
                    fill="#435e69"
                    paintOrder="stroke"
                    stroke="white"
                    strokeWidth={3 / pixelsPerUnit}
                  >
                    {node.id}
                  </text>
                </g>
              ))}
          {scenario.zones.map((z, i) => {
            const n = nodes.get(z.node);
            const stock = sim?.inventory[i] ?? z.stock;
            const delta = stock - z.target;
            const color = delta > 0 ? "#10a79b" : delta < 0 ? "#ee8276" : "#97a6ae";
            const selected = selectedZone === z.id;
            const aliases = {
              "North homes": "North homes",
              "Oak quarter": "Oak quarter",
              "Central station": "Station",
              "West residences": "West homes",
              University: "University",
              "Business district": "Business",
              "Riverside homes": "Riverside",
              "Market square": "Market",
              "South residences": "South homes",
              "City park": "Park",
              "Garden quarter": "Gardens",
              "Arts district": "Arts",
            };
            if (viewport.width < 320) {
              Object.assign(aliases, {
                "North homes": "North",
                "Oak quarter": "Oak",
                "West residences": "West",
                University: "Uni",
                "South residences": "South",
              });
            }
            const label = compact
              ? (aliases[z.name] ??
                (z.name.length > 14 ? z.name.slice(0, 13) + "…" : z.name))
              : z.name;
            const fontSize = compact
              ? (viewport.width < 600 ? 12 : 13) / pixelsPerUnit
              : Math.max(17, 14 / pixelsPerUnit);
            const labelWidth = label.length * fontSize * 0.56 + 12 / pixelsPerUnit;
            const labelHeight = (compact ? 18 : 24) / pixelsPerUnit;
            const labelX = Math.max(
              6 / pixelsPerUnit,
              Math.min(
                1000 - labelWidth - 6 / pixelsPerUnit,
                compact || scenario.benchmark
                  ? n.x - labelWidth / 2
                  : n.x > 830
                    ? n.x - labelWidth - 15
                    : n.x + 15,
              ),
            );
            const labelY = Math.max(
              6 / pixelsPerUnit,
              Math.min(
                700 - labelHeight - 6 / pixelsPerUnit,
                n.y - (compact ? 27 : 40) / pixelsPerUnit,
              ),
            );
            return (
              <g
                key={z.id}
                role="button"
                tabIndex={0}
                aria-label={`${z.name}: ${stock} scooters, target ${z.target}`}
                onClick={() => onSelectZone(z.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectZone(z.id);
                  }
                }}
                className="zone-marker"
              >
                <circle
                  cx={n.x}
                  cy={n.y}
                  className="zone-halo"
                  r={(selected ? 17 : 13) / pixelsPerUnit}
                  fill={color}
                  opacity=".13"
                />
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={(compact ? 6 : 8) / pixelsPerUnit}
                  fill={color}
                  stroke="white"
                  strokeWidth={2 / pixelsPerUnit}
                  filter="url(#marker-shadow)"
                />
                <rect
                  x={labelX}
                  y={labelY}
                  width={labelWidth}
                  height={labelHeight}
                  rx={5 / pixelsPerUnit}
                  fill="white"
                  opacity=".94"
                  stroke={selected ? "#008b83" : "#e1e7e9"}
                  strokeWidth={0.7 / pixelsPerUnit}
                />
                <text
                  className="zone-label"
                  x={labelX + 6 / pixelsPerUnit}
                  y={labelY + labelHeight * 0.72}
                  fontSize={fontSize}
                  fontWeight="600"
                  fill="#2d414c"
                >
                  {label}
                </text>
                <rect
                  x={n.x - 19 / pixelsPerUnit}
                  y={n.y + 8 / pixelsPerUnit}
                  width={38 / pixelsPerUnit}
                  height={16 / pixelsPerUnit}
                  rx={5 / pixelsPerUnit}
                  fill="white"
                  opacity=".96"
                />
                <text
                  x={n.x}
                  y={n.y + 20 / pixelsPerUnit}
                  fontSize={(compact ? 11.5 : 13) / pixelsPerUnit}
                  fontWeight="700"
                  textAnchor="middle"
                  fill={delta === 0 ? "#607780" : delta > 0 ? "#008a80" : "#cc6359"}
                >
                  {delta > 0 ? "+" : ""}
                  {delta === 0 ? "✓" : delta}
                </text>
              </g>
            );
          })}
          {(sim?.vans ?? scenario.vans).map((v, i) => {
            const original = sim ? vanPosition(v, scenario.nodes) : null;
            const p = original
              ? { ...original, y: (original.y * viewHeight) / 700 }
              : nodes.get(v.node);
            return (
              <g
                key={v.id}
                role="button"
                tabIndex={0}
                aria-label={`Show ${v.name} route`}
                className="van-marker"
                onClick={() => onSelectVan(v.id)}
                onKeyDown={(e) => e.key === "Enter" && onSelectVan(v.id)}
                transform={`translate(${p.x},${p.y}) scale(${Math.max(1, 0.78 / pixelsPerUnit)})`}
                filter="url(#marker-shadow)"
              >
                <rect
                  x="-26"
                  y="-16"
                  width="52"
                  height="32"
                  rx="9"
                  fill={v.color}
                  stroke="white"
                  strokeWidth="2.5"
                />
                <path
                  d="M-18-5h12v10h-14v-6l2-4zm12 3h5l3 4v3h-8"
                  stroke="white"
                  fill="none"
                  strokeWidth="1.5"
                />
                <circle cx="-15" cy="6" r="2" fill="white" />
                <circle cx="-2" cy="6" r="2" fill="white" />
                <text
                  x="12"
                  y="5"
                  textAnchor="middle"
                  fill="white"
                  fontSize="15"
                  fontWeight="700"
                >
                  {String(i + 1).padStart(2, "0")}
                </text>
              </g>
            );
          })}
        </svg>
        {roadMode && (
          <div className="map-hint">
            <span>
              {roadMode === "reopen" ? "Select a closed road" : "Select an open road"}
            </span>
            <button onClick={onCancelRoad} aria-label="Cancel map selection">
              Cancel
            </button>
          </div>
        )}
      </div>
      <div className="zoom-controls">
        <button
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(1.8, z + 0.2))}
          disabled={zoom >= 1.8}
        >
          <Plus size={17} />
        </button>
        <button
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(1, z - 0.2))}
          disabled={zoom <= 1}
        >
          <Minus size={17} />
        </button>
        <button aria-label="Fit city map" onClick={() => setZoom(1)}>
          <LocateFixed size={17} />
        </button>
      </div>
    </>
  );
}
