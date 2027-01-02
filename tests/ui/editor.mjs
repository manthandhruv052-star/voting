import { chromium, expect } from "@playwright/test";
import sharp from "sharp";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
export async function exercise(url, admin, password, files) {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu", "--disable-backgrounding-occluded-windows"],
  });
  const page = async () => {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    p.setDefaultTimeout(12000);
    await p.goto(url, { waitUntil: "networkidle" });
    return p;
  };
  await mkdir(".test-output", { recursive: true });
  const shot = (p, name) =>
    p.screenshot({ path: ".test-output/" + name + ".png", fullPage: true });
  const p = await page(),
    l = await page();
  const click = (context, name) =>
    context
      .getByRole("button", { name, exact: true })
      .first()
      .click({ force: true });
  const submit = async (context, pw) => {
    const input = context.locator("[name=pass]");
    await input.fill(pw);
    await input.press("Enter");
  };
  const saved = () => expect(p.getByRole("status")).toHaveText("Saved");
  const type = async (label, value) => {
    const input = p.getByLabel(label, { exact: true });
    await input.fill(value);
    await input.press("Enter");
    await saved();
  };
  const long = "Ananyashri".repeat(4);
  const names = ["Aarav Sharma", "Isha Rao", "Kabir Das", long];
  const verify = async (context, expected) => {
    await expect(context.locator(".person")).toHaveCount(expected.length);
    await expect(context.locator(".identity")).toHaveText(expected);
    await expect
      .poll(() =>
        context
          .locator(".portrait")
          .evaluateAll(
            (nodes) =>
              nodes.filter(
                (n) => n.naturalWidth === 800 && n.naturalHeight === 1000,
              ).length,
          ),
      )
      .toBe(expected.length);
  };
  try {
    await click(p, "Moderator");
    await p.getByText("Moderator password").waitFor();
    await submit(p, admin);
    await click(p, "Settings");
    await type("School name", "Sunrise Academy");
    await click(p, "Generate backup code");
    const backup = p.locator(".preferences strong");
    await backup.waitFor();
    await submit(l, password);
    await click(l, "Use backup code");
    await l.locator(".digits").fill(await backup.innerText());
    await expect(l.locator(".school")).toContainText("Sunrise Academy");
    await click(p, "Red House");
    const section = p.locator(".postEditor").first();
    for (const [i, name] of names.entries()) {
      await click(section, "+ Add candidate");
      await type("Candidate " + (i + 1) + " name", name);
      const colour = ["#c2d6ec", "#f4c2ae", "#c1dbcd", "#e0c9ea"][i];
      const svg = Buffer.from(
        '<svg width="800" height="1000" xmlns="http://www.w3.org/2000/svg"><rect width="800" height="1000" fill="' +
          colour +
          '"/><circle cx="400" cy="365" r="205" fill="#47566b"/><circle cx="400" cy="1050" r="385" fill="#47566b"/></svg>',
      );
      let buffer =
        i === 1
          ? await sharp(svg)
              .rotate(-90)
              .withMetadata({ orientation: 6 })
              .jpeg()
              .toBuffer()
          : await sharp(svg).jpeg().toBuffer();
      if (i === 0)
        buffer = Buffer.concat([
          buffer,
          Buffer.alloc(10 * 1024 * 1024 - buffer.length),
        ]);
      await section.locator(".photoTarget input").nth(i).setInputFiles({
        name: "portrait.jpg",
        mimeType: "image/jpeg",
        buffer,
      });
      await p.locator("canvas").waitFor();
      if (i === 1) {
        await p.locator("input[type=range]").press("ArrowRight");
        await p.locator("canvas").press("ArrowUp");
        await shot(p, "crop");
      }
      await click(p, "Save photo");
      await p.locator("dialog").waitFor({ state: "hidden" });
      await saved();
      const meta = await sharp([...files.values()].at(-1)).metadata();
      assert.equal(meta.width, 800);
      assert.equal(meta.height, 1000);
      assert.equal(meta.exif, undefined);
    }
    await click(p, "Hide post");
    await saved();
    await click(p, "Show post");
    await saved();
    await click(p.locator(".postEditor").nth(1), "Hide post");
    await saved();
    await click(l, "Red House");
    await click(l, "Start Red House");
    await verify(l, names);
    await click(l, "Cancel ballot");
    await submit(l, password);
    await l.getByText("Unlock one ballot").waitFor();
    await type("Candidate 1 name", "Aarav Shah");
    await click(section, "Move right");
    await saved();
    const expected = ["Isha Rao", "Aarav Shah", "Kabir Das", long];
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, "editor");
    await click(p, "Preview ballot");
    await verify(p, expected);
    await shot(p, "preview");
    await p.locator(".person").first().click({ force: true });
    await click(p, "Next");
    await click(p, "Cast my vote");
    await p.locator(".paper").waitFor();
    await click(p, "Exit preview");
    await submit(l, password);
    await verify(l, expected);
    await shot(l, "station");
    console.log(
      "Red House verified: school, four photos, 10 MiB, EXIF 6, 40 letters, hidden deputy, rename, move, preview and next unlock",
    );
  } catch (e) {
    await shot(p, "editor-error");
    await shot(l, "station-error");
    throw e;
  } finally {
    await browser.close();
  }
}
