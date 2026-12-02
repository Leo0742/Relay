import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createScenario, SLOTS } from "../src/engine/scenario.js";
const out = new URL("../docs/screenshots/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const { spawn } = await import("node:child_process");
const server = spawn(
  process.execPath,
  [
    new URL("../node_modules/vite/bin/vite.js", import.meta.url).pathname,
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4173",
    "--strictPort",
  ],
  { stdio: "ignore", cwd: new URL("../", import.meta.url) },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch("http://127.0.0.1:4173/");
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) {
    throw Error("Preview server did not start on port 4173.");
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1536, height: 1024 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
    }
  });
  await page.goto("http://127.0.0.1:4173/");
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("heading", { name: "Operations", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".metric-value").nth(2)).not.toHaveText("—");
  const metric = (label) =>
    page
      .locator(".metric")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator(".metric-value");
  await expect(metric("Elapsed time")).toHaveText("0.0 min");
  await expect(metric("Distance travelled")).toHaveText("0.0 km");
  await expect(metric("Scooters to move")).not.toHaveText("0");
  await expect(page.locator(".van-stop-progress").first()).toHaveText(/^0 of \d+ stops$/);
  await expect(
    page.getByRole("button", { name: "Optimize routes", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Time slot", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Edit setup", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Scenario setup", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".info-band")).toHaveCount(0);
  await expect(page.getByText("Totals match", { exact: true })).toHaveCount(0);
  await expect(page.locator(".inventory-check")).toHaveCount(0);
  await page.getByLabel("Number of vans", { exact: true }).selectOption("5");
  await page.getByLabel("Traffic level", { exact: true }).selectOption("heavy");
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(page.locator(".mission-summary")).toContainText("3 vans");
  await expect(page.locator(".mission-summary")).toContainText("Normal traffic");
  await expect(page.locator(".van-row")).toHaveCount(3);
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await expect(page.getByLabel("Number of vans", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("Traffic level", { exact: true })).toHaveValue("heavy");
  await page.getByRole("button", { name: "Discard edits", exact: true }).click();
  await expect(page.getByLabel("Number of vans", { exact: true })).toHaveValue("3");
  await expect(page.getByLabel("Traffic level", { exact: true })).toHaveValue("normal");
  const importedDraft = createScenario({ vanCount: 2 });
  importedDraft.edges = importedDraft.edges.map((edge) => ({
    ...edge,
    id: `custom-${edge.id}`,
  }));
  importedDraft.blocked = [importedDraft.edges[0].id];
  await page.locator("input[type=file]").setInputFiles({
    name: "custom-city.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(importedDraft)),
  });
  await expect(page.getByLabel("Number of vans", { exact: true })).toHaveValue("2");
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(page.locator(".van-row")).toHaveCount(3);
  await page.getByLabel("Road to close", { exact: true }).selectOption("r0-1");
  await page.getByRole("button", { name: "Close road", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  const draftDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export scenario", exact: true }).click();
  const draftFile = await draftDownload;
  const draftExport = JSON.parse(await readFile(await draftFile.path(), "utf8"));
  if (JSON.stringify(draftExport.blocked) !== JSON.stringify(importedDraft.blocked)) {
    throw Error("Live roads corrupted an imported draft graph");
  }
  await page.getByRole("button", { name: "Discard edits", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await page.getByRole("button", { name: "Reopen all roads", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByLabel("Number of vans", { exact: true }).selectOption("5");
  await page.getByLabel("Number of scooters", { exact: true }).selectOption("200");
  await page.getByLabel("Time slot", { exact: true }).selectOption("daytime");
  await page.getByLabel("Traffic level", { exact: true }).selectOption("light");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  for (const text of ["Daytime", "5 vans", "200 scooters", "Light traffic"]) {
    await expect(page.locator(".mission-summary")).toContainText(text);
  }
  await expect(page.locator(".van-row")).toHaveCount(5);
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByLabel("Number of vans", { exact: true }).selectOption("3");
  await page.getByLabel("Number of scooters", { exact: true }).selectOption("180");
  await page.getByLabel("Time slot", { exact: true }).selectOption("morning");
  await page.getByLabel("Traffic level", { exact: true }).selectOption("normal");
  await page.getByLabel("Scenario difficulty", { exact: true }).selectOption("medium");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByLabel("Scenario difficulty", { exact: true }).selectOption("hard");
  await page.getByLabel("Number of scooters", { exact: true }).selectOption("200");
  await page.getByLabel("Number of vans", { exact: true }).selectOption("2");
  await page.getByLabel("Traffic level", { exact: true }).selectOption("heavy");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await expect(page.getByRole("alert")).toContainText(
    "exceeds the next time-slot deadline",
  );
  await expect(page.locator(".metric-note").first()).toContainText("late");
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByLabel("Number of vans", { exact: true }).selectOption("3");
  await page.getByLabel("Number of scooters", { exact: true }).selectOption("180");
  await page.getByLabel("Traffic level", { exact: true }).selectOption("normal");
  await page.getByLabel("Scenario difficulty", { exact: true }).selectOption("medium");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Export plan", exact: true }),
  ).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const initialMapHeight = await page
    .locator(".map-canvas")
    .evaluate((el) => el.getBoundingClientRect().height);
  const closeCard = page.getByRole("region", { name: "Close road", exact: true });
  const reopenCard = page.getByRole("region", { name: "Reopen road", exact: true });
  const planReady = () =>
    expect(page.getByRole("button", { name: "Export plan", exact: true })).toBeEnabled();
  const closedCount = () =>
    page
      .getByLabel("Road to reopen", { exact: true })
      .locator("option[value]:not([value=''])")
      .count();
  await expect(page.getByRole("button", { name: "Demand", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Routes", exact: true })).toHaveCount(0);
  await expect(
    closeCard.getByRole("button", { name: "Close road", exact: true }),
  ).toBeDisabled();
  await expect(
    reopenCard.getByRole("button", { name: "Reopen road", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("No closed roads", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reopen all roads", exact: true }),
  ).toBeDisabled();
  await closeCard
    .getByRole("button", { name: "Choose an open road on the map", exact: true })
    .click();
  await expect(page.locator(".map-hint")).toContainText("Select an open road");
  await page
    .getByRole("button", { name: "Select River bridge (r8-9)", exact: true })
    .click();
  await expect(page.getByLabel("Road to close", { exact: true })).toHaveValue("r8-9");
  if ((await closedCount()) !== 0) {
    throw Error("Map selection closed a road");
  }
  await closeCard
    .getByRole("button", { name: "Choose an open road on the map", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".map-hint")).toHaveCount(0);
  await closeCard.getByRole("button", { name: "Close road", exact: true }).click();
  await planReady();
  await expect(
    closeCard.getByRole("button", { name: "Close road", exact: true }),
  ).toBeDisabled();
  await expect(
    closeCard.getByRole("button", { name: "Reopen road", exact: true }),
  ).toHaveCount(0);
  if ((await closedCount()) !== 1) {
    throw Error("Close did not move road to closed set");
  }
  await expect(
    page.getByLabel("Road to close", { exact: true }).locator('option[value="r8-9"]'),
  ).toHaveCount(0);
  await reopenCard
    .getByRole("button", { name: "Choose a closed road on the map", exact: true })
    .click();
  await expect(page.locator(".map-hint")).toContainText("Select a closed road");
  await expect(
    page.getByRole("button", { name: "Select North Avenue (r0-1)", exact: true }),
  ).toHaveAttribute("aria-disabled", "true");
  await page
    .getByRole("button", { name: "Select River bridge (r8-9)", exact: true })
    .press("Enter");
  await expect(page.getByLabel("Road to reopen", { exact: true })).toHaveValue("r8-9");
  if ((await closedCount()) !== 1) {
    throw Error("Map selection reopened a road");
  }
  await reopenCard.getByRole("button", { name: "Reopen road", exact: true }).click();
  await planReady();
  if ((await closedCount()) !== 0) {
    throw Error("Reopen failed");
  }
  for (const id of ["r0-1", "r8-9"]) {
    await page.getByLabel("Road to close", { exact: true }).selectOption(id);
    await closeCard.getByRole("button", { name: "Close road", exact: true }).click();
    await planReady();
  }
  if ((await closedCount()) !== 2) {
    throw Error("Multiple closures failed");
  }
  const afterClosureHeight = await page
    .locator(".map-canvas")
    .evaluate((el) => el.getBoundingClientRect().height);
  if (Math.abs(initialMapHeight - afterClosureHeight) > 1) {
    throw Error("Road controls stretch the map");
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: out + "road-closures-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Reopen all roads", exact: true }).click();
  await planReady();
  if ((await closedCount()) !== 0) {
    throw Error("Bulk reopening left closures");
  }
  await expect(
    page.getByRole("button", { name: "Reopen all roads", exact: true }),
  ).toBeDisabled();
  for (const id of ["r0-1", "r8-9"]) {
    await page.getByLabel("Road to close", { exact: true }).selectOption(id);
    await closeCard.getByRole("button", { name: "Close road", exact: true }).click();
    await planReady();
    await page.getByLabel("Road to reopen", { exact: true }).selectOption(id);
    await reopenCard.getByRole("button", { name: "Reopen road", exact: true }).click();
    await planReady();
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: out + "operations-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .locator(".operations-grid")
    .screenshot({ path: out + "city-workspace.png", animations: "disabled" });
  await page.getByRole("button", { name: "Show Van 01 route", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Van 01 · Planned route", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Minutes from this planning run, including handling.", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.locator(".route-summary")).not.toContainText("Capacity");
  await expect(page.locator(".route-summary")).toContainText("Estimated duration");
  await expect(page.locator(".route-columns")).toContainText("Planned arrival");
  await expect(page.locator(".route-columns")).toContainText("Load after stop");
  await expect(page.locator(".stop-arrival time").first()).toHaveText(/^\d{2}:\d{2}$/);
  const vanCsvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  const vanCsvFile = await vanCsvDownload;
  const vanCsvRows = (await readFile(await vanCsvFile.path(), "utf8"))
    .trim()
    .split(/\r?\n/);
  if (
    vanCsvRows.length < 2 ||
    vanCsvRows.slice(1).some((row) => !row.startsWith('"Van 01",'))
  ) {
    throw Error("Selected van CSV contains another van");
  }
  await page.locator(".route-sheet summary").first().click();
  await expect(page.locator(".leg-details").first()).toBeVisible();
  await page.screenshot({
    path: out + "route-sheet.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByLabel("Simulation speed").selectOption("600");
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await expect(page.locator(".playback-time span")).not.toHaveText("0.0 min elapsed");
  await expect(metric("Elapsed time")).not.toHaveText("0.0 min");
  await expect(metric("Distance travelled")).not.toHaveText("0.0 km");
  await page.getByRole("button", { name: "Pause simulation", exact: true }).click();
  const pausedMetrics = await page.locator(".metric-value").allTextContents();
  await page.waitForTimeout(350);
  if (
    JSON.stringify(pausedMetrics) !==
    JSON.stringify(await page.locator(".metric-value").allTextContents())
  ) {
    throw Error("Paused metrics changed");
  }
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await page.getByRole("button", { name: "Show Van 01 route", exact: true }).click();
  await page.getByRole("button", { name: "Export CSV", exact: true }).focus();
  await page.waitForTimeout(350);
  await expect(
    page.getByRole("button", { name: "Export CSV", exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Pause simulation", exact: true }).click();
  const beforeReplan = await page.locator(".metric-value").allTextContents();
  const beforeStops = await page.locator(".van-stop-progress").allTextContents();
  await page.getByLabel("Road to close", { exact: true }).selectOption("r8-9");
  await page.getByRole("button", { name: "Close road", exact: true }).click();
  await planReady();
  if (
    JSON.stringify(beforeReplan) !==
    JSON.stringify(await page.locator(".metric-value").allTextContents())
  ) {
    throw Error("Replan changed actual metrics");
  }
  const afterStops = await page.locator(".van-stop-progress").allTextContents();
  if (
    beforeStops.some(
      (text, i) => text.split(" of ")[0] !== afterStops[i].split(" of ")[0],
    )
  ) {
    throw Error("Replan reset completed stops");
  }
  await expect(page.getByRole("status")).toHaveText("Routes updated");
  const beforeBulk = await page.locator(".metric-value").allTextContents();
  const beforeBulkLoads = await page.locator(".van-load").allTextContents();
  const beforeBulkStops = await page.locator(".van-stop-progress").allTextContents();
  await page.getByRole("button", { name: "Reopen all roads", exact: true }).click();
  await planReady();
  if ((await closedCount()) !== 0) {
    throw Error("Live bulk reopening failed");
  }
  if (
    JSON.stringify(beforeBulk) !==
    JSON.stringify(await page.locator(".metric-value").allTextContents())
  ) {
    throw Error("Bulk reopen changed actual progress");
  }
  if (
    JSON.stringify(beforeBulkLoads) !==
    JSON.stringify(await page.locator(".van-load").allTextContents())
  ) {
    throw Error("Bulk reopen changed van loads");
  }
  const bulkStops = await page.locator(".van-stop-progress").allTextContents();
  if (
    beforeBulkStops.some(
      (text, i) => text.split(" of ")[0] !== bulkStops[i].split(" of ")[0],
    )
  ) {
    throw Error("Bulk reopen reset completed stops");
  }
  await page.getByLabel("Road to close", { exact: true }).selectOption("r8-9");
  await closeCard.getByRole("button", { name: "Close road", exact: true }).click();
  await planReady();
  await expect(page.getByRole("status").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: out + "routes-updated-toast.png" });
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 5000 });
  await expect(page.getByText("Ready", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reopen road", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: out + "live-replan.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Export plan", exact: true }).click();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: /Complete plan · JSON/ }).click();
  const file = await dl;
  const exported = JSON.parse(await readFile(await file.path(), "utf8"));
  if (!exported.mission || exported.mission.totalKm < exported.plan.totalKm) {
    throw Error("Export omitted mission metrics");
  }
  await page.getByRole("button", { name: "Show Van 01 route", exact: true }).click();
  const firstReplannedStop = exported.plan.routes.find(
    (route) => route.vanId === exported.execution.vans[0].id,
  ).stops[0];
  const arrivalClockMinutes = Math.floor(
    (SLOTS[exported.scenario.slot].start +
      exported.execution.epoch +
      firstReplannedStop.arrival) %
      1440,
  );
  const expectedArrivalClock = `${String(Math.floor(arrivalClockMinutes / 60)).padStart(2, "0")}:${String(arrivalClockMinutes % 60).padStart(2, "0")}`;
  await expect(page.locator(".stop-arrival time").first()).toHaveText(
    expectedArrivalClock,
  );
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await expect(page.getByRole("button", { name: "Completed", exact: true })).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".metric-value").last()).toHaveText("12 / 12");
  await expect(metric("Elapsed time")).toHaveText(
    `${exported.mission.makespan.toFixed(1)} min`,
  );
  await expect(metric("Distance travelled")).toHaveText(
    `${exported.mission.totalKm.toFixed(1)} km`,
  );
  for (const text of await page.locator(".van-stop-progress").allTextContents()) {
    const match = text.match(/^(\d+) of (\d+) stops$/);
    if (!match || match[1] !== match[2]) {
      throw Error(`Incomplete stop progress: ${text}`);
    }
  }
  await page.screenshot({
    path: out + "simulation-complete.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Reset simulation", exact: true }).click();
  await planReady();
  await expect(metric("Elapsed time")).toHaveText("0.0 min");
  await expect(metric("Distance travelled")).toHaveText("0.0 km");
  await expect(page.locator(".van-stop-progress").first()).toHaveText(/^0 of \d+ stops$/);
  await page.getByRole("button", { name: "Scenario setup", exact: true }).click();
  const bad = createScenario();
  bad.edges[0].traffic = -1;
  await page.locator("input[type=file]").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bad)),
  });
  await expect(page.getByRole("alert")).toContainText("positive, finite");
  await page.waitForTimeout(3200);
  await expect(page.getByRole("alert")).toContainText("positive, finite");
  await page.getByLabel("North homes current stock", { exact: true }).fill("36");
  await expect(page.locator(".inventory-check")).toContainText("Stock 190 · Target 180");
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Total target inventory");
  await expect(
    page.getByText("Resets simulation progress.", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("North homes target stock", { exact: true }).fill("20");
  await expect(page.locator(".inventory-check")).toHaveCount(0);
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Changes saved");
  await expect(page.getByRole("status").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCSS("opacity", "1");
  const geometry = await page.evaluate(() => ({
    toast: document.querySelector("[role=status]").getBoundingClientRect().toJSON(),
    controls: document.querySelector(".form-actions").getBoundingClientRect().toJSON(),
  }));
  if (
    geometry.toast.bottom > geometry.controls.top &&
    geometry.toast.top < geometry.controls.bottom
  ) {
    throw Error("Success toast overlaps form controls");
  }
  await page.screenshot({ path: out + "changes-saved-toast.png" });
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Changes saved");
  await page.waitForTimeout(1500);
  await expect(page.getByRole("status")).toHaveCSS("opacity", "1");
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 5000 });
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Changes saved");
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.locator(".mission-summary")).toContainText("190 scooters");
  await planReady();
  await page.getByLabel("Simulation speed").selectOption("600");
  await page.getByRole("button", { name: "Start simulation", exact: true }).click();
  await expect(metric("Elapsed time")).not.toHaveText("0.0 min");
  await page.getByRole("button", { name: "Pause simulation", exact: true }).click();
  const setupProgress = await metric("Elapsed time").textContent();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByLabel("Traffic level").selectOption("heavy");
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(metric("Elapsed time")).toHaveText(setupProgress);
  await expect(page.locator(".mission-summary")).toContainText("Normal traffic");
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await expect(page.getByLabel("Number of scooters")).toHaveValue("190");
  await expect(page.getByLabel("North homes current stock", { exact: true })).toHaveValue(
    "36",
  );
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Start a new simulation?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await expect(metric("Elapsed time")).toHaveText(setupProgress);
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await page.getByRole("button", { name: "Apply and restart", exact: true }).click();
  await page.getByRole("button", { name: "Operations", exact: true }).click();
  await planReady();
  await expect(metric("Elapsed time")).toHaveText("0.0 min");
  await expect(page.locator(".mission-summary")).toContainText("Heavy traffic");
  await expect(page.getByRole("navigation").getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Benchmarks", exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Scenario setup", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Zone inventory", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: out + "fleet-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await expect(page.getByText("All vans begin empty.", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Stock and targets must have the same total (150–200).", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.getByText("Runs on your device", { exact: true })).toHaveCount(0);
  for (const width of [390, 768, 1180, 1536]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    if (width === 390) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page.getByRole("button", { name: "Operations", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Operations", exact: true }).click();
    }
    if (width === 390) {
      await reopenCard
        .getByRole("button", { name: "Choose a closed road on the map", exact: true })
        .click();
      await expect(page.locator(".map-hint")).toBeVisible();
      await page
        .getByRole("button", { name: "Select River bridge (r8-9)", exact: true })
        .click();
      await expect(page.getByLabel("Road to reopen", { exact: true })).toHaveValue(
        "r8-9",
      );
      await expect(
        reopenCard.getByRole("button", { name: "Reopen road", exact: true }),
      ).toBeInViewport();
      await page.screenshot({
        path: out + "road-closures-mobile.png",
        fullPage: true,
        animations: "disabled",
      });
      const textMetrics = await page.locator(".zone-label").evaluateAll((elements) =>
        elements.map((el) => ({
          size: Number(el.getAttribute("font-size")) * el.getScreenCTM().a,
          text: el.textContent,
        })),
      );
      if (textMetrics.length !== 12 || textMetrics.some((m) => m.size < 11.5)) {
        throw Error("Mobile map labels are missing or too small");
      }
    }
    await expect(page.locator(".zone-marker circle").nth(1)).toHaveAttribute("cy", "80");
    const stopTextSizes = await page
      .locator(".van-stop-progress")
      .evaluateAll((elements) =>
        elements.map((el) => parseFloat(getComputedStyle(el).fontSize)),
      );
    if (stopTextSizes.some((size) => size < 14)) {
      throw Error(`Stop progress too small at ${width}`);
    }
    const dims = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    if (dims.scroll > dims.client + 1) {
      throw Error(`Horizontal overflow at ${width}: ${JSON.stringify(dims)}`);
    }
    await page.screenshot({
      path: out + `operations-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Show Van 01 route", exact: true }).click();
    const routeBounds = await page.getByRole("dialog").evaluate((el) => ({
      client: el.clientWidth,
      scroll: el.scrollWidth,
      rows: [...el.querySelectorAll(".route-sheet summary")].map((row) => ({
        client: row.clientWidth,
        scroll: row.scrollWidth,
      })),
    }));
    if (
      routeBounds.scroll > routeBounds.client + 1 ||
      routeBounds.rows.some((row) => row.scroll > row.client + 1)
    ) {
      throw Error(`Route dialog overflow at ${width}`);
    }
    if (width === 390) {
      await expect(page.locator(".route-mobile-label").first()).toBeVisible();
    }
    const arrivalTextSize = await page
      .locator(".stop-arrival time")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    if (arrivalTextSize < 14) {
      throw Error(`Arrival time too small at ${width}`);
    }
    await page.screenshot({
      path: out + `planned-route-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Close dialog", exact: true }).click();
    await page.getByRole("button", { name: "Edit setup", exact: true }).click();
    await expect(
      page
        .getByRole("region", { name: "Scenario settings", exact: true })
        .getByRole("combobox"),
    ).toHaveCount(5);
    const setupBounds = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    if (setupBounds.scroll > setupBounds.width + 1) {
      throw Error(`Setup overflow at ${width}`);
    }
    await page.screenshot({
      path: out + `setup-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
    if (width === 390) {
      await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    }
    await page.getByRole("button", { name: "Operations", exact: true }).click();
  }
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .getByRole("button", { name: "Choose an open road on the map", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(
    closeCard.getByRole("button", {
      name: "Choose an open road on the map",
      exact: true,
    }),
  ).toBeFocused();
  await expect(
    closeCard.getByRole("button", {
      name: "Choose an open road on the map",
      exact: true,
    }),
  ).toBeInViewport({ ratio: 1 });
  const labelBounds = await page.locator(".map-canvas").evaluate((el) => ({
    canvas: el.getBoundingClientRect().toJSON(),
    panel: el.closest(".map-panel").getBoundingClientRect().toJSON(),
    labels: [...el.querySelectorAll(".zone-label")].map((label) =>
      label.getBoundingClientRect().toJSON(),
    ),
  }));
  if (
    labelBounds.canvas.right > labelBounds.panel.right ||
    labelBounds.canvas.left < labelBounds.panel.left
  ) {
    throw Error("Small-phone map exceeds its visible panel");
  }
  if (
    labelBounds.labels.some(
      (r) =>
        r.top < labelBounds.canvas.top ||
        r.bottom > labelBounds.canvas.bottom ||
        r.left < labelBounds.canvas.left ||
        r.right > labelBounds.canvas.right,
    )
  ) {
    throw Error("Small-phone zone labels are clipped");
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: out + "operations-320.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Show Van 01 route", exact: true }).click();
  const phoneRouteBounds = await page.getByRole("dialog").evaluate((el) => ({
    client: el.clientWidth,
    scroll: el.scrollWidth,
    rows: [...el.querySelectorAll(".route-sheet summary")].map((row) => ({
      client: row.clientWidth,
      scroll: row.scrollWidth,
    })),
  }));
  if (
    phoneRouteBounds.scroll > phoneRouteBounds.client + 1 ||
    phoneRouteBounds.rows.some((row) => row.scroll > row.client + 1)
  ) {
    throw Error("Route dialog overflow at 320");
  }
  if (
    (await page
      .locator(".stop-arrival time")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) < 14
  ) {
    throw Error("Arrival time too small at 320");
  }
  await page.screenshot({
    path: out + "planned-route-320.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  const phoneSetup = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  if (phoneSetup.scroll > phoneSetup.width + 1) {
    throw Error("Setup overflow at 320");
  }
  await page.screenshot({
    path: out + "setup-320.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 1536, height: 1024 });

  await page.getByRole("button", { name: "Scenario setup", exact: true }).click();
  await page.getByRole("button", { name: "Apply changes", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Changes saved");
  await expect(page.getByRole("status")).toHaveCSS("animation-name", "none");
  await expect(page.getByRole("status").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 5000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await writeFile(
    new URL("../docs/browser-qa.json", import.meta.url),
    JSON.stringify(
      {
        date: new Date().toISOString(),
        browser: "Playwright Chromium",
        validation: "Repeatable Chromium workflows and responsive screenshots.",
        viewports: [1536, 1180, 768, 390, 320],
        checks: [
          "meaningful first render",
          "late hard/morning/200/two-van/heavy plan is explicitly warned and marked late",
          "planned route has labelled duration, arrival clock and load-after-stop; technical copy removed",
          "route CSV contains only the selected van; route dialog fits desktop/mobile widths",
          "duplicate totals band removed; totals discrepancy appears only while inventory mismatches",
          "scenario controls only in setup; persistent draft, discard and atomic apply",
          "valid imported graph remains unapplied and is not corrupted by live road changes",
          "Operations and setup checked at five widths; setup actions remain accessible",
          "restart confirmation only after progress, with cancellation preserving mission",
          "bulk reopening clears multiple closures and preserves live metrics and van loads",
          "actual elapsed time and km start at zero; demand retains initial shortage",
          "actual metrics advance, freeze on pause, survive replan and reset to zero",
          "completed mission metrics match exported forecast; stops retain cumulative progress",
          "automatic planning without redundant manual Optimize routes button",
          "no framework overlay",
          "zero runtime/console errors",
          "route sheet and leg expansion",
          "simulation plays and completes",
          "mid-route river bridge closure and state-preserving replan",
          "full-mission JSON export",
          "invalid inventory rejected",
          "190-scooter edit survives traffic changes",
          "benchmarks excluded from operator interface",
          "two operational screens; redundant copy removed",
          "success toasts expire and clear on navigation; errors persist",
          "removed idle Ready badge and reset caption",
          "separate close/reopen cards with disjoint road lists and map eligibility",
          "map/name selection never mutates roads before explicit close/reopen",
          "unified map without Demand/Routes, natural coordinates and stable canvas height",
          "all mobile zone labels readable and inside canvas at320px; cancellation restores visible focus",
          "named closures, multiple closure/reopen, keyboard, Escape and mobile selection",
          "glass success toast without close button, no control overlap, expiry and reduced motion",
          "no horizontal overflow",
        ],
        consoleErrors: errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
  if (errors.length) {
    throw Error(errors.join("\n"));
  }
  console.log("PASS: browser workflows, five responsive widths, zero console errors.");
} finally {
  await browser?.close();
  server.kill();
}
