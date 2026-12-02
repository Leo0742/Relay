import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createScenario } from "../src/engine/scenario.js";
import { zipSync, strToU8 } from "fflate";

const root = new URL("../", import.meta.url);
const fixtures = resolve(
  process.env.RELAY_V2_CASES ??
    fileURLToPath(new URL("../tests/fixtures/v2/", import.meta.url)),
);
const archive = process.env.RELAY_V2_ARCHIVE;
const output =
  process.env.RELAY_V2_SCREENSHOTS ??
  fileURLToPath(new URL("../reports/browser-v2/", import.meta.url));
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  [
    new URL("../node_modules/vite/bin/vite.js", import.meta.url).pathname,
    "--host",
    "127.0.0.1",
    "--port",
    "4180",
    "--strictPort",
  ],
  { cwd: root, stdio: "ignore" },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch("http://127.0.0.1:4180")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((done) => setTimeout(done, 100));
  }
  if (!ready) throw Error("Vite did not start on port 4180.");
  browser = await chromium.launch({ headless: true });
  const desktop = { width: 1536, height: 1080 };
  const mobile = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport: desktop });
  const cleanScreenshot = async (name, viewport = desktop) => {
    await page.setViewportSize(viewport);
    await page.evaluate(async () => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.screenshot({
      path: `${output}/${name}`,
      fullPage: false,
      animations: "disabled",
    });
  };
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) errors.push(message.text());
  });
  await page.goto("http://127.0.0.1:4180");
  await expect(page).toHaveTitle(/Relay/);
  await expect(
    page.getByRole("heading", { name: "Operations", exact: true }),
  ).toBeVisible();
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  await page.getByRole("button", { name: "Benchmarks", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(
    page.getByText("Expected: 8.0 min · 4.9 km", { exact: true }),
  ).toBeVisible();
  await cleanScreenshot("v2-benchmarks-clean.png");
  for (const [title, id] of [
    ["Easy route", "easy_morning_s11"],
    ["Large city", "hard_morning_s44"],
    ["Road closure", "edge_closure_detour"],
  ]) {
    const card = page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    await card.getByRole("button", { name: "Open case", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Operations", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".mission-summary")).toContainText(id);
    await expect(
      page.getByRole("button", { name: "Start simulation", exact: true }),
    ).toBeEnabled();
    await expect(page.locator(".playback-time span")).toHaveText("0.0 min elapsed");
    await expect(
      page.getByRole("button", { name: "Pause simulation", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Benchmarks", exact: true }).click();
  }
  await cleanScreenshot("v2-benchmarks-mobile-clean.png", mobile);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Road closure", exact: true }) })
    .getByRole("button", { name: "Open case", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Operations", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Simulation speed")).toHaveValue("6");
  await expect(
    page.getByRole("button", { name: "Start simulation", exact: true }),
  ).toBeEnabled();
  await page.setViewportSize(desktop);
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page
    .locator("input[type=file]")
    .setInputFiles(resolve(fixtures, "edge_closure_detour.json"));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".benchmark-summary")).toContainText("edge_closure_detour");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start simulation", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".mission-summary")).toContainText("edge_closure_detour");
  await expect(page.locator(".scheduled-closures")).toContainText("1 min");
  const regression = await browser.newPage({ viewport: desktop });
  regression.on("pageerror", (error) => errors.push(error.message));
  await regression.goto("http://127.0.0.1:4180");
  await regression.getByRole("button", { name: "Edit setup", exact: true }).click();
  const uploadNative = (scenario) =>
    regression.locator("input[type=file]").setInputFiles({
      name: "native-scenario.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(scenario)),
    });
  const malformed = createScenario();
  malformed.benchmark = { version: 2, id: { bad: true } };
  await uploadNative(malformed);
  await expect(regression.getByRole("alert")).toContainText(
    "Benchmark details need a valid version 2 input and text case ID.",
  );
  await expect(
    regression.getByRole("heading", { name: "Scenario setup", exact: true }),
  ).toBeVisible();
  const liveNative = createScenario();
  liveNative.events = [{ at_minute: 2, edge_ids: [liveNative.edges[0].id] }];
  await uploadNative(liveNative);
  await regression.getByRole("button", { name: "Apply changes", exact: true }).click();
  await regression.getByRole("button", { name: "Operations", exact: true }).click();
  await regression.getByRole("button", { name: "Start simulation", exact: true }).click();
  await regression.getByRole("button", { name: "Edit setup", exact: true }).click();
  const unrelatedDraft = createScenario();
  unrelatedDraft.edges = unrelatedDraft.edges.map((edge) => ({
    ...edge,
    id: `custom-${edge.id}`,
  }));
  await uploadNative(unrelatedDraft);
  await regression.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(regression.locator(".scheduled-closures")).toContainText(
    "All scheduled road closures have taken place.",
  );
  await regression.getByRole("button", { name: "Edit setup", exact: true }).click();
  const draftDownload = regression.waitForEvent("download");
  await regression.getByRole("button", { name: "Export scenario", exact: true }).click();
  const draftFile = await draftDownload;
  const preservedDraft = JSON.parse(await readFile(await draftFile.path(), "utf8"));
  expect(preservedDraft.edges[0].id).toBe("custom-r0-1");
  expect(preservedDraft.blocked).toEqual([]);
  await regression.close();
  const slowImport = await browser.newPage({ viewport: desktop });
  slowImport.on("pageerror", (error) => errors.push(error.message));
  await slowImport.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise((done) => setTimeout(done, 750));
      const bytes = await read.call(this);
      window.relayImportReadFinished = true;
      return bytes;
    };
  });
  await slowImport.goto("http://127.0.0.1:4180");
  await slowImport.getByRole("button", { name: "Edit setup", exact: true }).click();
  const easyInput = await readFile(
    new URL("../src/examples/easy_morning_s11.json", import.meta.url),
    "utf8",
  );
  await slowImport.locator("input[type=file]").setInputFiles({
    name: "slow-cases.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({ "cases/easy.json": strToU8(easyInput) })),
  });
  await expect(
    slowImport.getByRole("button", { name: "Reading file…", exact: true }),
  ).toBeVisible();
  await slowImport.getByRole("button", { name: "Benchmarks", exact: true }).click();
  await slowImport
    .getByRole("article")
    .filter({
      has: slowImport.getByRole("heading", { name: "Road closure", exact: true }),
    })
    .getByRole("button", { name: "Open case", exact: true })
    .click();
  await expect(
    slowImport.getByRole("button", { name: "Start simulation", exact: true }),
  ).toBeEnabled();
  await expect
    .poll(() => slowImport.evaluate(() => window.relayImportReadFinished))
    .toBe(true);
  await slowImport.getByRole("button", { name: "Edit setup", exact: true }).click();
  await expect(slowImport.locator(".benchmark-summary strong")).toHaveText(
    "edge_closure_detour",
  );
  await slowImport.close();
  await expect(page.locator(".road-direction")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Export plan", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Benchmark solution · JSON/ }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByLabel("Simulation speed").selectOption("6");
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await expect(page.locator(".playback-time span")).not.toHaveText("0.0 min elapsed");
  await page.getByRole("button", { name: "Pause simulation", exact: true }).click();
  const pausedTime = await page.locator(".playback-time span").textContent();
  await page.waitForTimeout(300);
  await expect(page.locator(".playback-time span")).toHaveText(pausedTime);
  await page.getByLabel("Simulation speed").selectOption("600");
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await expect(page.getByRole("button", { name: "Completed", exact: true })).toBeVisible({
    timeout: 20000,
  });
  const metric = (name) =>
    page
      .locator(".metric")
      .filter({ has: page.getByText(name, { exact: true }) })
      .locator(".metric-value");
  await expect(metric("Zones balanced")).toHaveText("3 / 3");
  await expect(metric("Distance travelled")).toHaveText("4.9 km");
  await expect(metric("Elapsed time")).toHaveText("8.0 min");
  await expect(page.locator(".road-count")).toHaveText("8/10 roads open");
  await page.getByLabel("Road to reopen", { exact: true }).selectOption("X_D");
  await expect(
    page.getByText("This road is closed by the benchmark.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reopen road", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Reopen manual closures", exact: true }),
  ).toBeDisabled();
  const labelsInsideMap = () =>
    page.locator(".map-canvas").evaluate((canvas) => {
      const bounds = canvas.getBoundingClientRect();
      return [...canvas.querySelectorAll(".zone-label")].every((label) => {
        const rect = label.getBoundingClientRect();
        return (
          rect.top >= bounds.top &&
          rect.bottom <= bounds.bottom &&
          rect.left >= bounds.left &&
          rect.right <= bounds.right
        );
      });
    });
  expect(await labelsInsideMap()).toBe(true);
  await page.screenshot({ path: `${output}/v2-complete.png`, fullPage: true });
  await cleanScreenshot("v2-complete-clean.png");
  await cleanScreenshot("v2-complete-mobile-clean.png", mobile);
  await page.setViewportSize(desktop);
  await page.getByRole("button", { name: "Export plan", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: /Benchmark solution · JSON/ }).click();
  const file = await downloadEvent;
  expect(file.suggestedFilename()).toBe("edge_closure_detour-solution.json");
  const solution = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(Object.keys(solution)).toEqual(["routes"]);
  await writeFile(
    `${output}/edge_closure_detour-solution.json`,
    JSON.stringify(solution, null, 2),
  );
  expect(solution.routes).toHaveLength(2);
  expect(
    solution.routes
      .flatMap((route) => route.stops)
      .every((stop) => Array.isArray(stop.edge_ids)),
  ).toBe(true);
  expect(
    solution.routes
      .flatMap((route) => route.stops)
      .some((stop) => stop.edge_ids.includes("X_C")),
  ).toBe(true);
  await page.getByLabel("Road to close", { exact: true }).selectOption("A_X");
  await page.getByRole("button", { name: "Close road", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".road-count")).toHaveText("7/10 roads open");
  await page.getByRole("button", { name: "Reopen manual closures", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".road-count")).toHaveText("8/10 roads open");
  await expect(metric("Elapsed time")).toHaveText("8.0 min");
  await page.getByRole("button", { name: "Reset simulation", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start simulation", exact: true }),
  ).toBeEnabled();
  await expect(metric("Elapsed time")).toHaveText("0.0 min");
  await expect(page.locator(".road-count")).toHaveText("10/10 roads open");
  await expect(page.locator(".scheduled-closures")).toContainText("1 min");
  if (archive) {
    await page.getByRole("button", { name: "Edit setup", exact: true }).click();
    await page.locator("input[type=file]").setInputFiles(resolve(archive));
    await expect(page.getByLabel("Benchmark case", { exact: true })).toBeVisible({
      timeout: 30000,
    });
    await page.getByLabel("Find a case", { exact: true }).fill("edge_closure_detour");
    await page
      .getByLabel("Benchmark case", { exact: true })
      .selectOption("edge_closure_detour");
    await expect(page.locator(".benchmark-summary")).toContainText("edge_closure_detour");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.screenshot({ path: `${output}/v2-archive.png`, fullPage: true });
    await cleanScreenshot("v2-setup-clean.png");
    await cleanScreenshot("v2-setup-mobile-clean.png", mobile);
    await page.setViewportSize(desktop);
    await page.getByLabel("Find a case", { exact: true }).fill("hard_morning_s44");
    await page
      .getByLabel("Benchmark case", { exact: true })
      .selectOption("hard_morning_s44");
    await expect(page.locator(".table-panel tbody tr")).toHaveCount(52);
    await expect(page.locator(".benchmark-summary")).toContainText("hard_morning_s44");
    await page.getByRole("button", { name: "Apply changes", exact: true }).click();
    await page.getByRole("button", { name: "Operations", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Start simulation", exact: true }),
    ).toBeEnabled();
    await expect(page.locator(".zone-marker")).toHaveCount(52);
    await page.getByRole("button", { name: "Start simulation", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Completed", exact: true }),
    ).toBeVisible({ timeout: 60000 });
    await expect(metric("Zones balanced")).toHaveText("52 / 52");
    await page.screenshot({ path: `${output}/v2-hard-complete.png`, fullPage: true });
    await cleanScreenshot("v2-hard-complete-clean.png");
    await cleanScreenshot("v2-hard-mobile-clean.png", mobile);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await labelsInsideMap()).toBe(true);
  await page.screenshot({ path: `${output}/v2-mobile.png`, fullPage: true });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
  console.log(
    `PASS: three bundled benchmark menu cases, mobile one-click load, raw v2 import, scheduled replan, exact control metrics, solution download, reset${archive ? ", ZIP case selection" : ""}, mobile layout. Screenshots: ${output}`,
  );
} finally {
  await browser?.close();
  server.kill();
}
