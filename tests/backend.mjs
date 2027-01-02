import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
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
  for (const file of [
    "001_schema",
    "002_machine",
    "20270102044458_ballot_editor",
    "20270102053000_results",
  ])
    await sql(await readFile("supabase/migrations/" + file + ".sql", "utf8"));
  const call = async (op, tok, p = {}, db = pool) =>
    (
      await db.query("select public.school_vote($1,$2,$3) as result", [
        op,
        tok,
        JSON.stringify(p),
      ])
    ).rows[0].result;
  const report = async (op, tok, p) =>
    (
      await sql("select public.school_report($1,$2,$3) as r", [
        op,
        tok,
        JSON.stringify(p),
      ])
    )[0].r;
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
  await t.test(
    "moderator cooldown, idle expiry and no privilege for other sessions",
    async () => {
      for (let i = 1; i <= 5; i++)
        assert.equal(
          (await call("moderator_login", "", { device: "test", valid: false }))
            .wait,
          i === 5 ? 30 : 0,
        );
      assert.ok(
        (
          await call("moderator_login", "", {
            device: "test",
            valid: true,
            new: "blocked",
          })
        ).wait,
      );
      await call("moderator_login", "", {
        device: "extra",
        valid: true,
        new: "short",
      });
      await sql(
        "update election.sessions set expires=now()-interval '1 second' where token='short'",
      );
      assert.equal((await call("touch", "short")).ok, false);
      assert.ok((await call("correct", "teacher")).error);
    },
  );
  await call("moderator_login", "", { new: "m", device: "main", valid: true });
  const m = await status("m"),
    config = m.config;
  const editor = process.env.TEST_EDITOR === "1";
  if (!editor)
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
  if (process.env.TEST_REVEAL || editor || process.env.TEST_NEXT_ROUTES === "1")
    await t.test(
      "Next.js HTTP routes with temporary PostgreSQL and local RPC transport",
      async () => {
        const listen = async (server) => {
          await new Promise((r) => server.listen(0, "127.0.0.1", r));
          return "http://127.0.0.1:" + server.address().port;
        };
        const files = new Map();
        const rpc = createServer(async (req, res) => {
          if (req.url.startsWith("/storage/v1/")) {
            const file = new URL(req.url, "http://localhost").pathname
              .split("/")
              .at(-1);
            if (req.method === "GET") {
              res.setHeader("Content-Type", "image/webp");
              res.end(files.get(file));
              return;
            }
            const chunks = [];
            for await (const buf of req) chunks.push(buf);
            files.set(file, Buffer.concat(chunks));
            await sql(
              "insert into storage.objects values('election-images',$1)",
              [file],
            );
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                Key: "election-images/" + file,
                Id: randomUUID(),
              }),
            );
            return;
          }
          let body = "";
          for await (const buf of req) body += buf;
          const { op, tok, p } = JSON.parse(body);
          const result = await (
            req.url.endsWith("school_report") ? report : call
          )(op, tok, p);
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
        });
        const password = randomUUID(),
          admin = randomUUID();
        Object.assign(process.env, {
          SUPABASE_URL: await listen(rpc),
          SUPABASE_SECRET_KEY: randomUUID(),
          SESSION_SECRET: randomUUID(),
          MACHINE_PASSWORD: password,
          MODERATOR_PASSWORD: admin,
          GMAIL_USER: "test@example.org",
          GMAIL_APP_PASSWORD: randomUUID(),
          NODE_ENV: "production",
        });
        const next = (await import("next")).default;
        const app = next({ dev: false });
        await app.prepare();
        const server = createServer(app.getRequestHandler());
        const url = await listen(server);
        try {
          if (process.env.TEST_REVEAL) {
            const { project } = await import("./ui/project.mjs");
            await project({ sql, url, files, config, report, status });
            return;
          }
          if (editor) {
            const { exercise } = await import("./ui/editor.mjs");
            await exercise(url, admin, password, files);
            assert.equal(
              (await sql("select count(*) from election.votes"))[0].count,
              "0",
            );
            return;
          }
          function browser() {
            const cookies = new Map();
            return async (op, params = {}, origin = url) => {
              const r = await fetch(url + "/api/election", {
                method: "POST",
                headers: {
                  origin,
                  "content-type": "application/json",
                  "x-school": "1",
                  cookie: [...cookies.values()].join("; "),
                },
                body: JSON.stringify({ op, ...params }),
              });
              for (const cookie of r.headers.getSetCookie()) {
                if (op === "logout") {
                  assert.match(cookie, /^school-session=;.*1970/);
                  cookies.delete("school-session");
                  continue;
                }
                assert.match(cookie, /HttpOnly/i);
                assert.match(cookie, /Secure/i);
                cookies.set(cookie.split("=")[0], cookie.split(";")[0]);
              }
              return r.json();
            };
          }
          const mod = browser(),
            laptop = browser();
          assert.ok((await mod("admin", { password: "incorrect" })).error);
          assert.ok((await mod("admin", { password: admin })).ok);
          const { code } = await mod("issue");
          assert.match(code, /^\d{6}$/);
          assert.ok((await laptop("status", {}, "https://example.org")).error);
          await laptop("status");
          assert.ok((await laptop("gate", { password: "incorrect" })).error);
          assert.ok((await laptop("gate", { password })).ok);
          assert.equal(
            (await laptop("request", { email: "unregistered@example.org" }))
              .message,
            "If this email is registered, a code is on its way.",
          );
          assert.ok((await laptop("redeem", { code })).ok);
          const b = await laptop("assign", { station: 4 });
          assert.equal(b.role, "station");
          const cancel = await laptop("cancel", { password, grant: b.grant });
          const active = await laptop("unlock", {
            password,
            lock: cancel.lock,
          });
          assert.ok(active.grant);
          assert.equal((await laptop("status")).grant, active.grant);
          const payload = { grant: active.grant, choices: choices(4) };
          assert.equal((await laptop("cast", payload)).status, "recorded");
          assert.equal(
            (await laptop("cast", payload)).status,
            "already recorded",
          );
          await laptop("logout");
          assert.equal((await laptop("status")).role, undefined);
          await sql(
            "delete from election.votes;delete from election.permissions;update election.stations set cancelled=0,ballots=0",
          );
        } finally {
          server.closeAllConnections();
          server.close();
          rpc.closeAllConnections();
          rpc.close();
          await app.close();
        }
      },
    );
  if (editor || process.env.TEST_REVEAL) return;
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
  await t.test(
    "open edits require confirmation, only change name or photo, and are logged",
    async () => {
      const c = config.stations[1][0].candidates[0];
      const edit = { id: c.id, field: "name", old: c.name, value: "Corrected" };
      assert.ok(
        (
          await call("save", "m", {
            config,
            version: (await status("m")).version,
          })
        ).error,
      );
      assert.ok((await call("correct", "m", edit)).error);
      assert.ok(
        (
          await call("correct", "m", {
            ...edit,
            field: "grade",
            confirmed: true,
          })
        ).error,
      );
      assert.ok((await call("correct", "m", { ...edit, confirmed: true })).ok);
      await sql(
        "insert into storage.objects values('election-images','new.webp')",
      );
      assert.ok(
        (
          await call("correct", "m", {
            id: c.id,
            field: "photo",
            old: "photo",
            value: "new.webp",
            confirmed: true,
          })
        ).ok,
      );
      assert.equal((await status("m")).corrections.length, 2);
      assert.equal((await status("m")).totals, undefined);
    },
  );
  await t.test("report denied before closure", async () => {
    assert.ok(
      (
        await report("report", "teacher", {
          version: (await status("teacher")).version,
        })
      ).error,
    );
  });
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
      assert.ok((await call("correct", "m", { confirmed: true })).error);
      assert.ok((await call("upload", "m", { target: "photo" })).error);
      assert.ok((await control("reopen")).ok);
      await control("close", { confirm: "CLOSE" });
      assert.equal((await status("teacher")).totals, undefined);
      assert.ok((await control("results")).totals);
      const v = { version: (await status("teacher")).version };
      for (const tok of ["m", "s0", "another", "unknown"])
        assert.ok((await report("report", tok, v)).error);
      assert.equal(
        (await report("report", "teacher", v)).counts["0/1"][choices(0)[0]],
        2,
      );
      assert.ok(
        (
          await report("decide", "teacher", {
            ...v,
            post: "0/1",
            choice: choices(0)[0],
            reason: "not a tie",
          })
        ).error,
      );
      assert.ok((await control("reopen")).error);
      assert.ok((await call("results", "m")).error);
      assert.ok((await control("delete", { confirm: "DELETE" })).purge);
      assert.equal((await sql("select * from election.votes")).length, 0);
      assert.equal((await status("teacher")).history[0].action, "delete");
    },
  );
});
