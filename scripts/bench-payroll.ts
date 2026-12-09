/**
 * pnpm bench:payroll — times the seed's 11 payroll months and one December calculate, over a database
 * reached through a local TCP proxy that adds a round-trip delay, so a laptop can imitate the remote
 * database (docs/DECISIONS.md, M7b).
 *
 *   BENCH_DATABASE_URL  a throwaway database: its name must end in "_bench" (it is truncated)
 *   BENCH_RTT_MS        added round trip in ms per direction pair (default 0 = no proxy delay)
 *
 * Prints timings and the number of SQL statements per calculate (BENCH_SHOW_SQL=1 lists them). Never prints the URL.
 */
import { once } from "node:events";
import net from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/server/db/generated/client";
import { loadActor } from "../src/server/auth/actor";
import { calculateRun, createNextRun } from "../src/server/services/payroll";
import { SEED_HR, seedDatabase } from "../prisma/seed";
import { truncateAll } from "../prisma/truncate";

/** Forwards TCP to `target`, delaying every chunk by half the round trip in each direction. */
async function delayProxy(target: { host: string; port: number }, rttMs: number) {
  const half = rttMs / 2;
  const server = net.createServer((client) => {
    const upstream = net.connect(target.port, target.host);
    const pipe = (from: net.Socket, to: net.Socket) => {
      from.on("data", (chunk) => setTimeout(() => to.write(chunk), half));
      from.on("end", () => setTimeout(() => to.end(), half));
      from.on("error", () => to.destroy());
    };
    pipe(client, upstream);
    pipe(upstream, client);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, port: (server.address() as net.AddressInfo).port };
}

async function main() {
  try {
    process.loadEnvFile();
  } catch {
    // no .env
  }
  const raw = process.env.BENCH_DATABASE_URL;
  if (!raw) throw new Error("Set BENCH_DATABASE_URL to a throwaway database whose name ends in _bench.");
  const url = new URL(raw);
  if (!url.pathname.replace(/^\//, "").endsWith("_bench")) throw new Error("BENCH_DATABASE_URL: the database name must end in _bench.");
  const rtt = Number(process.env.BENCH_RTT_MS ?? "0");

  const proxy = await delayProxy({ host: url.hostname, port: Number(url.port || 5432) }, rtt);
  url.hostname = "127.0.0.1";
  url.port = String(proxy.port);

  let statements = 0;
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }), log: [{ emit: "event", level: "query" }] });
  db.$on("query", () => statements++);
  if (process.env.BENCH_SHOW_SQL) db.$on("query", (e) => statements > 0 && console.log(e.query.slice(0, 110)));

  try {
    await truncateAll(db);
    let t = performance.now();
    await seedDatabase(db, { password: "bench-only-password" });
    const seedMs = performance.now() - t;

    const user = await db.user.findFirstOrThrow({ where: { employee: { code: SEED_HR.calculator } }, select: { id: true } });
    const today = new Date("2026-12-15T00:00:00Z");
    const actor = (await loadActor(db, user.id, today))!;
    const run = await createNextRun(db, actor, today);
    const employees = await db.employee.count();

    const calcs: number[] = [];
    let perCalc = 0;
    for (let i = 0; i < 3; i++) {
      statements = 0;
      t = performance.now();
      await calculateRun(db, actor, run.id);
      calcs.push(performance.now() - t);
      perCalc = statements;
    }
    console.log(JSON.stringify({ rttMs: rtt, employees, seedMs: Math.round(seedMs), calculateMs: calcs.map(Math.round), statementsPerCalculate: perCalc }));
  } finally {
    await db.$disconnect();
    proxy.server.close();
  }
}

await main();
