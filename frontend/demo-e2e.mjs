import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000";
const VIDEO_DIR = "d:\\gym\\gym\\demo-videos";
fs.mkdirSync(VIDEO_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: VIDEO_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(90000);

  const pause = (ms = 1200) => page.waitForTimeout(ms);

  // 1. Public Website: Home & Single Jaipur Branch
  console.log("1. Visiting public home & branches...");
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await pause(1500);
  await page.goto(`${BASE}/locations`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.innerText.includes("Jaisinghpura Khor"));
  const bodyText = await page.innerText("body");
  if (bodyText.includes("Vaishali Nagar") || bodyText.includes("Malviya Nagar")) {
    throw new Error("Sample branches should not be visible on public /branches!");
  }
  await pause(1500);

  // 2. Public Memberships (Google Sheet Ratelist)
  console.log("2. Visiting public memberships...");
  await page.goto(`${BASE}/memberships`, { waitUntil: "domcontentloaded" });
  await pause(1500);

  // 3. Admin Login
  console.log("3. Logging in as Super Admin...");
  await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"], input[name="email"]', "admin@fitmindflows.com");
  await page.fill('input[type="password"], input[name="password"]', "ChangeMe@12345");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/admin**", { timeout: 20000 });
  await pause(1500);

  // 4. Admin Customer CRM Hub
  console.log("4. Visiting /admin/crm...");
  await page.goto(`${BASE}/admin/crm`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Customer CRM", { timeout: 15000 });
  await pause(1500);
  await page.click("text=Owner Analytics").catch(() => {});
  await pause(1500);

  // 5. Admin Gym Operations & Compliance
  console.log("5. Visiting /admin/operations...");
  await page.goto(`${BASE}/admin/operations`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Gym Operations", { timeout: 15000 });
  await pause(1500);

  // 6. Admin Members & Easy Mode
  console.log("6. Visiting /admin/members & /admin/easy...");
  await page.goto(`${BASE}/admin/members`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=New member", { timeout: 15000 });
  await pause(1500);
  await page.goto(`${BASE}/admin/easy`, { waitUntil: "domcontentloaded" });
  await pause(1200);

  // 7. Member Login & Account Flows
  console.log("7. Logging in as Member...");
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"], input[name="email"]', "member@fitmindflows.com");
  await page.fill('input[type="password"], input[name="password"]', "Demo@12345");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/account**", { timeout: 20000 });
  await pause(1500);

  // 8. Member Coaching & Daily Checklist
  console.log("8. Visiting /account/coaching...");
  await page.goto(`${BASE}/account/coaching`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Coaching & PRs", { timeout: 15000 });
  await pause(1500);

  // 9. Invite & Share Reward
  console.log("9. Visiting /account/referrals...");
  await page.goto(`${BASE}/account/referrals`, { waitUntil: "domcontentloaded" });
  await pause(1500);

  // 10. Cash-First Checkout
  console.log("10. Visiting /account/checkout...");
  await page.goto(`${BASE}/account/checkout`, { waitUntil: "domcontentloaded" });
  await pause(1500);

  const videoPath = await page.video().path();
  await context.close();
  await browser.close();

  const finalPath = path.join(VIDEO_DIR, "fitmindflows-client-demo.webm");
  if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
  fs.renameSync(videoPath, finalPath);
  console.log("DEMO_VIDEO_SAVED:", finalPath);
}

run().catch((err) => {
  console.error("E2E_FAILED:", err);
  process.exit(1);
});
