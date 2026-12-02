import { ArrowRight, Route, MapPin, Building2 } from "lucide-react";
import { Button } from "./ui.jsx";
import control from "../examples/edge_closure_detour.json";
import easy from "../examples/easy_morning_s11.json";
import hard from "../examples/hard_morning_s44.json";

const cases = [
  {
    input: control,
    title: "Road closure",
    icon: Route,
    note: "Two roads close at 1 min. Routes update automatically.",
    expected: "Expected: 8.0 min · 4.9 km",
  },
  {
    input: easy,
    title: "Easy route",
    icon: MapPin,
    note: "A small case with seven zones and one scheduled road closure.",
  },
  {
    input: hard,
    title: "Large city",
    icon: Building2,
    note: "A larger case with 52 zones, five vans and two scheduled closures.",
  },
];

export default function Benchmarks({ busy, onOpen }) {
  return (
    <div className="content-page benchmarks-page">
      <p className="benchmarks-intro">
        Open a shared case, then press Start simulation. Each case starts paused.
      </p>
      <div className="benchmark-cards">
        {cases.map(({ input, title, icon: Icon, note, expected }) => (
          <article className="benchmark-card" key={input.id}>
            <span className="benchmark-card-icon">
              <Icon size={24} />
            </span>
            <h2>{title}</h2>
            <p className="benchmark-case-id">{input.id}</p>
            <p className="benchmark-card-size">
              {input.stations.length} zones · {input.trucks.length} vans ·{" "}
              {input.stations.reduce((sum, zone) => sum + zone.available, 0)} scooters
            </p>
            <p className="benchmark-card-note">{note}</p>
            {expected && <p className="benchmark-expected">{expected}</p>}
            <Button
              variant="primary"
              icon={ArrowRight}
              disabled={busy}
              onClick={() => onOpen(input)}
            >
              Open case
            </Button>
          </article>
        ))}
      </div>
      <p className="benchmarks-footer">
        Have another case? Import a JSON or ZIP file in Scenario setup.
      </p>
    </div>
  );
}
