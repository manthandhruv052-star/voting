import { chromium, expect } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import assert from "node:assert/strict";
const path = ".test-output/";
const long = "Ananyashri".repeat(4);
const people = [
  "Arjun Rao",
  "Dev Shah",
  "Isha Patel",
  "Nila Sharma",
  "Amit Jain",
  "Meera Bose",
  "Rohan Paul",
  "Sana Roy",
  "Arun Das",
  long,
  "Kavi Sen",
  "Nikhil Roy",
  "Ria Gupta",
  "Asha Patel",
  "Om Verma",
  "Raj Shah",
  "Pia Singh",
  "Anil Ali",
  "Shiv Raj",
  "Arya Bell",
];
async function portrait(i) {
  const tint = ["#fed59e", "#df996d", "#b9734e", "#efbe97"][i % 4],
    bg = ["#ffdca2", "#b4d9df", "#efb7ae", "#cdd7ff", "#badbca"][i % 5];
  const hair =
    i % 2
      ? '<rect x="70" y="52" width="260" height="325" rx="112" fill="#2e2230"/>'
      : '<path d="M75 205Q43 36 192 38T322 204Z" fill="#292132"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="' +
    bg +
    '"/>' +
    hair +
    '<circle cx="200" cy="516" r="175" fill="#22385c"/><path d="M126 354L200 480L274 354" fill="white"/><rect x="158" y="271" width="84" height="106" rx="37" fill="' +
    tint +
    '"/><rect x="98" y="83" width="204" height="244" rx="100" fill="' +
    tint +
    '"/><path d="M88 176Q80 40 207 55Q298 52 316 164Q240 150 212 103Q177 156 88 176" fill="#2e2230"/><g fill="#231d28"><circle cx="157" cy="209" r="9"/><circle cx="243" cy="209" r="9"/></g><path d="M170 261Q200 293 230 261" stroke="#702736" stroke-width="7" stroke-linecap="round" fill="none"/>' +
    (i % 3
      ? ""
      : '<g stroke="#201820" stroke-width="5" fill="none"><circle cx="157" cy="209" r="32"/><circle cx="243" cy="209" r="32"/><path d="M189 210h22"/></g>') +
    "</svg>";
  return sharp(Buffer.from(svg)).webp().toBuffer();
}
export async function project({ sql, url, files, config, report, status }) {
  await mkdir(path, { recursive: true });
  config.school = "Sunrise Academy";
  const photos = [];
  for (let i = 0; i < 20; i++) {
    const id = randomUUID() + ".webp";
    files.set(id, await portrait(i));
    photos.push(id);
  }
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu", "--disable-backgrounding-occluded-windows"],
  });
  const token = randomUUID(),
    key = createHmac("sha256", process.env.SESSION_SECRET)
      .update("session:" + token)
      .digest("hex");
  await sql("update election.sessions set token=$1 where token='teacher'", [
    key,
  ]);
  const original = structuredClone(config.stations);
  async function seed(size) {
    await sql(
      "delete from election.votes;delete from election.decisions;update election.stations set ballots=512;insert into election.history(actor,action) values('staff@example.org','close')",
    );
    let idx = 0;
    for (let i = 0; i < 5; i++) {
      const st = (config.stations[i] = structuredClone(original[i]));
      if (size === 20)
        st.push(
          ...["Sports Captain", "Cultural Captain"].map((name) => ({
            name,
            hidden: false,
          })),
        );
      let k = 0;
      for (const [j, p] of st.entries()) {
        const solo = i === 4 && j === 0,
          tie = i === 1 && j === 0;
        const values = solo ? [0] : tie ? [214, 214, 84] : [302, 144, 66];
        p.candidates = [];
        for (const [a, num] of values.entries()) {
          const id = randomUUID();
          p.candidates.push({
            name: a === 0 ? people[idx] : ["", "Vihan Verma", "Anika Raj"][a],
            id,
            photo: photos[(idx + a) % 20],
            hidden: false,
          });
          if (num)
            await sql(
              "insert into election.votes(post,choice,practice) select $1,$2,false from generate_series(1,$3::integer)",
              [i + "/" + (k + 1), id, num],
            );
        }
        if (!solo) k++;
        idx++;
      }
    }
    await sql(
      "update election.settings set config=$1,phase='Closed',seen=false,version=gen_random_uuid()",
      [config],
    );
  }
  let p;
  try {
    for (const [width, height, size, counts] of [
      [1920, 1080, 10, false],
      [1024, 768, 10, true],
      [1024, 768, 20, false],
      [1920, 1080, 20, true],
    ]) {
      console.log("Testing", width, height, size, counts);
      await seed(size);
      if (width === 1024 && size === 20)
        await sql("update election.stations set ballots=513 where id=3");
      p = await browser.newPage({ viewport: { width, height } });
      p.setDefaultTimeout(10000);
      await p
        .context()
        .addCookies([{ name: "school-session", value: token, url }]);
      p.on("dialog", (d) => d.accept());
      const click = async (name) =>
        p.getByRole("button", { name, exact: true }).click({ force: true });
      const shot = async (n) =>
        p.screenshot({ path: path + n + "-" + width + "-" + size + ".png" });
      const keypress = async (key) => p.keyboard.press(key);
      await p.goto(url);
      await click("Election controls and results");
      if (width === 1920 && size === 10) {
        await click("Assembly reveal");
        await click("Rehearse");
        await p.locator(".announce").waitFor();
        assert.equal((await status(key)).seen, false);
        await keypress("Escape");
        await click("Start the reveal");
        await expect(p.locator(".setupShow [role=alert]")).toContainText(
          "Red House Head",
        );
        await click("← Controls");
        await p.getByText("Open results", { exact: true }).waitFor();
      }
      await click("Open results");
      await expect(p.locator(".sheet")).toHaveCount(5);
      if (width === 1024 && size === 20) {
        await expect(
          p.getByText(/Green House Head — 513 ballots, 512 votes stored/),
        ).toHaveCount(1);
        await sql("update election.stations set ballots=512 where id=3");
        await click("← Controls");
        await click("Open results");
      }
      await expect(p.getByText("Counts match", { exact: true })).toHaveCount(5);
      await expect(p.locator(".won").getByText("Unopposed")).toHaveCount(1);
      const v = (await status(key)).version;
      assert.ok(
        (
          await report("decide", key, {
            version: v,
            post: "1/1",
            choice: config.stations[1][0].candidates[2].id,
            reason: "Wrong person",
          })
        ).error,
      );
      await p.locator(".tieForm select").selectOption({ index: 1 });
      await p
        .locator(".tieForm input")
        .fill("The school chose the winner after a runoff.");
      await click("Record decision");
      await p.getByText(/School decision ·/).waitFor();
      if (width === 1920 && size === 10) {
        await p.pdf({
          path: path + "result-sheet.pdf",
          format: "A4",
          preferCSSPageSize: true,
        });
        const download = p.waitForEvent("download");
        await click("Download CSV");
        await (await download).saveAs(path + "results.csv");
      }
      await click("Assembly reveal");
      if (counts)
        await p
          .getByText("Show vote counts", { exact: true })
          .click({ force: true });
      await click("Start the reveal");
      await p.locator(".announce").waitFor();
      if (width === 1024) await p.context().setOffline(true);
      const expected = [1, 2, 3, 4, 0].flatMap((i) =>
        [...config.stations[i]].reverse(),
      );
      for (const [i, post] of expected.entries()) {
        await expect(p.locator(".announce")).toHaveText(post.name);
        if (i === 0) {
          await p.waitForTimeout(215);
          await shot("title-mid");
        }
        await keypress("Space");
        await p.locator(".countRig").waitFor();
        if (i === 0) {
          await p.waitForTimeout(940);
          await shot("slips-mid");
          await expect(p.locator(".tally strong")).toHaveText("512");
          await keypress("ArrowLeft");
          await p.locator(".announce").waitFor();
          await keypress("PageDown");
          await p.locator(".countRig").waitFor();
        }
        if (width === 1024 && size === 10)
          await expect(p.locator(".tally strong")).toHaveText("512");
        await keypress("ArrowRight");
        await p.locator(".winnerPanel").waitFor();
        if (
          width === 1024 &&
          size === 10 &&
          i !== 0 &&
          post.candidates[0].name !== long
        )
          await p.waitForTimeout(1590);
        await expect(p.locator(".winnerCopy strong")).toHaveText(
          post.candidates[0].name,
        );
        assert.equal(
          await p.locator(".stageCounts").count(),
          Number(counts && post.candidates.length > 1),
        );
        if (!counts)
          assert.ok(
            !(await p.locator(".stage").innerText()).includes("Vihan Verma"),
          );
        if (i === 0 || post.candidates[0].name === long) {
          await p.waitForTimeout(190);
          await shot("rise-mid");
          await p.waitForTimeout(295);
          await shot("grow-mid");
          await p.waitForTimeout(1220);
          await shot(post.candidates[0].name === long ? "long" : "winner");
          if (i === 0 && width === 1920 && size === 10) {
            await p.reload();
            await p
              .getByRole("button", { name: /Continue reveal/ })
              .click({ force: true });
            await p.locator(".winnerPanel").waitFor();
          }
        }
        await keypress("PageDown");
      }
      await expect(p.locator(".delegate")).toHaveCount(size);
      await p.waitForTimeout(215);
      await shot("poster-mid");
      await p.waitForTimeout(450);
      await shot("poster");
      const overflows = await p
        .locator(".delegate,.lane,.poster")
        .evaluateAll(
          (ns) =>
            ns.filter(
              (n) =>
                n.scrollHeight > n.clientHeight + 3 ||
                n.scrollWidth > n.clientWidth + 3,
            ).length,
        );
      assert.equal(overflows, 0);
      await p.context().setOffline(false);
      await p.close();
    }
  } catch (e) {
    if (p && !p.isClosed())
      await p.screenshot({ path: path + "reveal-error.png" });
    throw e;
  } finally {
    await browser.close();
  }
}
