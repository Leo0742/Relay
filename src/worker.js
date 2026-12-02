import { optimize } from "./engine/planner.js";
self.onmessage = ({ data }) => {
  try {
    const result = optimize(data.scenario, data.options);
    self.postMessage({ id: data.id, type: data.type, result });
  } catch (error) {
    self.postMessage({ id: data.id, type: data.type, error: error.message });
  }
};
