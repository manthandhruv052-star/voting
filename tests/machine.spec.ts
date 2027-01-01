import { test, expect } from "@playwright/test";
import { names } from "../app/model";
test.use({ channel: "chrome" });
test.describe.configure({ mode: "parallel", timeout: 70000 });
for (const width of [1366, 1920])
  for (const [i, station] of names.entries()) {
    test(width + " " + station, async ({ page, context }) => {
      const height = width === 1366 ? 768 : 1080;
      page.setDefaultTimeout(9000);
      await page.setViewportSize({ width, height });
      await page.clock.install({ time: new Date("2026-01-02T10:00Z") });
      const click = async (name: string) =>
        page
          .getByRole("button", { name, exact: true })
          .click({ timeout: 6000 });
      const press = async (key: string) => page.keyboard.press(key);
      const shot = async (name: string) => {
        await page.screenshot({
          path: ".test-output/screens/" + width + "/" + i + "-" + name + ".png",
        });
        const issues = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              ".person,.case,.machine,.paper,.identity",
            ),
          ]
            .filter(
              (el) =>
                el.scrollHeight > el.clientHeight + 2 ||
                el.scrollWidth > el.clientWidth + 2 ||
                el.getBoundingClientRect().bottom > innerHeight + 1,
            )
            .map((x) => x.className),
        );
        if (issues.length) console.log(width, station, name, issues);
      };
      await page.goto("http://127.0.0.1:3096/", { waitUntil: "networkidle" });
      async function auth(first = false) {
        if (first) await shot("01-password");
        await page.locator("[name=pass]").fill("practice");
        await press("Enter");
        await page.locator("[type=email]").waitFor();
        if (first) await shot("02-email");
        await press("Enter");
        const code = await page.locator("p strong").innerText();
        if (first) await shot("03-code");
        await page.locator(".digits").fill(code);
        if (first) await shot("04-home");
      }
      await auth(true);
      await click("Results");
      await shot("05-results");
      await click("Back");
      await click("Moderator");
      await shot("06-settings");
      await click("Done");
      await click(station);
      await shot("07-setup");
      await click("Start " + station);
      await shot("08-first");
      await press("Enter");
      await shot("09-empty");
      await press(i === 0 ? "4" : i === 1 ? "3" : "1");
      await shot("10-selected");
      await press("Enter");
      if (i !== 3) {
        await shot("11-second");
        await press("2");
        await press("Enter");
      }
      await page.locator(".summary").waitFor();
      await shot("12-review");
      await page.clock.pauseAt(new Date("2026-01-02T10:01Z"));
      await context.setOffline(true);
      await press("Enter");
      await page.locator(".machine [role=alert]").waitFor({ timeout: 4000 });
      await shot("13-retry");
      await context.setOffline(false);
      await page.clock.fastForward(1700);
      await expect(page.locator(".paper")).toHaveCount(1);
      await page.waitForTimeout(920);
      await shot("14-slip");
      await page.clock.fastForward(4600);
      await page.getByText(/Your vote is recorded/).waitFor();
      await shot("15-done");
      await page.clock.fastForward(4500);
      await page.getByText("Ballots today: 1").waitFor();
      await shot("16-locked");
      await page.keyboard.type("wrong");
      await press("Enter");
      await shot("17-wrong");
      await context.setOffline(true);
      await page.getByText(/No internet/).waitFor();
      await shot("18-offline");
      await context.setOffline(false);
      await page.locator("[name=pass]").waitFor();
      await page.keyboard.type("practice");
      await press("Enter");
      await page.locator(".ballot").waitFor();
      await page.clock.fastForward(121000);
      await page.getByText(/Please ask/).waitFor();
      await shot("19-timeout");
      await page.keyboard.type("practice");
      await press("Enter");
      for (const mode of ["Not open", "Closed", "No candidates", "Practice"]) {
        await click("End practice session");
        await auth();
        await click("Moderator");
        await page.locator("select").selectOption(mode);
        if (mode === "Practice") await page.locator("[type=checkbox]").check();
        await click("Done");
        await click(station);
        await click("Start " + station);
        await shot("20-" + mode);
      }
      if (i === 4) {
        await press("1");
        await press("Enter");
        await shot("21-nine");
      }
    });
  }
