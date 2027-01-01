import { test, expect } from "@playwright/test";
test.use({ channel: "chrome" });
test("the five stations and a complete sample ballot without saving votes", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") requests.push(req.postDataJSON().op);
  });
  page.setDefaultTimeout(9000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("http://127.0.0.1:3096/staff", { waitUntil: "networkidle" });
  await expect(page.locator(".station")).toHaveCount(5);
  await page.screenshot({ path: ".test-output/home.png" });
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Red House");
  await click("Try a sample ballot");
  await click("Start");
  await expect(page.getByRole("heading")).toHaveText("Red House Head");
  await expect(page.getByText("Post 1 of 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await click("Isha");
  await click("Next");
  await expect(page.getByRole("heading")).toHaveText("Red House Deputy Head");
  await click("Diya");
  await click("Review choices");
  await page.getByText("Change").first().click();
  await click("Anaya");
  await click("Review choices");
  await expect(page.getByText("Anaya")).toBeVisible();
  await click("Continue");
  await click("Cast vote");
  await expect(page.getByText("Walkthrough complete")).toBeVisible();
  await click("Exit walkthrough");
  page.setDefaultTimeout(9000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: ".test-output/mobile.png", fullPage: true });
  await click("Try a sample ballot");
  await click("Start");
  await expect(page.getByRole("heading")).toHaveText("Head Boy");
  await page.screenshot({ path: ".test-output/vote.png", fullPage: true });
  expect(requests).toEqual(["status"]);
});
