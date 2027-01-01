import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("full five-station lifecycle, permissions, aggregate-only voting and replay", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "create role anon;create role authenticated;create role service_role;create schema storage;create table storage.buckets(id text,name text,public boolean);",
  );
  await db.exec(await readFile("supabase/setup.sql", "utf8"));
  await db.exec(
    "insert into election.teachers values ('staff@example.org',true)",
  );
  const call = async (op, token, p = {}) =>
    (
      await db.query("select public.school_vote($1,$2,$3) result", [
        op,
        token,
        JSON.stringify(p),
      ])
    ).rows[0].result;
  const login = async (token, station) => {
    const info = { email: "staff@example.org", digest: crypto.randomUUID() };
    assert.ok((await call("request", "", info)).send);
    assert.ok((await call("verify", "", { ...info, new: token, station })).ok);
    assert.ok(
      (await call("verify", "", { ...info, new: "second", station })).error,
    );
  };
  await login("t", null);
  await call("admin", "", { new: "m" });
  const { config, version } = await call("status", "m");
  assert.deepEqual(
    config.stations.flat().map((p) => p.name),
    [
      "Head Boy",
      "Deputy Head Boy",
      ...["Red", "Blue", "Green", "Yellow"].flatMap((c) => [
        c + " House Head",
        c + " House Deputy Head",
      ]),
    ],
  );
  assert.ok((await call("open", "t", { version })).error);
  for (const post of config.stations.flat())
    post.candidates = ["A", "B"].map((name) => ({
      id: crypto.randomUUID(),
      name,
      hidden: false,
      photo: crypto.randomUUID() + ".webp",
    }));
  config.stations[4][0].candidates.pop();
  assert.ok((await call("save", "m", { config, version })).ok);
  const ver = { version: (await call("status", "t")).version };
  for (let i = 0; i < 5; i++) await login("s" + i, i);
  const unlock = async (tok) => {
    const { lock } = await call("status", tok);
    const { grant, posts } = await call("unlock", tok, { lock });
    assert.ok(grant);
    assert.ok((await call("unlock", tok, { lock })).error);
    return {
      grant,
      choices: posts
        .filter((p) => p.candidates.length > 1)
        .map((p) => p.candidates[0].id),
    };
  };
  const practice = await unlock("s0");
  await call("cast", "s0", practice);
  const pending = await unlock("s0");
  assert.ok((await call("open", "m", ver)).error);
  assert.equal((await call("open", "t", ver)).zeros.length, 19);
  assert.ok((await call("cast", "s0", pending)).error);
  assert.ok((await call("save", "m", { ...ver, config })).error);
  const cancelled = await unlock("s0");
  await call("cancel", "s0", cancelled);
  assert.ok((await call("cast", "s0", cancelled)).error);
  for (let i = 0; i < 5; i++) {
    const tok = "s" + i;
    const data = await unlock(tok);
    assert.equal((await call("status", tok)).grant, data.grant);
    assert.ok(
      (
        await call("cast", tok, {
          ...data,
          choices: [data.choices[0], "wrong"],
        })
      ).error,
    );
    assert.ok((await call("cast", "t", data)).error);
    const replies = await Promise.all(
      Array.from({ length: 3 }, () => call("cast", tok, data)),
    );
    assert.ok(replies.every((r) => r.status === "used"));
    assert.equal((await call("receipt", tok, data)).status, "used");
    assert.equal((await call("status", tok)).posts, undefined);
  }
  assert.equal((await call("status", "t")).totals, undefined);
  const late = await unlock("s1");
  await call("close", "t", { version: (await call("status", "t")).version });
  assert.ok((await call("cast", "s1", late)).error);
  for (const role of ["m", "s1", "unknown"])
    assert.equal((await call("status", role)).totals, undefined);
  const { totals } = await call("status", "t");
  assert.equal(
    Object.values(totals).reduce((a, b) => a + b),
    9,
  );
  for (const post of config.stations.flat())
    assert.equal(totals[post.candidates[0].id], post.candidates.length - 1);
});
