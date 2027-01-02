import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { randomUUID } from "node:crypto";
test("PostgreSQL school machine", async (t) => {
  const opts = { user: "postgres", password: randomUUID(), port: 55439 };
  const server = new EmbeddedPostgres({
    ...opts,
    databaseDir: await mkdtemp(join(tmpdir(), "vote-")),
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });
  await server.initialise();
  await server.start();
  const pool = new pg.Pool({
    ...opts,
    host: "127.0.0.1",
    database: "postgres",
    max: 24,
  });
  t.after(async () => {
    await pool.end();
    await server.stop();
  });
  const sql = async (q, args) => (await pool.query(q, args)).rows;
  await sql(
    "create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text,name text,public boolean);create table storage.objects(bucket_id text,name text)",
  );
  for (const file of ["001_schema", "002_machine"])
    await sql(await readFile("supabase/migrations/" + file + ".sql", "utf8"));
  const call = async (op, tok, p = {}, db = pool) =>
    (
      await db.query("select public.school_vote($1,$2,$3) as result", [
        op,
        tok,
        JSON.stringify(p),
      ])
    ).rows[0].result;
  const status = (tok) => call("status", tok);
  const email = "staff@example.org",
    cred = { email, address: "hashed", digest: "sample-digest" };
  await sql("insert into election.teachers values($1,true)", [email]);
  await t.test("private tables and server-only function grants", async () => {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const [r] = await sql(
        "select has_function_privilege($1::name,'public.school_vote(text,text,jsonb)','EXECUTE') allowed",
        [role],
      );
      assert.equal(r.allowed, role === "service_role");
    }
    assert.equal(
      (
        await sql(
          "select * from pg_tables where schemaname='election' and not rowsecurity",
        )
      ).length,
      0,
    );
  });
  const gate = async (name) =>
    assert.ok(
      (await call("gate", "", { new: name, valid: true, device: name })).ok,
    );
  const reset = () =>
    sql(
      "update election.requests set sent=clock_timestamp()-interval '61 seconds'",
    );
  await gate("g");
  await t.test(
    "60s cooldown, replacement, five tries, expiry, five requests/hour and single use",
    async () => {
      assert.ok((await call("request", "g", cred)).send);
      assert.equal((await call("request", "g", cred)).send, false);
      await reset();
      await call("request", "g", { ...cred, digest: "new" });
      for (let n = 0; n < 5; n++)
        assert.ok((await call("verify", "g", cred)).error);
      assert.ok((await call("verify", "g", { ...cred, digest: "new" })).error);
      await reset();
      await call("request", "g", cred);
      await sql("update election.codes set expires=now()");
      assert.ok((await call("verify", "g", cred)).error);
      for (let n = 0; n < 2; n++) {
        await reset();
        assert.ok((await call("request", "g", cred)).send);
      }
      await reset();
      assert.equal((await call("request", "g", cred)).send, false);
      assert.ok((await call("verify", "g", { ...cred, new: "teacher" })).ok);
      await gate("another");
      assert.ok(
        (await call("verify", "another", { ...cred, new: "dup" })).error,
      );
    },
  );
  await call("admin", "", { new: "m" });
  const m = await status("m"),
    config = m.config;
  for (const p of config.stations.flat())
    p.candidates = [1, 2].map((n) => ({
      id: randomUUID(),
      name: "Test " + n,
      photo: "photo",
      hidden: false,
    }));
  await sql("insert into storage.objects values('election-images','photo')");
  assert.ok((await call("save", "m", { config, version: m.version })).ok);
  const control = async (op, p = {}) =>
    call(op, "teacher", { ...p, version: (await status("teacher")).version });
  const setup = async (tok) => {
    await gate("base" + tok);
    await call("issue", "m", { digest: tok });
    assert.ok(
      (await call("redeem", "base" + tok, { digest: tok, new: tok })).ok,
    );
    assert.ok((await call("open", tok)).error);
  };
  const choices = (i) => config.stations[i].map((p) => p.candidates[0].id);
  await t.test(
    "backup session cannot manage, refresh resumes, password delay, cancellation, replay protection",
    async () => {
      await setup("s0");
      const state = await call("assign", "s0", { station: 0 });
      assert.ok(state.grant);
      assert.equal((await status("s0")).grant, state.grant);
      for (let i = 0; i < 5; i++)
        assert.equal(
          (await call("cancel", "s0", { valid: false })).wait,
          i === 4 ? 30 : 0,
        );
      assert.ok(
        (await call("cancel", "s0", { valid: true, grant: state.grant })).wait,
      );
      await sql("update election.limits set until_time=now()");
      const locked = await call("cancel", "s0", {
        valid: true,
        grant: state.grant,
      });
      assert.equal((await status("teacher")).stations[0].cancelled, 1);
      const unlock = () =>
        call("unlock", "s0", { lock: locked.lock, valid: true });
      const b = await unlock();
      assert.equal((await unlock()).grant, b.grant);
      assert.ok(
        (
          await call("cast", "s0", {
            grant: b.grant,
            choices: [choices(0)[0], choices(1)[0]],
          })
        ).error,
      );
      assert.equal((await sql("select * from election.votes")).length, 0);
      await call("cast", "s0", { grant: b.grant, choices: choices(0) });
      assert.ok((await unlock()).error);
    },
  );
  const z = await control("zero");
  assert.deepEqual(Object.values(z.totals), Array(20).fill(0));
  assert.ok((await control("open", { confirm: "OPEN" })).ok);
  const tickets = [];
  tickets.push(
    await call("unlock", "s0", {
      valid: true,
      lock: (await status("s0")).lock,
    }),
  );
  for (let i = 1; i < 5; i++) {
    await setup("s" + i);
    tickets.push(await call("assign", "s" + i, { station: i }));
  }
  const clients = await Promise.all(
    Array.from({ length: 20 }, () => pool.connect()),
  );
  const submit = (i, j) =>
    call(
      "cast",
      "s" + i,
      { grant: tickets[i].grant, choices: choices(i) },
      clients[j],
    );
  try {
    await t.test(
      "20 concurrent submissions of one ballot count exactly once",
      async () => {
        const out = await Promise.all(clients.map((_, j) => submit(0, j)));
        assert.equal(out.filter((x) => x.status === "recorded").length, 1);
        assert.equal(
          out.filter((x) => x.status === "already recorded").length,
          19,
        );
        assert.equal((await sql("select * from election.votes")).length, 2);
      },
    );
    await t.test(
      "five simultaneous stations, all ten candidate totals and five station totals",
      async () => {
        tickets[0] = await call("unlock", "s0", {
          valid: true,
          lock: (await status("s0")).lock,
        });
        const out = await Promise.all(tickets.map((_, j) => submit(j, j)));
        assert.deepEqual(
          out.map((x) => x.count),
          [2, 1, 1, 1, 1],
        );
        const rows = await sql(
          "select choice,count(*)::integer n from election.votes group by choice",
        );
        assert.equal(rows.length, 10);
        for (let i = 0; i < 5; i++)
          for (const id of choices(i))
            assert.equal(rows.find((r) => r.choice === id).n, i ? 1 : 2);
      },
    );
  } finally {
    clients.forEach((c) => c.release());
  }
  await t.test(
    "closing, reopening, result lock, audit and erasure",
    async () => {
      assert.ok((await control("results")).error);
      await control("close", { confirm: "CLOSE" });
      assert.ok((await control("reopen")).ok);
      await control("close", { confirm: "CLOSE" });
      assert.equal((await status("teacher")).totals, undefined);
      assert.ok((await control("results")).totals);
      assert.ok((await control("reopen")).error);
      assert.ok((await call("results", "m")).error);
      assert.ok((await control("delete", { confirm: "DELETE" })).purge);
      assert.equal((await sql("select * from election.votes")).length, 0);
      assert.equal((await status("teacher")).history[0].action, "delete");
    },
  );
});
