// k6 load test. Started by run.ts, which supplies the session cookie and token.
import http from "k6/http";
import { check } from "k6";
import { Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL;
const COOKIE = __ENV.SESSION_COOKIE;
const TOKEN = __ENV.API_TOKEN;
const VUS = Number(__ENV.VUS || 10);

// Reports read a whole fiscal year, so they get their own limit.
const PAGES = [
  { name: "health", path: "/api/health", limit: 500 },
  { name: "dashboard", path: "/dashboard", limit: 2000 },
  { name: "tasks", path: "/work/tasks", limit: 2000 },
  { name: "tickets", path: "/helpdesk/tickets", limit: 2000 },
  { name: "notifications", path: "/notifications", limit: 2000 },
  { name: "audit_logs", path: "/system/audit-logs", limit: 2000 },
  { name: "executive", path: "/reports/executive", limit: 8000 },
  { name: "task_report", path: "/reports/tasks", limit: 8000 },
  { name: "api_tickets", path: "/api/v1/tickets?status=ALL", limit: 1500, api: true },
];

const trends = Object.fromEntries(
  PAGES.map((page) => [page.name, new Trend(`page_${page.name}`, true)]),
);

export const options = {
  summaryTrendStats: ["med", "p(95)", "max"],
  scenarios: Object.fromEntries(
    PAGES.map((page, index) => [
      page.name,
      {
        executor: "constant-vus",
        vus: page.limit > 2000 ? 2 : VUS,
        duration: "20s",
        // One endpoint at a time, so each figure is that endpoint's own.
        startTime: `${index * 32}s`,
        exec: "visit",
        env: { PAGE: page.name },
      },
    ]),
  ),
  thresholds: {
    checks: ["rate==1"],
    ...Object.fromEntries(PAGES.map((page) => [`page_${page.name}`, [`p(95)<${page.limit}`]])),
  },
};

export function visit() {
  const page = PAGES.find((entry) => entry.name === __ENV.PAGE);
  const headers = page.api ? { Authorization: `Bearer ${TOKEN}` } : { Cookie: COOKIE };
  const response = http.get(`${BASE}${page.path}`, { headers, redirects: 0, timeout: "60s" });

  // The API has its own limit of 120 calls a minute per token: 429 is correct there.
  const ok = response.status === 200 || (page.api === true && response.status === 429);
  check(response, { [`${page.name} answered`]: () => ok });
  if (response.status === 200) trends[page.name].add(response.timings.duration);
}
