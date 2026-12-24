#!/usr/bin/env node
/**
 * Read-only web-process memory and asset profiler for an isolated build.
 * Signs in with the ignored owner-test handoff, repeats authenticated page
 * visits, samples process memory and reports modern script payloads.
 *
 * Usage:
 *   node scripts/rebase/profile-web-memory.mjs --base=http://127.0.0.1:3019 \
 *     --pid=<server pid> --rounds=3 --json=.cache/web-memory-after.json
 *
 * Options: --pages=a,b --roles=administrator,ordinary-player --handoff=<path>
 * --build-dir=.cache/lorsain-build --server-log=<path> --settle-ms=3000
 * --pid=<pid>. No database writes are made; only GET requests run.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"];
    })
);
const base = (args.get("base") ?? "http://127.0.0.1:3019").replace(/\/$/, "");
const baseUrl = new URL(base);
const port = baseUrl.port || (baseUrl.protocol === "https:" ? "443" : "80");
const rounds = Math.max(1, Number(args.get("rounds") ?? 3));
const settleMs = Math.max(0, Number(args.get("settle-ms") ?? 3000));
const handoffPath = path.resolve(args.get("handoff") ?? ".cache/owner-test-handoff.json");
const buildDir = path.resolve(args.get("build-dir") ?? ".cache/lorsain-build");
const outPath = path.resolve(args.get("json") ?? ".cache/web-memory-profile.json");
const pages = (
  args.get("pages") ??
  "/,/assembly,/assembly/legislation,/assembly/code,/court,/country/ter,/parties,/situation-room"
)
  .split(",")
  .map((page) => page.trim())
  .filter(Boolean);
const roleFilter = args
  .get("roles")
  ?.split(",")
  .map((role) => role.trim());
const serverLogArg = args.get("server-log");

function findServerLog() {
  if (serverLogArg) return path.resolve(serverLogArg);
  for (const candidate of [
    `.cache/server-${port}-final4.log`,
    `.cache/server-${port}-final.log`,
    `.cache/server-${port}.log`,
  ]) {
    if (fs.existsSync(candidate)) return path.resolve(candidate);
  }
  return null;
}

function runPowerShell(command) {
  return execFileSync("powershell.exe", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    timeout: 15_000,
    windowsHide: true,
  }).trim();
}

function findListenerPid() {
  if (args.get("pid")) return Number(args.get("pid"));
  if (process.platform === "win32") {
    const pid = runPowerShell(
      `(Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess)`
    );
    if (pid) return Number(pid);
  } else {
    try {
      const pid = execFileSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], {
        encoding: "utf8",
      }).trim();
      if (pid) return Number(pid.split(/\s+/)[0]);
    } catch {
      // fall through to the error below
    }
  }
  throw new Error(`No listening process found on port ${port}; pass --pid=<pid>`);
}

function sampleMemory(pid) {
  const mib = (bytes) => Math.round((bytes / 1048576) * 10) / 10;
  if (process.platform === "win32") {
    const raw = runPowerShell(
      `$p = Get-Process -Id ${pid} -ErrorAction Stop; [pscustomobject]@{ workingSet = $p.WorkingSet64; privateBytes = $p.PrivateMemorySize64; peakWorkingSet = $p.PeakWorkingSet64 } | ConvertTo-Json -Compress`
    );
    const data = JSON.parse(raw);
    return {
      workingSetBytes: Number(data.workingSet),
      privateBytes: Number(data.privateBytes),
      peakWorkingSetBytes: Number(data.peakWorkingSet),
      workingSetMiB: mib(Number(data.workingSet)),
      privateMiB: mib(Number(data.privateBytes)),
      peakWorkingSetMiB: mib(Number(data.peakWorkingSet)),
    };
  }
  const status = fs.readFileSync(`/proc/${pid}/status`, "utf8");
  const kb = (name) => {
    const match = status.match(new RegExp(`^${name}:\\s+(\\d+)\\s+kB`, "m"));
    return match ? Number(match[1]) * 1024 : 0;
  };
  const rss = kb("VmRSS");
  const peak = kb("VmHWM");
  return {
    workingSetBytes: rss,
    privateBytes: kb("VmData"),
    peakWorkingSetBytes: peak,
    workingSetMiB: mib(rss),
    privateMiB: mib(kb("VmData")),
    peakWorkingSetMiB: mib(peak),
  };
}

function latestHeapSample(logPath) {
  if (!logPath || !fs.existsSync(logPath)) return null;
  const text = fs.readFileSync(logPath, "utf8");
  const lines = text.split(/\r?\n/);
  let latest = null;
  for (const line of lines) {
    const match = line.match(
      /\[heapWatchdog\] sample: heap=(\d+)MB\/(\d+)MB \(([\d.]+)%\) rss=(\d+)MB uptime=([\d.]+)min old_space=(\d+)MB/
    );
    if (match) {
      latest = {
        heapUsedMiB: Number(match[1]),
        heapLimitMiB: Number(match[2]),
        heapPct: Number(match[3]),
        rssMiB: Number(match[4]),
        uptimeMin: Number(match[5]),
        oldSpaceMiB: Number(match[6]),
      };
    }
  }
  return latest;
}

function cookieFrom(response) {
  return (response.headers.getSetCookie?.() ?? []).map((cookie) => cookie.split(";")[0]).join("; ");
}

function modernAndLegacyScripts(html) {
  const modern = new Set();
  const legacy = new Set();
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    if (!src || !/\.js(?:\?|$)/.test(src)) continue;
    if (/\bnoModule\b/i.test(tag)) legacy.add(src);
    else modern.add(src);
  }
  return { modern: [...modern], legacy: [...legacy] };
}

function legacyStyles(html) {
  const matches = html.match(/\/_next\/static\/[^"'\\\s)]+\.css/g) ?? [];
  return [...new Set(matches)];
}

function localStaticSize(url) {
  if (!url.startsWith("/_next/static/")) return { bytes: null, missing: true };
  const file = path.join(buildDir, "static", url.replace(/^\/_next\/static\//, ""));
  try {
    return { bytes: fs.statSync(file).size, missing: false };
  } catch {
    return { bytes: null, missing: true };
  }
}

function scriptSummary(urls) {
  let bytes = 0;
  let missing = 0;
  const files = [];
  for (const url of urls) {
    const { bytes: size, missing: isMissing } = localStaticSize(url);
    if (isMissing || size == null) missing += 1;
    else bytes += size;
    files.push({ url: url.split("/").pop(), bytes: size ?? 0 });
  }
  files.sort((a, b) => b.bytes - a.bytes);
  return {
    chunks: urls.length,
    bytes,
    KiB: Math.round((bytes / 1024) * 10) / 10,
    missing,
    files,
  };
}

async function fetchPage(page, cookie) {
  const started = performance.now();
  const response = await fetch(`${base}${page}`, {
    headers: cookie ? { cookie } : {},
    redirect: "manual",
  });
  const body = await response.text();
  return {
    status: response.status,
    bytes: Buffer.byteLength(body),
    ms: Math.round(performance.now() - started),
    html: body,
  };
}

const handoff = JSON.parse(fs.readFileSync(handoffPath, "utf8"));
const accounts = handoff.accounts.filter(
  (account) => !roleFilter || roleFilter.includes(account.role)
);
if (accounts.length === 0) throw new Error("No handoff accounts matched the requested roles.");
const pid = findListenerPid();
const logPath = findServerLog();

const profile = {
  measuredAt: new Date().toISOString(),
  baseUrl: base,
  pid,
  rounds,
  serverLog: logPath,
  accounts: accounts.map((account) => account.role),
  pages,
  memory: {},
  heapSample: null,
  visits: { total: 0, failed: 0, statuses: {} },
  timingsMs: [],
  legislationAssets: null,
  routeAssets: {},
};

profile.memory.before = sampleMemory(pid);
profile.heapSample = latestHeapSample(logPath);

const sessions = [];
for (const account of accounts) {
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: account.email, password: handoff.password }),
  });
  if (!login.ok) throw new Error(`Login failed for ${account.role}: HTTP ${login.status}`);
  sessions.push({ role: account.role, cookie: cookieFrom(login) });
}

profile.memory.afterRounds = [];
for (let round = 0; round < rounds; round += 1) {
  for (const session of sessions) {
    for (let offset = 0; offset < pages.length; offset += 1) {
      const page = pages[(offset + round) % pages.length];
      let result;
      try {
        result = await fetchPage(page, session.cookie);
      } catch (error) {
        profile.visits.failed += 1;
        profile.visits.statuses.fetch_error = (profile.visits.statuses.fetch_error ?? 0) + 1;
        console.error(`visit failed ${session.role} ${page}: ${String(error).slice(0, 120)}`);
        continue;
      }
      profile.visits.total += 1;
      profile.visits.statuses[result.status] = (profile.visits.statuses[result.status] ?? 0) + 1;
      if (result.status >= 400) profile.visits.failed += 1;
      profile.timingsMs.push(result.ms);
    }
  }
  profile.memory.afterRounds.push(sampleMemory(pid));
}

if (settleMs > 0) await new Promise((resolve) => setTimeout(resolve, settleMs));
profile.memory.afterSettle = sampleMemory(pid);
profile.heapSampleAfter = latestHeapSample(logPath);

const adminCookie = sessions[0].cookie;
const legislation = await fetchPage("/assembly/legislation", adminCookie);
const legislationScripts = modernAndLegacyScripts(legislation.html);
profile.legislationAssets = {
  status: legislation.status,
  modernJs: scriptSummary(legislationScripts.modern),
  legacyPolyfill: scriptSummary(legislationScripts.legacy),
  css: scriptSummary(legacyStyles(legislation.html)),
};
for (const page of ["/", "/assembly", "/assembly/code", "/court", "/parties"]) {
  const result = await fetchPage(page);
  const scripts = modernAndLegacyScripts(result.html);
  profile.routeAssets[page] = {
    status: result.status,
    htmlBytes: result.bytes,
    modernJsKiB: scriptSummary(scripts.modern).KiB,
    legacyPolyfillKiB: scriptSummary(scripts.legacy).KiB,
  };
}

const workingSets = profile.memory.afterRounds.map((sample) => sample.workingSetBytes);
const sorted = [...workingSets].sort((a, b) => a - b);
const medianWork =
  sorted[Math.floor(sorted.length / 2)] ?? profile.memory.afterSettle.workingSetBytes;
const sortedTimings = [...profile.timingsMs].sort((a, b) => a - b);
profile.summary = {
  workingSetBeforeMiB: profile.memory.before.workingSetMiB,
  workingSetAfterRoundsMedianMiB: Math.round((medianWork / 1048576) * 10) / 10,
  workingSetAfterSettleMiB: profile.memory.afterSettle.workingSetMiB,
  privateAfterSettleMiB: profile.memory.afterSettle.privateMiB,
  peakWorkingSetMiB: profile.memory.afterSettle.peakWorkingSetMiB,
  growthFromBeforeMiB:
    Math.round(
      ((profile.memory.afterSettle.workingSetBytes - profile.memory.before.workingSetBytes) /
        1048576) *
        10
    ) / 10,
  medianVisitMs: sortedTimings.length ? sortedTimings[Math.floor(sortedTimings.length / 2)] : null,
  maxVisitMs: sortedTimings.length ? sortedTimings[sortedTimings.length - 1] : null,
  modernLegislationJsKiB: profile.legislationAssets.modernJs.KiB,
  legacyPolyfillKiB: profile.legislationAssets.legacyPolyfill.KiB,
  legislationChunks: profile.legislationAssets.modernJs.chunks,
  failedVisits: profile.visits.failed,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(profile, null, 2)}\n`);

console.log(`web-memory profile: ${outPath}`);
console.log(
  `  memory MiB: before=${profile.summary.workingSetBeforeMiB} medianAfterRounds=${profile.summary.workingSetAfterRoundsMedianMiB} settle=${profile.summary.workingSetAfterSettleMiB} private=${profile.summary.privateAfterSettleMiB} peak=${profile.summary.peakWorkingSetMiB} growth=${profile.summary.growthFromBeforeMiB}`
);
if (profile.heapSampleAfter) {
  console.log(
    `  heap sample: heap=${profile.heapSampleAfter.heapUsedMiB}MB rss=${profile.heapSampleAfter.rssMiB}MB old_space=${profile.heapSampleAfter.oldSpaceMiB}MB uptime=${profile.heapSampleAfter.uptimeMin}min`
  );
}
console.log(
  `  visits: ${profile.visits.total} failed=${profile.visits.failed} medianMs=${profile.summary.medianVisitMs} maxMs=${profile.summary.maxVisitMs}`
);
console.log(
  `  /assembly/legislation modern JS: ${profile.summary.modernLegislationJsKiB} KiB across ${profile.summary.legislationChunks} chunks; nomodule legacy polyfill ${profile.summary.legacyPolyfillKiB} KiB (not loaded by modern browsers)`
);
if (profile.visits.failed > 0) process.exitCode = 1;
