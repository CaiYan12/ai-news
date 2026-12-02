import { chromium } from "playwright";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import assert from "node:assert/strict";

/** 阅读页小组件浮窗与橘鸦期号日历（issue #17，日历浮窗 T1）：
 *  真实浏览器加载生产构建，用受控订阅数据、固定时钟和时区验证浮窗位置、开合、
 *  当月日历、日期格状态、换期与通用主题外观。 */

const root = resolve("dist");
const output = resolve(process.env.AI_NEWS_EVIDENCE || "test-results/issue-calendar");
await mkdir(output, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".xml": "application/xml" };
const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const relative = pathname === "/ai-news/" ? "index.html" : pathname.replace(/^\/ai-news\//, "");
  const file = resolve(root, relative || "index.html");
  if (!file.startsWith(root + sep)) return res.writeHead(404).end();
  try { res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" }).end(await readFile(file)); }
  catch { res.writeHead(404).end(); }
});
await new Promise((next) => server.listen(0, "127.0.0.1", next));
const url = `http://127.0.0.1:${server.address().port}/ai-news/`;

/** 受控期号：link 是橘鸦标注日期，pubDate 故意留成跨时区时当地还是前一天。 */
const issueBody = (date) => `<h1>橘鸦AI早报 ${date}</h1><h2>要闻</h2><h3>${date} 的第一条新闻</h3>
<blockquote>导语</blockquote><p>${"正文段落内容，用来撑开阅读页并检查浮窗随视口固定。".repeat(60)}</p>
<hr><p><a href="https://example.com/full">查看网页全文</a> · <a href="https://example.com/issue.md">查看 Markdown</a></p>`;
const issue = (date, pubDate = new Date(`${date}T01:36:00Z`).toUTCString()) => ({
  date,
  guid: `https://daily.juya.uk/issues/${date}/`,
  link: `https://daily.juya.uk/issues/${date}/`,
  pubDate,
});
const issues = [
  issue("2026-09-02"),
  // 橘鸦标注 9 月 1 日，发布日期在上海却还是 8 月 31 日
  issue("2026-09-01", "Mon, 31 Aug 2026 15:00:00 GMT"),
  issue("2026-08-24"),
  issue("2026-09-05"),
];
const xmlEscape = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const feed = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>橘鸦AI早报</title>
${issues.map((item) => `<item><title>${item.date}</title><link>${item.link}</link><guid>${item.guid}</guid><pubDate>${item.pubDate}</pubDate><description>期号 ${item.date}</description><content:encoded>${xmlEscape(issueBody(item.date))}</content:encoded></item>`).join("\n")}
</channel></rss>`;
const image = await readFile("public/avatar.webp");

const hexToRgb = (hex) => {
  const value = hex.replace("#", "");
  return `rgb(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)})`;
};
const tokensOf = (page) => page.evaluate(() => {
  const style = getComputedStyle(document.documentElement);
  const read = (name) => style.getPropertyValue(name).trim();
  return { accent: read("--t-accent"), onAccent: read("--t-on-accent"), textSecondary: read("--t-text-secondary"), card: read("--t-card"), border: read("--t-border"), chip: read("--t-chip") };
});
const dayStyle = (page, date) => page.locator(`[data-issue-calendar] [data-date="${date}"]`).evaluate((node) => {
  const style = getComputedStyle(node);
  return {
    state: node.getAttribute("data-state"),
    tag: node.tagName.toLowerCase(),
    current: node.getAttribute("aria-current"),
    background: style.backgroundColor,
    color: style.color,
    borderColor: style.borderTopColor,
    borderWidth: style.borderTopWidth,
  };
});
const openedIssue = (page) => decodeURIComponent(page.url().split("#/issue/")[1] ?? "");
/** 按钮继承 index.css 的主题过渡（底色/描边/文字色 0.2s），改状态后等过渡结束再读计算样式 */
const settle = (page) => page.waitForTimeout(260);
/** 按标题打开指定日期的一期（列表按发布时间倒序，9 月 5 日排在最前） */
const openIssue = async (page, date) => {
  await page.locator("article[role=\"button\"]").filter({ hasText: date }).first().click();
  await page.waitForURL(/#\/issue\//);
};
const widgetBox = async (page, selector) => {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, `${selector} has a box`);
  return { top: Math.round(box.y), right: Math.round(box.x + box.width), width: Math.round(box.width) };
};

const browser = await chromium.launch();
try {
  // ---- 桌面：Windows Light，今天 2026-09-02（Asia/Shanghai）----
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Shanghai" });
  const page = await desktop.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  await page.clock.setFixedTime(new Date("2026-09-02T04:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("ai-daily:v1", JSON.stringify({
    version: 1,
    settings: { themeMode: "light", lightThemeId: "windows-light", juyaLightStyleId: "off", juyaDarkStyleId: "off", historyRetentionDays: 0 },
    articles: [], history: {}, lastRefreshedAt: null,
  })));
  await page.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feed }));
  await page.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  await page.goto(url);

  // 订阅页：期号列表入口不变，阅读页浮窗不出现
  const items = page.locator("article[role=\"button\"]");
  await items.first().waitFor();
  assert.equal(await items.count(), 4, "subscription page keeps its issue list");
  assert.equal(await page.locator("[data-issue-widget]").count(), 0, "no widget on the subscription page");

  await openIssue(page, "2026-09-02");
  await page.locator("[data-reader-column]").waitFor();
  const widget = page.locator("[data-issue-widget]");
  await widget.waitFor();
  assert.equal(await widget.getAttribute("data-expanded"), "true", "a wide reading page opens the card by default");
  assert.equal(await page.locator("[data-issue-widget-capsule]").count(), 0);
  const card = page.locator("[data-issue-widget-frame]");
  await card.waitFor();
  assert.equal(await card.isVisible(), true);

  // 位置：双层吸顶栏下方、右上角贴边；正文保持居中
  const header = await page.locator("[data-reader-header]").boundingBox();
  const column = await page.locator("[data-reader-column]").boundingBox();
  const frame = await page.locator("[data-issue-widget-frame]").boundingBox();
  assert.ok(frame.y >= header.y + header.height, `the widget sits below the sticky header: ${JSON.stringify({ frame: frame.y, header: header.y + header.height })}`);
  assert.ok(Math.abs(frame.x + frame.width - (1280 - 12)) <= 1, "the widget keeps a right inset");
  assert.ok(Math.abs(column.x + column.width / 2 - 640) <= 1, "the reading column stays centred");
  assert.ok(frame.x >= column.x + column.width + 8, "the expanded card uses the right gutter, not the text column");

  // 日历结构：设备当月、周一至周日、首尾空白格
  const tokens = await tokensOf(page);
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "the card initially shows the device month");
  assert.deepEqual(await page.locator(".issue-calendar-weekdays span").allInnerTexts(), ["一", "二", "三", "四", "五", "六", "日"]);
  const grid = page.locator("[data-issue-calendar] .issue-calendar-grid > *");
  const cells = await grid.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-date")));
  assert.equal(cells.length, 35, "September 2026 spans five Monday-first weeks");
  // 排版对齐：年月标题居中，星期与日期列对齐，数字在圆内居中
  const layout = await page.evaluate(() => {
    const centre = (element) => { const box = element.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; };
    const card = centre(document.querySelector("[data-issue-widget-frame]"));
    const title = centre(document.querySelector("[data-calendar-title]"));
    const weekdays = [...document.querySelectorAll(".issue-calendar-weekdays span")].map((node) => centre(node).x);
    const day = (date) => document.querySelector(`[data-date="${date}"]`);
    const digit = (date) => {
      const range = document.createRange();
      range.selectNodeContents(day(date));
      const text = range.getBoundingClientRect();
      return { x: text.left + text.width / 2, y: text.top + text.height / 2 };
    };
    const box = (date) => centre(day(date));
    return {
      titleOffset: title.x - card.x,
      columnOffsets: [box("2026-09-01").x - weekdays[1], box("2026-09-06").x - weekdays[6]],
      todayDigit: { x: digit("2026-09-02").x - box("2026-09-02").x, y: digit("2026-09-02").y - box("2026-09-02").y },
      currentDigit: { x: digit("2026-09-01").x - box("2026-09-01").x, y: digit("2026-09-01").y - box("2026-09-01").y },
    };
  });
  assert.ok(Math.abs(layout.titleOffset) <= 1, `the month title is centred in the card: ${layout.titleOffset}`);
  assert.ok(layout.columnOffsets.every((offset) => Math.abs(offset) <= 1), `weekday labels line up with the date columns: ${layout.columnOffsets}`);
  assert.ok(Math.abs(layout.todayDigit.x) <= 1 && Math.abs(layout.todayDigit.y) <= 1, `the digit is centred in the solid circle: ${JSON.stringify(layout.todayDigit)}`);
  assert.ok(Math.abs(layout.currentDigit.x) <= 1 && Math.abs(layout.currentDigit.y) <= 1, `the digit is centred in the outline circle: ${JSON.stringify(layout.currentDigit)}`);

  // 归期以橘鸦标注日期为准：这一期的发布日期在上海还是 8 月 31 日
  await page.locator("[data-calendar-prev]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年8月");
  assert.equal((await dayStyle(page, "2026-08-31")).state, "unavailable", "an issue is filed by its Juya date, not its local publish date");
  assert.equal(await page.locator('[data-date="2026-08-31"]').evaluate((node) => node.tagName.toLowerCase()), "span");
  assert.equal((await dayStyle(page, "2026-08-24")).state, "available", "the August issue is reachable from the calendar");
  // 收起再展开仍停在刚翻到的月份（卡片只是隐藏，日历没有卸载）
  await page.locator("[data-widget-collapse]").click();
  await page.locator("[data-issue-widget-capsule]").waitFor();
  await page.locator("[data-issue-widget-capsule]").click();
  await page.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年8月", "collapsing and re-opening keeps the browsed month");
  await page.locator("[data-calendar-next]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "the arrows come back to the device month");

  assert.equal(cells[0], null, "September 1st is a Tuesday, Monday stays blank");
  assert.deepEqual(cells.slice(1, 3), ["2026-09-01", "2026-09-02"]);
  assert.deepEqual(cells.slice(-4), [null, null, null, null], "September 30th is a Wednesday, the week is padded out");

  // 日期格状态与外观
  const today = await dayStyle(page, "2026-09-02");
  assert.equal(today.state, "today-open", "today has an openable issue");
  assert.equal(today.tag, "button");
  assert.equal(today.current, "date");
  assert.equal(today.background, hexToRgb(tokens.accent), "today uses the solid accent circle");
  assert.equal(today.color, hexToRgb(tokens.onAccent), "today writes in the on-accent colour");
  const available = await dayStyle(page, "2026-09-01");
  assert.equal(available.state, "available");
  assert.equal(available.tag, "button");
  assert.equal(available.background, "rgba(0, 0, 0, 0)", "available dates keep a transparent background");
  assert.equal(available.color, hexToRgb(tokens.accent), "available dates use the accent text colour");
  assert.equal((await dayStyle(page, "2026-09-05")).state, "available", "an already collected future issue is openable");
  const unavailable = await dayStyle(page, "2026-09-03");
  assert.equal(unavailable.state, "unavailable");
  assert.equal(unavailable.tag, "span", "dates without an issue are not interactive");
  assert.equal(unavailable.color, hexToRgb(tokens.textSecondary), "dates without an issue stay grey");
  await page.locator('[data-date="2026-09-01"]').hover();
  await settle(page);
  assert.equal((await dayStyle(page, "2026-09-01")).background, hexToRgb(tokens.chip), "hovering an available date deepens its background");
  assert.equal(available.borderColor, "rgba(0, 0, 0, 0)", "available dates carry no visible outline");

  // 点正在读的期号日期：正文与滚动位置都不动
  await page.evaluate(() => window.scrollTo(0, 320));
  const beforeRepeat = { url: page.url(), scroll: await page.evaluate(() => window.scrollY) };
  await page.locator('[data-date="2026-09-02"]').click();
  assert.equal(page.url(), beforeRepeat.url, "selecting the issue being read keeps the route");
  assert.equal(await page.evaluate(() => window.scrollY), beforeRepeat.scroll, "selecting the issue being read keeps the scroll position");

  // 滚动正文后浮窗仍可操作；收起为同一锚点的三点胶囊
  await page.evaluate(() => window.scrollTo(0, 620));
  const scrolled = await widgetBox(page, "[data-issue-widget-frame]");
  assert.deepEqual({ top: scrolled.top, right: scrolled.right }, { top: Math.round(frame.y), right: Math.round(frame.x + frame.width) }, "the widget stays put while the body scrolls");
  const controls = await page.locator("[data-widget-collapse]").boundingBox();
  const icon = await page.locator("[data-widget-collapse] svg").boundingBox();
  assert.ok(Math.abs(controls.x + controls.width / 2 - (icon.x + icon.width / 2)) <= 1 && Math.abs(controls.y + controls.height / 2 - (icon.y + icon.height / 2)) <= 1, "the collapse icon is centred in its button");
  await page.locator("[data-widget-collapse]").click();
  await page.locator("[data-issue-widget-capsule]").waitFor();
  assert.equal(await widget.getAttribute("data-expanded"), "false");
  assert.equal(await page.locator("[data-issue-widget-frame]").isVisible(), false, "collapsing hides the card");
  const capsule = await widgetBox(page, "[data-issue-widget-capsule]");
  assert.equal(capsule.right, scrolled.right, "the capsule keeps the same right anchor");
  assert.equal(capsule.top, scrolled.top, "the capsule keeps the same top anchor");
  const capsuleIcon = await page.locator("[data-issue-widget-capsule] svg").boundingBox();
  const capsuleBox = await page.locator("[data-issue-widget-capsule]").boundingBox();
  assert.ok(Math.abs(capsuleBox.x + capsuleBox.width / 2 - (capsuleIcon.x + capsuleIcon.width / 2)) <= 1, "the three-dot icon is centred in the capsule");
  await page.locator("[data-issue-widget-capsule]").click();
  await card.waitFor();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "re-opening keeps the browsed month");

  // 换到另一期：同一标签从顶部打开
  await page.locator('[data-date="2026-09-01"]').click();
  await page.waitForFunction((guid) => decodeURIComponent(location.hash).includes(guid), issues[1].guid);
  await page.waitForFunction(() => window.scrollY === 0);
  assert.equal(openedIssue(page), issues[1].guid, "selecting another date opens that issue in the same tab");
  await page.waitForFunction(() => document.querySelector(".view-nav")?.textContent?.includes("2026-09-01"));
  await settle(page);
  assert.match(await page.locator(".view-nav").innerText(), /2026-09-01/, "the reading toolbar follows the newly opened issue");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "the newly opened issue starts at the article top");
  const current = await dayStyle(page, "2026-09-01");
  assert.equal(current.state, "current");
  assert.equal(current.tag, "button");
  assert.equal(current.background, "rgba(0, 0, 0, 0)", "the issue being read is drawn as an outline");
  assert.equal(current.borderColor, hexToRgb(tokens.accent));
  assert.equal(current.borderWidth, "1px");
  assert.equal(current.color, hexToRgb(tokens.accent));
  assert.equal((await dayStyle(page, "2026-09-02")).state, "today-open", "today keeps its solid accent circle");
  assert.equal((await dayStyle(page, "2026-09-03")).state, "unavailable");

  // 今天不是当前期号时，点今天切到当天那一期
  await page.locator('[data-date="2026-09-02"]').click();
  await page.waitForFunction((guid) => decodeURIComponent(location.hash).includes(guid), issues[0].guid);
  assert.equal(openedIssue(page), issues[0].guid, "a today cell with an issue opens that issue");
  assert.equal(page.url().includes("#/issue/"), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the fixed widget adds no horizontal overflow");

  // Windows Light 外框复用内容缩放控件的卡片底、细边框和轻阴影
  const frameStyle = await page.locator("[data-issue-widget-frame]").evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, border: style.borderTopColor, width: style.borderTopWidth, shadow: style.boxShadow, radius: style.borderTopLeftRadius };
  });
  const zoomStyle = await page.getByLabel("内容缩放").evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, border: style.borderTopColor, width: style.borderTopWidth, shadow: style.boxShadow };
  });
  assert.equal(frameStyle.background, hexToRgb(tokens.card));
  assert.equal(frameStyle.border, hexToRgb(tokens.border));
  assert.equal(frameStyle.width, "1px");
  assert.notEqual(frameStyle.shadow, "none");
  assert.equal(frameStyle.shadow, zoomStyle.shadow, "the frame reuses the zoom control's light shadow");
  assert.equal(zoomStyle.background, frameStyle.background);
  assert.equal(zoomStyle.border, frameStyle.border);
  assert.equal(zoomStyle.width, frameStyle.width);
  const capsuleShadow = await page.locator("[data-issue-widget-capsule]").count().then(async (count) => {
    if (count === 0) await page.locator("[data-widget-collapse]").click();
    const shadow = await page.locator("[data-issue-widget-capsule]").evaluate((node) => getComputedStyle(node).boxShadow);
    await page.locator("[data-issue-widget-capsule]").click();
    return shadow;
  });
  assert.equal(capsuleShadow, frameStyle.shadow, "the three-dot capsule shares the frame's shadow");
  await page.screenshot({ path: resolve(output, "1280-light-reader.png"), fullPage: false, animations: "disabled" });

  // 正文缩放不影响浮窗自身尺寸
  const beforeZoom = await widgetBox(page, "[data-issue-widget-frame]").catch(() => null);
  await page.getByRole("button", { name: "放大", exact: true }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-zoom-content]")).zoom === "1.05");
  let zoomed = await widgetBox(page, "[data-issue-widget-frame]").catch(() => null);
  if (!zoomed) {
    await page.locator("[data-issue-widget-capsule]").click();
    zoomed = await widgetBox(page, "[data-issue-widget-frame]");
  }
  assert.equal(zoomed.width, beforeZoom.width, "the widget keeps its own size when the body is zoomed");
  assert.equal(zoomed.right, beforeZoom.right, "zooming the body keeps the widget on its corner");
  await page.getByRole("button", { name: "重置为 100%" }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-zoom-content]")).zoom === "1");
  await desktop.close();

  // ---- 暗色：同一套通用外观 ----
  const dark = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Shanghai", colorScheme: "dark" });
  const darkPage = await dark.newPage();
  await darkPage.clock.setFixedTime(new Date("2026-09-02T04:00:00Z"));
  await darkPage.addInitScript(() => localStorage.setItem("ai-daily:v1", JSON.stringify({
    version: 1,
    settings: { themeMode: "dark", lightThemeId: "windows-light", darkThemeId: "windows-dark", juyaLightStyleId: "off", juyaDarkStyleId: "off", historyRetentionDays: 0 },
    articles: [], history: {}, lastRefreshedAt: null,
  })));
  await darkPage.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feed }));
  await darkPage.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  await darkPage.goto(url);
  await openIssue(darkPage, "2026-09-02");
  await darkPage.locator("[data-issue-widget-frame]").waitFor();
  const darkTokens = await tokensOf(darkPage);
  assert.equal(hexToRgb(darkTokens.card), "rgb(45, 45, 45)", "the dark reading page uses Windows Dark");
  assert.equal(await darkPage.locator("[data-issue-widget-frame]").evaluate((node) => getComputedStyle(node).backgroundColor), hexToRgb(darkTokens.card), "the frame follows the current generic theme in dark mode");
  const darkToday = await dayStyle(darkPage, "2026-09-02");
  assert.equal(darkToday.background, hexToRgb(darkTokens.accent));
  assert.equal(darkToday.color, hexToRgb(darkTokens.onAccent));
  await darkPage.screenshot({ path: resolve(output, "1280-dark-reader.png"), fullPage: false, animations: "disabled" });
  await dark.close();

  // ---- 今天没有期号：灰色实心圆，不可点击 ----
  const quiet = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Shanghai" });
  const quietPage = await quiet.newPage();
  await quietPage.clock.setFixedTime(new Date("2026-09-03T04:00:00Z"));
  await quietPage.addInitScript(() => localStorage.setItem("ai-daily:v1", JSON.stringify({
    version: 1,
    settings: { themeMode: "light", lightThemeId: "windows-light", juyaLightStyleId: "off", juyaDarkStyleId: "off", historyRetentionDays: 0 },
    articles: [], history: {}, lastRefreshedAt: null,
  })));
  await quietPage.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feed }));
  await quietPage.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  await quietPage.goto(url);
  await openIssue(quietPage, "2026-09-01");
  await quietPage.locator("[data-issue-widget-frame]").waitFor();
  const quietTokens = await tokensOf(quietPage);
  const quietToday = await dayStyle(quietPage, "2026-09-03");
  assert.equal(quietToday.state, "today-closed", "today is marked even when it has no issue");
  assert.equal(quietToday.tag, "span");
  assert.equal(quietToday.background, hexToRgb(quietTokens.textSecondary), "a day without an issue fills grey");
  assert.equal(quietToday.color, hexToRgb(quietTokens.onAccent), "today without an issue writes on the grey circle");
  const quietUrl = quietPage.url();
  await quietPage.locator('[data-date="2026-09-03"]').click();
  assert.equal(quietPage.url(), quietUrl, "a date without an issue does not navigate");
  await quietPage.locator('[data-date="2026-09-04"]').click();
  assert.equal(quietPage.url(), quietUrl, "a grey date does not navigate");
  assert.equal((await dayStyle(quietPage, "2026-09-01")).state, "current", "the issue being read is outlined");
  await quiet.close();

  // ---- 启用橘鸦定制风格：仍使用通用浮窗外观 ----
  const juya = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Shanghai" });
  const juyaPage = await juya.newPage();
  await juyaPage.clock.setFixedTime(new Date("2026-09-02T04:00:00Z"));
  await juyaPage.addInitScript(() => localStorage.setItem("ai-daily:v1", JSON.stringify({
    version: 1,
    settings: { themeMode: "light", lightThemeId: "windows-light", juyaLightStyleId: "folio", juyaDarkStyleId: "nocturne", historyRetentionDays: 0 },
    articles: [], history: {}, lastRefreshedAt: null,
  })));
  await juyaPage.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feed }));
  await juyaPage.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  // 橘鸦定制风格的订阅页由模板渲染，这里直接进阅读路由，同时验证直达链接下的浮窗
  await juyaPage.goto(`${url}#/issue/${encodeURIComponent(issues[0].guid)}`);
  await juyaPage.locator('[data-zoom-content] [data-juya-variant="folio-light"]').waitFor();
  await juyaPage.locator("[data-issue-widget]").waitFor();
  const juyaTokens = await tokensOf(juyaPage);
  assert.equal(await juyaPage.locator("[data-issue-widget-frame]").count(), 1, "the widget keeps working on a customised issue");
  assert.equal(await juyaPage.locator("[data-issue-widget-frame]").evaluate((node) => getComputedStyle(node).backgroundColor), hexToRgb(juyaTokens.card), "a customised issue keeps the generic frame colours");
  const juyaToday = await dayStyle(juyaPage, "2026-09-02");
  assert.equal(juyaToday.state, "today-open");
  assert.equal(juyaToday.background, hexToRgb(juyaTokens.accent), "a customised issue keeps the generic today fill");
  assert.equal((await dayStyle(juyaPage, "2026-09-03")).color, hexToRgb(juyaTokens.textSecondary), "a customised issue keeps the generic grey dates");
  assert.equal((await dayStyle(juyaPage, "2026-09-01")).color, hexToRgb(juyaTokens.accent), "a customised issue keeps the generic accent dates");
  await juyaPage.screenshot({ path: resolve(output, "1280-juya-folio-reader.png"), fullPage: false, animations: "disabled" });
  await juya.close();

  // ---- 窄屏：右侧空间不足，先给三点入口 ----
  const narrow = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Shanghai", reducedMotion: "reduce" });
  const narrowPage = await narrow.newPage();
  await narrowPage.clock.setFixedTime(new Date("2026-09-02T04:00:00Z"));
  await narrowPage.addInitScript(() => localStorage.setItem("ai-daily:v1", JSON.stringify({
    version: 1,
    settings: { themeMode: "light", lightThemeId: "windows-light", juyaLightStyleId: "off", juyaDarkStyleId: "off", historyRetentionDays: 0 },
    articles: [], history: {}, lastRefreshedAt: null,
  })));
  await narrowPage.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feed }));
  await narrowPage.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  await narrowPage.goto(url);
  await openIssue(narrowPage, "2026-09-02");
  await narrowPage.locator("[data-issue-widget-capsule]").waitFor();
  assert.equal(await narrowPage.locator("[data-issue-widget]").getAttribute("data-expanded"), "false", "a narrow page starts from the three-dot entry");
  assert.equal(await narrowPage.locator("[data-issue-widget-frame]").isVisible(), false, "no card covers the body by default");
  assert.equal(await narrowPage.locator("[data-reader-column]").isVisible(), true, "the body stays visible");
  const narrowCapsule = await narrowPage.locator("[data-issue-widget-capsule]").boundingBox();
  assert.ok(narrowCapsule.x + narrowCapsule.width <= 390, "the capsule stays inside the viewport");
  assert.ok(await narrowPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the widget adds no horizontal overflow on narrow screens");
  await narrowPage.screenshot({ path: resolve(output, "390-collapsed-reader.png"), fullPage: false, animations: "disabled" });
  await narrowPage.locator("[data-issue-widget-capsule]").click();
  await narrowPage.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await narrowPage.locator("[data-calendar-title]").innerText(), "2026年9月");
  await narrowPage.screenshot({ path: resolve(output, "390-expanded-reader.png"), fullPage: false, animations: "disabled" });
  await narrow.close();

  assert.deepEqual(errors, [], "the reading page reports no errors");
  console.log(`PASS reading widget, month calendar, date states, issue switching and generic appearance; evidence: ${output}`);
} finally {
  await browser.close();
  await new Promise((next) => server.close(next));
}
