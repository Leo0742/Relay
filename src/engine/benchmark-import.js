import { unzipSync } from "fflate";
import { validateScenario } from "./scenario.js";
import { validatePortableCase } from "./portable-benchmark.js";
import { isBenchmarkV2, importBenchmarkV2 } from "./benchmark-v2.js";
const MAX_ZIP = 25 * 1024 * 1024;
const MAX_JSON = 1024 * 1024;
const MAX_TOTAL = 128 * 1024 * 1024;
const MAX_CASES = 2000;
const decoder = new TextDecoder("utf-8", { fatal: true });
const cleanPath = (name) => {
  if (
    typeof name !== "string" ||
    name.startsWith("/") ||
    name.includes("\\") ||
    name.split("/").some((p) => p === ".." || p === ".")
  ) {
    throw Error("ZIP contains an unsafe file path.");
  }
  return name;
};
const json = (bytes, name) => {
  try {
    return JSON.parse(decoder.decode(bytes).replace(/^\uFEFF/, ""));
  } catch {
    throw Error(`${name}: invalid JSON.`);
  }
};
function entry(input, name, index = 0) {
  if (isBenchmarkV2(input)) {
    return {
      id: input.id,
      label: input.id,
      format: "graph-v2",
      input,
      scenario: importBenchmarkV2(input),
      difficulty: input.difficulty ?? "custom",
      slot: input.period,
    };
  }
  if (input?.distance_model === "euclidean_km" || input?.stations || input?.trucks) {
    const check = validatePortableCase(input);
    if (!check.valid) {
      throw Error(`${name}: ${check.errors.join(" ")}`);
    }
    return {
      id: input.id,
      label: input.id,
      format: "portable-v1",
      input,
      difficulty: input.difficulty ?? "custom",
      slot: input.period,
    };
  }
  const scenario = input?.scenario ?? input;
  if (scenario?.nodes && scenario?.zones && scenario?.vans) {
    const check = validateScenario(scenario, { initial: true });
    if (!check.valid) {
      throw Error(`${name}: ${check.errors.join(" ")}`);
    }
    const id = input?.id ?? name.replace(/\.json$/i, "") + (index ? `-${index}` : "");
    if (typeof id !== "string" || !id || id.length > 240) {
      throw Error(`${name}: invalid case id.`);
    }
    return {
      id,
      label: typeof input.label === "string" ? input.label.slice(0, 240) : id,
      format: "relay",
      scenario,
      live: input.live ?? input.liveIncident ?? false,
      difficulty: scenario.difficulty ?? "custom",
      slot: scenario.slot,
    };
  }
  return null;
}
export async function parseBenchmarkArchive(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length > MAX_ZIP) {
    throw Error("ZIP is too large. Maximum size is 25 MB.");
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw Error("Choose a valid ZIP archive.");
  }
  let files;
  let decodedSize = 0;
  const seen = new Set();
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (
          !f.name.toLowerCase().endsWith(".json") ||
          /(^|\/)(__MACOSX|results|reference|node_modules)\//i.test(f.name)
        ) {
          return false;
        }
        cleanPath(f.name);
        if (f.name.split("/").some((p) => p.startsWith("."))) {
          return false;
        }
        if (seen.has(f.name)) {
          throw Error("ZIP contains duplicate file paths.");
        }
        seen.add(f.name);
        if (f.originalSize > MAX_JSON) {
          throw Error(`${f.name}: JSON file exceeds 1 MB.`);
        }
        decodedSize += f.originalSize;
        if (decodedSize > MAX_TOTAL || seen.size > MAX_CASES + 10) {
          throw Error("ZIP contains too much benchmark data.");
        }
        return true;
      },
    });
  } catch (error) {
    throw Error(`Cannot read ZIP: ${error.message}`);
  }
  const names = Object.keys(files);
  const manifests = names.filter((n) => n.split("/").at(-1) === "manifest.json");
  const cases = [];
  let verified = false;
  const add = (input, name) => {
    const inputs = Array.isArray(input) ? input : [input];
    for (let i = 0; i < inputs.length; i++) {
      const c = entry(inputs[i], name, i);
      if (c) {
        cases.push(c);
      } else if (/(^|\/)cases\//i.test(name)) {
        throw Error(`${name}: unsupported benchmark case format.`);
      }
    }
  };
  if (manifests.length > 1) {
    throw Error("ZIP contains more than one benchmark manifest.");
  }
  if (manifests.length) {
    const path = manifests[0];
    const manifest = json(files[path], path);
    const prefix = path.slice(0, path.lastIndexOf("/") + 1);
    if (
      ![1, 2].includes(manifest.version) ||
      !Array.isArray(manifest.cases) ||
      manifest.cases.length < 1 ||
      manifest.cases.length > MAX_CASES
    ) {
      throw Error("Invalid benchmark manifest.");
    }
    if (
      manifest.total_cases !== undefined &&
      manifest.total_cases !== manifest.cases.length
    ) {
      throw Error("Manifest case count does not match.");
    }
    for (const item of manifest.cases) {
      if (!item || typeof item.file !== "string") {
        throw Error("Manifest case is missing its file path.");
      }
      const full = prefix + cleanPath(item.file);
      if (!files[full]) {
        throw Error(`Missing benchmark file: ${item.file}.`);
      }
      if (item.sha256 !== undefined) {
        if (typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(item.sha256)) {
          throw Error(`${item.file}: invalid checksum.`);
        }
        const digest = Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", files[full])),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
        if (digest !== item.sha256.toLowerCase()) {
          throw Error(`${item.file}: checksum mismatch.`);
        }
      }
      const parsed = json(files[full], full);
      if (item.id !== undefined && parsed.id !== item.id) {
        throw Error(`${item.file}: case id does not match manifest.`);
      }
      add(parsed, full);
    }
    verified = manifest.cases.every((c) => typeof c.sha256 === "string");
  } else {
    const inCases = names.filter((n) => /(^|\/)cases\//i.test(n));
    for (const name of (inCases.length ? inCases : names).sort()) {
      add(json(files[name], name), name);
    }
  }
  if (!cases.length) {
    throw Error("No benchmark scenarios found in the ZIP.");
  }
  if (cases.length > MAX_CASES) {
    throw Error("Use at most 2,000 benchmark scenarios.");
  }
  const ids = new Set();
  for (const c of cases) {
    if (ids.has(c.id)) {
      throw Error(`Duplicate case id: ${c.id}.`);
    }
    ids.add(c.id);
  }
  return { cases, verified, formats: [...new Set(cases.map((c) => c.format))] };
}
