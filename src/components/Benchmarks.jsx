import { Route, MapPin, Building2 } from "lucide-react";
import { Button } from "./ui.jsx";
import control from "../examples/edge_closure_detour.json";
import easy from "../examples/easy_morning_s11.json";
import hard from "../examples/hard_morning_s44.json";

const cases = [
  {
    input: control,
    title: "Road closure",
    icon: Route,
    note: "A road closes after 1 minute.",
    expected: "Expected: 8.0 min · 4.9 km",
  },
  {
    input: easy,
    title: "Easy route",
    icon: MapPin,
    note: "One road closes during the run.",
  },
  {
    input: hard,
    title: "Large city",
    icon: Building2,
    note: "Two roads close during the run.",
  },
];

export default function Benchmarks({ busy, onOpen }) {
  return (
    <div className="content-page benchmarks-page">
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
            <Button variant="primary" disabled={busy} onClick={() => onOpen(input)}>
              Open case
            </Button>
          </article>
        ))}
      </div>
    </div>
  );
}
