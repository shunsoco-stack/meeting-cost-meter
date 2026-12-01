import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const playwrightPath = process.env.MCM_PLAYWRIGHT_PATH;
const { chromium, webkit } = await import(
  playwrightPath ? pathToFileURL(playwrightPath).href : "playwright"
);
const origin = process.env.MCM_BROWSER_ORIGIN ?? "http://localhost:3100";
const screenshotDir = ".cache/browser-participants";
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

function setupControls(page) {
  const roleRow = page.locator(".role-row").first();
  return {
    averageMode: page.getByRole("button", { name: "人数 × 平均時給", exact: true }),
    rolesMode: page.getByRole("button", { name: "役職ごとの人数 × 時給", exact: true }),
    start: page.getByRole("button", { name: "この設定で会議を開始" }),
    averageCount: page.getByLabel("参加人数", { exact: true }),
    roleName: roleRow.getByLabel("役職 1", { exact: true }),
    roleCount: roleRow.getByLabel("人数", { exact: true }),
    roleRate: roleRow.getByLabel("時給", { exact: true }),
  };
}

async function assertMobileLayout(page) {
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assert.equal(layout.width, 390);
  assert.ok(layout.scrollWidth <= layout.width, "Page overflows at 390px");
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  const browser = await engine.launch({ headless: true });
  try {
    const rolesPage = await browser.newPage(mobile);
    rolesPage.setDefaultTimeout(10000);
    await rolesPage.goto(origin);
    const roles = setupControls(rolesPage);
    await roles.averageCount.fill("0");
    await roles.rolesMode.click();
    const presetName = await roles.roleName.inputValue();
    const editRole = async () => {
      await roles.roleName.fill("進行役");
      await roles.roleCount.fill("5");
      await roles.roleRate.fill("4200");
    };
    await editRole();
    await roles.rolesMode.click();
    assert.equal(await roles.roleName.inputValue(), "進行役", "Selected mode erased role edits");
    await roles.averageMode.click();
    assert.equal(await roles.averageCount.inputValue(), "0", "Mode switch erased average draft");
    await roles.rolesMode.click();
    assert.equal(await roles.roleName.inputValue(), "進行役");
    assert.equal(await roles.roleCount.inputValue(), "5");
    assert.equal(await roles.roleRate.inputValue(), "4200");
    await rolesPage.getByRole("button", { name: "役職プリセットを読み込む" }).click();
    assert.equal(await roles.roleName.inputValue(), presetName);
    await editRole();
    await assertMobileLayout(rolesPage);
    await rolesPage.screenshot({ path: `${screenshotDir}/${name}-setup.png` });

    await roles.start.click();
    await rolesPage.waitForURL("**/meter");
    await rolesPage.reload();
    assert.equal(await roles.roleName.inputValue(), "進行役");
    assert.equal(await roles.roleCount.inputValue(), "5");
    assert.equal(await roles.roleRate.inputValue(), "4200");
    await assertMobileLayout(rolesPage);
    await rolesPage.screenshot({ path: `${screenshotDir}/${name}-meter.png` });
    await rolesPage.close();

    const averagePage = await browser.newPage(mobile);
    averagePage.setDefaultTimeout(10000);
    await averagePage.goto(origin);
    const average = setupControls(averagePage);
    await average.rolesMode.click();
    await average.roleName.fill("");
    await average.averageMode.click();
    await average.averageCount.fill("8");
    await average.start.click();
    await averagePage.waitForURL("**/meter");
    await averagePage.reload();
    assert.equal(await average.averageCount.inputValue(), "8");
    console.log(`PASS ${name}: participant drafts, submissions, and reloads at 390px`);
  } finally {
    await browser.close();
  }
}
