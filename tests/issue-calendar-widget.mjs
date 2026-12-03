import { chromium } from "playwright";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import assert from "node:assert/strict";

/** 阅读页小组件浮窗与橘鸦期号日历（issue #17，日历浮窗 T1；issue #18，T2；issue #19，T3；issue #20，T4）：
 *  真实浏览器加载生产构建，用受控订阅数据、固定时钟和时区验证浮窗位置、开合、
 *  当月日历、日期格状态、换期与通用主题外观；按月浏览往期、跨时区可用期号、
 *  中间空月与翻月边界、浏览月份的保留与重置；窄屏与正文缩放后的开合、临时展开的
 *  三种收回方式、宽屏偏好的换期与刷新持久化、开合锚点与动效、减少动态效果与排版对齐；
 *  跨期阅读后浏览器后退恢复上一期的正文位置与浏览月份、逐期回退、点当前期号日期保持位置，
 *  以及阅读工具栏的「返回」一步回到订阅页并从设备当月重新开始。 */

const root = resolve("dist");
const output = resolve(process.env.AI_NEWS_EVIDENCE || "test-results/issue-calendar");
await mkdir(output, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".xml": "application/xml" };
const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const relative = pathname === "/ai-news/" ? "index.html" : pathname.replace(/^\/ai-news\//, "");
  const file = resolve(root, relative || "index.html");
  if (!file.startsWith(root + sep)) return res.writeHead(404).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((next) => server.listen(0, "127.0.0.1", next));
const url = `http://127.0.0.1:${server.address().port}/ai-news/`;

/** 受控期号：link 是橘鸦标注日期，pubDate 故意留成跨时区时当地还是前一天。 */
const issueBody = (date) => `<h1>橘鸦AI早报 ${date}</h1><h2>要闻</h2><h3>${date} 的第一条新闻</h3>
<blockquote>导语</blockquote><p>${"正文段落内容，用来撑开阅读页并检查浮窗随视口固定。".repeat(60)}</p>
<hr><p><a href="https://example.com/full">查看网页全文</a> · <a href="https://example.com/issue.md">查看 Markdown</a></p>`;
const guidOf = (date) => `https://daily.juya.uk/issues/${date}/`;
const issue = (date, pubDate = new Date(`${date}T01:36:00Z`).toUTCString()) => ({
  date,
  guid: guidOf(date),
  link: guidOf(date),
  pubDate,
});
const issues = [
  issue("2026-09-02"),
  // 橘鸦标注 9 月 1 日，发布日期在上海却还是 8 月 31 日
  issue("2026-09-01", "Mon, 31 Aug 2026 15:00:00 GMT"),
  issue("2026-08-24"),
  // 三月与九月之间的四月至八月没有任何期号，用来检查中间空月；
  // 2026 年 3 月是六周月份，翻到最早月份时卡片高度会变化。
  issue("2026-03-03"),
  issue("2026-09-05"),
];
const xmlEscape = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const feedOf = (items) => `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>橘鸦AI早报</title>
${items.map((item) => `<item><title>${item.date}</title><link>${item.link}</link><guid>${item.guid}</guid><pubDate>${item.pubDate}</pubDate><description>期号 ${item.date}</description><content:encoded>${xmlEscape(issueBody(item.date))}</content:encoded></item>`).join("\n")}
</channel></rss>`;
const image = await readFile("public/avatar.webp");

const hexToRgb = (hex) => {
  const value = hex.replace("#", "");
  return `rgb(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)})`;
};
const tokensOf = (page) => page.evaluate(() => {
  const style = getComputedStyle(document.documentElement);
  const read = (name) => style.getPropertyValue(name).trim();
  return {
    accent: read("--t-accent"),
    calendarToday: read("--t-calendar-today"),
    calendarTodayUnavailable: read("--t-calendar-today-unavailable"),
    textSecondary: read("--t-text-secondary"),
    card: read("--t-card"),
    border: read("--t-border"),
    chip: read("--t-chip"),
  };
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

const shadowStyle = (control) => control.evaluate(async (node) => {
  const style = getComputedStyle(node);
  const properties = style.transitionProperty.split(", ");
  const durations = style.transitionDuration.split(", ");
  const index = properties.findLastIndex((property) => property === "box-shadow" || property === "all");
  const duration = durations[index % durations.length];
  const transition = node.getAnimations().find((animation) => animation.transitionProperty === "box-shadow");
  await transition?.finished;
  return { shadow: style.boxShadow, duration };
});

const assertHoverShadow = async (page, control, name) => {
  await page.mouse.move(0, 0);
  const resting = await shadowStyle(control);
  assert.notEqual(resting.shadow, "none", `${name} has a resting shadow`);

  await control.hover();
  const hovered = await shadowStyle(control);
  assert.equal(hovered.duration, "0.1s", `${name} transitions its shadow in 100 ms on pointer enter`);
  assert.notEqual(hovered.shadow, resting.shadow, `${name} raises its shadow on hover`);

  await page.mouse.move(0, 0);
  const restored = await shadowStyle(control);
  assert.equal(restored.duration, "0.1s", `${name} transitions its shadow in 100 ms on pointer leave`);
  assert.equal(restored.shadow, resting.shadow, `${name} restores its resting shadow on pointer leave`);
  return { resting: resting.shadow, hovered: hovered.shadow };
};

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

/** 排版对齐：年月标题居中、左右箭头与标题同轴、星期与日期列对齐，
 *  收起图标在按钮里居中，卡片与胶囊共用的右上角锚点，以及开合动效的时长与曲线。 */
const widgetLayout = (page) => page.evaluate(() => {
  const centre = (element) => { const box = element.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; };
  const edges = (element) => { const box = element.getBoundingClientRect(); return { left: box.left, right: box.right }; };
  const offset = (child, parent) => {
    if (!child || !parent) return null;
    const a = centre(child);
    const b = centre(parent);
    return { x: a.x - b.x, y: a.y - b.y };
  };
  const cardNode = document.querySelector("[data-issue-widget-frame]");
  const card = centre(cardNode);
  const titleNode = document.querySelector("[data-calendar-title]");
  const title = centre(titleNode);
  const titleEdges = edges(titleNode);
  const prevNode = document.querySelector("[data-calendar-prev]");
  const nextNode = document.querySelector("[data-calendar-next]");
  const prev = centre(prevNode);
  const next = centre(nextNode);
  const prevEdges = edges(prevNode);
  const nextEdges = edges(nextNode);
  const weekdays = [...document.querySelectorAll(".issue-calendar-weekdays span")].map((node) => centre(node).x);
  const day = (date) => document.querySelector(`[data-date="${date}"]`);
  const box = (date) => centre(day(date));
  const cardRect = cardNode.getBoundingClientRect();
  const capsule = document.querySelector("[data-issue-widget-capsule]");
  const capsuleRect = capsule?.getBoundingClientRect();
  const frameStyle = getComputedStyle(cardNode);
  return {
    titleOffset: title.x - card.x,
    arrowRows: [prev.y - title.y, next.y - title.y],
    arrowGaps: [titleEdges.left - prevEdges.right, nextEdges.left - titleEdges.right],
    columnOffsets: [box("2026-09-01").x - weekdays[1], box("2026-09-06").x - weekdays[6]],
    collapseIcon: offset(document.querySelector("[data-widget-collapse] svg"), document.querySelector("[data-widget-collapse]")),
    cardAnchor: { x: cardRect.right, y: cardRect.top },
    capsuleAnchor: capsuleRect ? { x: capsuleRect.right, y: capsuleRect.top } : null,
    motion: {
      duration: frameStyle.transitionDuration,
      easing: frameStyle.transitionTimingFunction,
      transform: frameStyle.transform,
    },
    easingToken: getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim(),
  };
});

/** 浮窗内部的排版对齐：年月标题与左右箭头同轴等距、星期与日期列对齐、收起图标居中。 */
const assertCentred = (layout, where) => {
  assert.ok(Math.abs(layout.titleOffset) <= 1, `the month title is centred ${where}: ${layout.titleOffset}`);
  assert.ok(layout.arrowRows.every((offset) => Math.abs(offset) <= 1), `the arrows share the title's row ${where}: ${layout.arrowRows}`);
  assert.ok(layout.arrowGaps.every((gap) => gap > 0) && Math.abs(layout.arrowGaps[0] - layout.arrowGaps[1]) <= 1, `the arrows keep equal space around the title ${where}: ${layout.arrowGaps}`);
  assert.ok(layout.columnOffsets.every((offset) => Math.abs(offset) <= 1), `weekday labels line up with the date columns ${where}: ${layout.columnOffsets}`);
  assert.ok(layout.collapseIcon && Math.abs(layout.collapseIcon.x) <= 1 && Math.abs(layout.collapseIcon.y) <= 1, `the collapse icon is centred in its button ${where}: ${JSON.stringify(layout.collapseIcon)}`);
};

const assertCapsuleLayout = async (page, where) => {
  const { button, clock, icon } = await page.locator("[data-issue-widget-capsule]").evaluate((node) => ({
    button: node.getBoundingClientRect().toJSON(),
    clock: node.querySelector("time").getBoundingClientRect().toJSON(),
    icon: node.querySelector("svg").getBoundingClientRect().toJSON(),
  }));
  const centreY = (box) => box.top + box.height / 2;
  assert.ok(clock.right < icon.left, `the mini clock sits before the ellipsis ${where}`);
  assert.ok(Math.abs(centreY(clock) - centreY(button)) <= 1, `the mini clock is vertically centred ${where}`);
  assert.ok(Math.abs(centreY(icon) - centreY(button)) <= 1, `the ellipsis is vertically centred ${where}`);
  assert.ok(Math.abs(clock.left - button.left - (button.right - icon.right)) <= 1, `the capsule has even padding ${where}`);
};

/** 对照隐藏文字前后的截图。文字盒无法检测期号日历的字形中心或时钟的基线偏移。 */
const assertWidgetInkAlignment = async (page) => {
  const dates = await page.locator(".issue-calendar-day").evaluateAll((nodes) => nodes.map(
    (node) => ({ name: node.dataset.date, box: node.getBoundingClientRect().toJSON() }),
  ));
  const clockBoxes = await page.evaluate(() => ["main", "period", "seconds"].map((name) => ({
    name,
    box: document.querySelector(`.issue-clock-${name}`).getBoundingClientRect().toJSON(),
  })));
  const capture = async () => (await page.screenshot({ animations: "disabled" })).toString("base64");
  const visible = await capture();
  const hiddenText = await page.addStyleTag({
    content: ".issue-calendar-day, .issue-clock-main, .issue-clock-pair { -webkit-text-fill-color: transparent !important; }",
  });
  const hidden = await capture();
  await hiddenText.evaluate((style) => style.remove());
  const offsets = await page.evaluate(async ({ visible, hidden, targets }) => {
    async function pixels(png) {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    }
    const [painted, blank] = await Promise.all([pixels(visible), pixels(hidden)]);
    const scale = devicePixelRatio;
    return targets.map(({ name, box }) => {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (let y = Math.ceil(box.top * scale); y < Math.floor(box.bottom * scale); y++) {
        for (let x = Math.ceil(box.left * scale); x < Math.floor(box.right * scale); x++) {
          const i = (y * painted.width + x) * 4;
          if ([0, 1, 2].every((c) => Math.abs(painted.data[i + c] - blank.data[i + c]) < 32)) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
      return {
        name,
        x: (left + right + 1) / (2 * scale) - (box.left + box.width / 2),
        y: (top + bottom + 1) / (2 * scale) - (box.top + box.height / 2),
        top: top / scale,
        bottom: (bottom + 1) / scale,
      };
    });
  }, { visible, hidden, targets: [...dates, ...clockBoxes] });
  for (const { name, x, y } of offsets.slice(0, dates.length)) {
    assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 0.8, `${name} glyph centre is offset by (${x}, ${y}) CSS pixels`);
  }
  const [main, period, seconds] = offsets.slice(dates.length);
  assert.ok(Math.abs(main.top - period.top) <= 0.8, `the main digits and AM/PM ink tops line up: ${main.top}, ${period.top}`);
  assert.ok(Math.abs(main.bottom - seconds.bottom) <= 0.8, `the main digits and seconds ink bottoms line up: ${main.bottom}, ${seconds.bottom}`);
};

/** 路由已经打开（或由浏览器后退/前进回到）这个 guid */
const hashOpened = (page, guid) => page.waitForFunction((target) => decodeURIComponent(location.hash).includes(target), guid);
/** 正文已经停在读到的位置 */
const scrollSettles = (page, top) => page.waitForFunction((expected) => Math.round(window.scrollY) === expected, top);

/** 从日历打开一期：同一标签、正文顶部、工具栏跟随 */
const selectDate = async (page, date, guid) => {
  await page.locator(`[data-date="${date}"]`).click();
  await hashOpened(page, guid);
  await page.waitForFunction(() => window.scrollY === 0);
  await page.waitForFunction((text) => document.querySelector(".view-nav")?.textContent?.includes(text), date);
};

/** 受控阅读页：固定时钟、设备时区、订阅数据与初始设置。
 *  hash 不为空时直接进对应的阅读路由（用于橘鸦定制风格的直达链接）。 */
const pageErrors = [];
const LIGHT_SETTINGS = {
  themeMode: "light",
  lightThemeId: "windows-light",
  juyaLightStyleId: "off",
  juyaDarkStyleId: "off",
  historyRetentionDays: 0,
};
const controlledPage = async (browserInstance, {
  now,
  tickingClock = false,
  items = issues,
  timezoneId = "Asia/Shanghai",
  viewport = { width: 1280, height: 900 },
  deviceScaleFactor,
  colorScheme,
  reducedMotion,
  settings = LIGHT_SETTINGS,
  hash = "",
}) => {
  const context = await browserInstance.newContext({ viewport, deviceScaleFactor, timezoneId, colorScheme, reducedMotion });
  const page = await context.newPage();
  const label = `${timezoneId} ${viewport.width}px`;
  page.on("pageerror", (error) => pageErrors.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") pageErrors.push(`${label} console: ${message.text()}`); });
  if (tickingClock) await page.clock.install({ time: new Date(now) });
  else await page.clock.setFixedTime(new Date(now));
  // 每个标签页只种一次受控数据：刷新时沿用页面自己写下的设置，才能验证开合偏好等持久化
  await page.addInitScript((initialSettings) => {
    if (sessionStorage.getItem("ai-news:seeded") === "1") return;
    sessionStorage.setItem("ai-news:seeded", "1");
    localStorage.setItem("ai-daily:v1", JSON.stringify({
      version: 1,
      settings: initialSettings,
      articles: [], history: {}, lastRefreshedAt: null,
    }));
  }, settings);
  await page.route("https://daily.juya.uk/rss.xml", (route) => route.fulfill({ status: 200, contentType: "application/xml", headers: { "access-control-allow-origin": "*" }, body: feedOf(items) }));
  await page.route("**/*", (route) => route.request().resourceType() === "image" && !route.request().url().startsWith(url)
    ? route.fulfill({ status: 200, contentType: "image/webp", body: image }) : route.fallback());
  await page.goto(`${url}${hash}`);
  return { context, page };
};

const channel = process.env.AI_NEWS_CALENDAR_CHROME === "1" ? "chrome" : undefined;
let browser;
try {
  browser = await chromium.launch({ channel });
  console.log(`Calendar widget browser: ${channel ?? "chromium"} ${browser.version()}`);
  assert.equal((await fetch(new URL("missing-test-asset.png", url))).status, 404);
  // ---- 桌面：Windows Light，今天 2026-09-02（Asia/Shanghai）----
  const desktop = await controlledPage(browser, { now: "2026-09-02T04:00:00Z" });
  const page = desktop.page;

  // 订阅页：期号列表入口不变，阅读页浮窗不出现
  const items = page.locator("article[role=\"button\"]");
  await items.first().waitFor();
  assert.equal(await items.count(), 5, "subscription page keeps its issue list");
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

  const clock = card.getByRole("region", { name: "时间" });
  assert.equal(await clock.count(), 1, "the reading widget has one clock");
  assert.equal(await card.getByText("SHANGHAI", { exact: true }).count(), 1);
  assert.equal(await card.getByText("UTC+8", { exact: true }).count(), 1);
  assert.match(await clock.getByRole("time").textContent(), /12:00:00 PM/);

  await card.evaluate(async (frame) => {
    await Promise.all(frame.getAnimations().map((animation) => animation.finished));
  });
  const clockLayout = await card.evaluate((frame) => {
    const box = (selector) => frame.querySelector(selector).getBoundingClientRect();
    const style = (selector) => getComputedStyle(frame.querySelector(selector));
    const columns = (selector) => Array.from(frame.querySelectorAll(selector), (node) => {
      const { x, width } = node.getBoundingClientRect();
      return x + width / 2;
    });
    return {
      main: box(".issue-clock-main").toJSON(),
      header: box(".issue-clock-header").toJSON(),
      face: box(".issue-clock-face").toJSON(),
      right: box(".issue-clock-right").toJSON(),
      divider: box(".issue-widget-divider").toJSON(),
      clock: box(".issue-clock").toJSON(),
      calendar: box(".issue-calendar-head").toJSON(),
      calendarSection: box(".issue-calendar").toJSON(),
      body: box(".issue-widget-body").toJSON(),
      previous: box("[data-calendar-prev]").toJSON(),
      next: box("[data-calendar-next]").toJSON(),
      collapse: box("[data-widget-collapse]").toJSON(),
      collapseIcon: box("[data-widget-collapse] svg").toJSON(),
      offset: box(".issue-clock-offset").toJSON(),
      periodColumns: columns(".issue-clock-period > span"),
      secondColumns: columns(".issue-clock-seconds > span"),
      periodBorder: style(".issue-clock-period").borderTopWidth,
      periodBackground: style(".issue-clock-period").backgroundColor,
      breathing: style(".issue-clock-dot").animationDuration,
    };
  });
  const near = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 0.1, `${message}: expected ${expected}, got ${actual}`);
  near(clockLayout.divider.height, 2, "the widgets use a 2px divider");
  assert.equal(clockLayout.divider.width, clockLayout.body.width, "the divider spans the card interior");
  near(clockLayout.divider.top - clockLayout.clock.bottom, 10, "the divider leaves 10px above");
  near(clockLayout.calendarSection.top - clockLayout.divider.bottom, 10, "the divider leaves 10px below");
  near(clockLayout.body.bottom - clockLayout.calendarSection.bottom, 14, "the card leaves room below its final widget");
  assert.ok(clockLayout.header.bottom < clockLayout.main.top && clockLayout.main.bottom < clockLayout.divider.top);
  assert.ok(clockLayout.calendar.top > clockLayout.divider.bottom, "the calendar follows the clock");
  const centreX = ({ left, width }) => left + width / 2;
  const centreY = ({ top, height }) => top + height / 2;
  for (const row of [clockLayout.header, clockLayout.face]) {
    near(row.left, centreX(clockLayout.previous), "both clock rows follow the left calendar edge");
  }
  near(clockLayout.face.right, centreX(clockLayout.next), "the clock face follows the right calendar edge");
  near(clockLayout.collapseIcon.right - clockLayout.face.right, 5, "the collapse icon sits closer to the corner");
  near(centreY(clockLayout.collapseIcon), centreY(clockLayout.offset), "collapse and UTC share the header row");
  assert.ok(clockLayout.offset.right < clockLayout.collapse.left, "the offset clears the collapse target");
  assert.ok(clockLayout.collapse.width >= 32 && clockLayout.collapse.height >= 32);
  assert.equal(clockLayout.right.top, clockLayout.main.top);
  assert.equal(clockLayout.right.bottom, clockLayout.main.bottom);
  assert.deepEqual(clockLayout.periodColumns, clockLayout.secondColumns, "AM/PM and seconds share character centres");
  assert.equal(clockLayout.periodBorder, "0px");
  assert.equal(clockLayout.periodBackground, "rgba(0, 0, 0, 0)");
  assert.equal(clockLayout.breathing, "2.4s");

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
  const breathingLight = await card.locator(".issue-clock-dot").evaluate((dot) => {
    const animation = dot.getAnimations()[0];
    animation.pause();
    animation.currentTime = 0;
    const lowGlow = getComputedStyle(dot).boxShadow;
    animation.currentTime = 1200;
    const { backgroundColor, boxShadow: peakGlow } = getComputedStyle(dot);
    animation.play();
    return { backgroundColor, lowGlow, peakGlow };
  });
  assert.equal(breathingLight.backgroundColor, hexToRgb(tokens.accent), "the clock dot uses the active theme accent");
  assert.ok(breathingLight.peakGlow.includes(breathingLight.backgroundColor), "the glow uses the same theme accent");
  assert.notEqual(breathingLight.lowGlow, breathingLight.peakGlow, "the glow grows and fades as the dot breathes");
  const periodColor = await clock.locator(".issue-clock-period").evaluate((node) => getComputedStyle(node).color);
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "the card initially shows the device month");
  assert.deepEqual(await page.locator(".issue-calendar-weekdays span").allInnerTexts(), ["一", "二", "三", "四", "五", "六", "日"]);
  const grid = page.locator("[data-issue-calendar] .issue-calendar-grid > *");
  assert.equal(await grid.count(), 35, "September 2026 spans five Monday-first weeks");
  // 排版对齐：年月标题居中，左右箭头与标题同轴，星期与日期列对齐，数字在圆内居中
  const layout = await widgetLayout(page);
  assertCentred(layout, "in the card");
  await page.locator("[data-calendar-title]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "clicking the month title does not page");
  assert.equal(page.url().includes("#/issue/"), true, "clicking the month title does not navigate");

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

  // 翻月：浮窗锚点与正文位置稳定，中间空月和首尾月份都能正常翻
  await page.evaluate(() => window.scrollTo(0, 300));
  const scrolledArticle = await page.evaluate(() => window.scrollY);
  assert.ok(scrolledArticle > 0, "the article is scrolled before paging months");
  const articleBefore = await page.locator("[data-reader-column]").boundingBox();
  const cardBefore = await widgetBox(page, "[data-issue-widget-frame]");
  await page.locator("[data-calendar-prev]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年7月");
  const cardAfterPage = await widgetBox(page, "[data-issue-widget-frame]");
  const articleAfter = await page.locator("[data-reader-column]").boundingBox();
  assert.equal(await page.evaluate(() => window.scrollY), scrolledArticle, "paging months does not scroll the article");
  assert.equal(cardAfterPage.top, cardBefore.top, "the card keeps its top anchor while paging");
  assert.equal(cardAfterPage.right, cardBefore.right, "the card keeps its right anchor while paging");
  assert.equal(Math.round(articleAfter.y), Math.round(articleBefore.y), "the article column stays put while paging");
  assert.equal(Math.round(articleAfter.x), Math.round(articleBefore.x), "the article column keeps its horizontal position while paging");
  const julyHeight = (await page.locator("[data-issue-widget-frame]").boundingBox()).height;

  // 七月没有任何期号：日历照常排出整月，左右箭头都还能翻
  assert.equal(await grid.count(), 35, "July 2026 spans five Monday-first weeks");
  assert.equal(await page.locator("[data-issue-calendar] .issue-calendar-grid [data-state]").count(), 31, "an empty month still shows every date");
  assert.equal(await page.locator("[data-issue-calendar] .issue-calendar-grid [data-state=\"unavailable\"]").count(), 31, "every date in an empty month is unavailable");
  assert.equal(await page.locator("[data-issue-calendar] .issue-calendar-grid button").count(), 0, "an empty month has no openable date");
  assert.deepEqual(await page.locator("[data-calendar-prev], [data-calendar-next]").evaluateAll((nodes) => nodes.map((node) => node.disabled)), [false, false], "an empty middle month keeps both arrows");

  for (const label of ["2026年6月", "2026年5月", "2026年4月", "2026年3月"]) {
    await page.locator("[data-calendar-prev]").click();
    assert.equal(await page.locator("[data-calendar-title]").innerText(), label);
  }
  assert.equal(await page.locator("[data-calendar-prev]").evaluate((node) => node.disabled), true, "the earliest month disables the previous arrow");
  assert.equal(await page.locator("[data-calendar-next]").evaluate((node) => node.disabled), false, "the earliest month keeps the next arrow");
  assert.equal((await dayStyle(page, "2026-03-03")).state, "available", "the earliest collected issue stays openable");
  assert.equal(await grid.count(), 42, "March 2026 spans six Monday-first weeks");
  const marchBox = await page.locator("[data-issue-widget-frame]").boundingBox();
  assert.ok(marchBox.height > julyHeight, "a six-week month grows the card downwards");
  assert.equal(Math.round(marchBox.y), cardBefore.top, "growing the card keeps its top anchor");
  assert.equal(Math.round(marchBox.x + marchBox.width), cardBefore.right, "growing the card keeps its right anchor");
  assert.equal(await page.evaluate(() => window.scrollY), scrolledArticle, "reaching the earliest month does not scroll the article");
  await page.screenshot({ path: resolve(output, "1280-calendar-boundary.png"), fullPage: false, animations: "disabled" });

  for (const label of ["2026年4月", "2026年5月", "2026年6月", "2026年7月", "2026年8月", "2026年9月"]) {
    await page.locator("[data-calendar-next]").click();
    assert.equal(await page.locator("[data-calendar-title]").innerText(), label);
  }
  assert.equal(await page.locator("[data-calendar-next]").evaluate((node) => node.disabled), true, "the latest month disables the next arrow");
  assert.equal(await page.locator("[data-calendar-prev]").evaluate((node) => node.disabled), false, "the latest month keeps the previous arrow");

  const septemberCells = await grid.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-date")));
  assert.equal(septemberCells[0], null, "September 1st is a Tuesday, Monday stays blank");
  assert.deepEqual(septemberCells.slice(1, 3), ["2026-09-01", "2026-09-02"]);
  assert.deepEqual(septemberCells.slice(-4), [null, null, null, null], "September 30th is a Wednesday, the week is padded out");

  // 日期格状态与外观
  const today = await dayStyle(page, "2026-09-02");
  assert.equal(today.state, "today-open", "today has an openable issue");
  assert.equal(today.tag, "button");
  assert.equal(today.current, "date");
  assert.equal(today.background, hexToRgb(tokens.calendarToday), "today uses the theme's calendar accent");
  assert.equal(today.color, "rgb(255, 255, 255)", "today uses white digits");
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
  await page.locator("[data-issue-widget-frame]").waitFor({ state: "hidden" });
  assert.equal(await page.locator("[data-issue-widget-frame]").isVisible(), false, "collapsing hides the card");
  const capsule = await widgetBox(page, "[data-issue-widget-capsule]");
  assert.equal(capsule.right, scrolled.right, "the capsule keeps the same right anchor");
  assert.equal(capsule.top, scrolled.top, "the capsule keeps the same top anchor");
  await assertCapsuleLayout(page, "on desktop");
  await page.locator("[data-issue-widget-capsule]").click();
  await card.waitFor();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "re-opening keeps the browsed month");

  // 换到另一期：同一标签从顶部打开
  await selectDate(page, "2026-09-01", guidOf("2026-09-01"));
  assert.equal(openedIssue(page), guidOf("2026-09-01"), "selecting another date opens that issue in the same tab");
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
  await selectDate(page, "2026-09-02", guidOf("2026-09-02"));
  assert.equal(openedIssue(page), guidOf("2026-09-02"), "a today cell with an issue opens that issue");
  assert.equal(page.url().includes("#/issue/"), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the fixed widget adds no horizontal overflow");

  // Windows Light 外框平时复用缩放控件的轻阴影，悬停时单独加深。
  await page.mouse.move(0, 0);
  await settle(page);
  const frameStyle = await page.locator("[data-issue-widget-frame]").evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, border: style.borderTopColor, width: style.borderTopWidth };
  });
  const zoomWidget = page.getByRole("group", { name: "内容缩放" });
  const zoomStyle = await zoomWidget.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, border: style.borderTopColor, width: style.borderTopWidth };
  });
  assert.equal(frameStyle.background, hexToRgb(tokens.card));
  assert.equal(frameStyle.border, hexToRgb(tokens.border));
  assert.equal(frameStyle.width, "1px");
  assert.deepEqual(zoomStyle, frameStyle, "the frame reuses the zoom control's surface and border");
  const frameShadows = await assertHoverShadow(page, card, "the expanded reading widget");
  assert.deepEqual(await assertHoverShadow(page, zoomWidget, "the zoom control"), frameShadows, "the zoom control shares the frame's shadows");
  await page.locator("[data-widget-collapse]").click();
  const capsuleButton = page.locator("[data-issue-widget-capsule]");
  assert.deepEqual(await assertHoverShadow(page, capsuleButton, "the mini reading widget"), frameShadows, "the mini widget shares the frame's shadows");
  await capsuleButton.click();
  await page.screenshot({ path: resolve(output, "1280-light-reader.png"), fullPage: false, animations: "disabled" });

  // 悬停缩放组件时，滚轮按一档改变正文倍率。正文缩放不影响浮窗自身尺寸。
  // 开合过渡会缩放外框，量到的是动画中间的尺寸：
  // 先等卡片完全展开，放大后再等它按留白收起，然后从三点胶囊展开并量一次
  const expandedFrame = () => page.waitForFunction(() => {
    const widget = document.querySelector("[data-issue-widget]");
    const frame = document.querySelector("[data-issue-widget-frame]");
    if (widget.dataset.expanded !== "true" || !frame) return false;
    return getComputedStyle(frame).transform === "none";
  });
  await settle(page);
  await expandedFrame();
  const beforeZoom = await widgetBox(page, "[data-issue-widget-frame]");
  await zoomWidget.hover();
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-zoom-content]")).zoom === "1.05");
  assert.equal(await zoomWidget.innerText(), "105%");
  await page.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.expanded === "false");
  await page.locator("[data-issue-widget-capsule]").click();
  await expandedFrame();
  const zoomed = await widgetBox(page, "[data-issue-widget-frame]");
  assert.equal(zoomed.width, beforeZoom.width, "the widget keeps its own size when the body is zoomed");
  assert.equal(zoomed.right, beforeZoom.right, "zooming the body keeps the widget on its corner");
  await zoomWidget.hover();
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-zoom-content]")).zoom === "1");
  await settle(page);
  assert.equal(await zoomWidget.innerText(), "100%");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "wheeling over the zoom control does not scroll the article");
  await page.mouse.move(400, 450);
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => window.scrollY > 0);
  assert.equal(await zoomWidget.innerText(), "100%", "wheeling over the article only scrolls it");
  await page.evaluate(() => window.scrollTo(0, 0));

  // 查看往月后，用日历换期仍停在正在浏览的月份
  await page.locator("[data-calendar-prev]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年8月");
  await selectDate(page, "2026-08-24", guidOf("2026-08-24"));
  assert.equal(openedIssue(page), guidOf("2026-08-24"));
  assert.equal(await page.evaluate(() => window.scrollY), 0, "switching from the calendar starts at the article top");
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年8月", "switching issues from the calendar keeps the browsed month");
  assert.equal((await dayStyle(page, "2026-08-24")).state, "current", "the newly opened August issue is outlined");

  // 从订阅页开始一次新的阅读：重新显示设备当月
  await page.evaluate(() => { window.location.hash = "#/"; });
  await page.locator('article[role="button"]').first().waitFor();
  await openIssue(page, "2026-09-01");
  await page.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "a new reading from the subscription page starts at the device month");

  // 刷新阅读页：重新显示设备当月
  await page.locator("[data-calendar-prev]").click();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年8月");
  await page.reload();
  await page.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await page.locator("[data-calendar-title]").innerText(), "2026年9月", "refreshing the reading page starts at the device month");
  await desktop.context.close();

  // ---- 设备日期仍在上一月：可以翻到已收录下月期号所在月份并打开那一期 ----
  const previous = await controlledPage(browser, { now: "2026-08-31T04:00:00Z", timezoneId: "Asia/Shanghai" });
  const previousPage = previous.page;
  await openIssue(previousPage, "2026-08-24");
  await previousPage.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await previousPage.locator("[data-calendar-title]").innerText(), "2026年8月", "the device month stays the first view");
  assert.equal((await dayStyle(previousPage, "2026-08-31")).state, "today-closed", "today stays on the device date");
  assert.equal(await previousPage.locator("[data-calendar-next]").evaluate((node) => node.disabled), false, "the collected September issues enable the next arrow");
  await previousPage.locator("[data-calendar-next]").click();
  assert.equal(await previousPage.locator("[data-calendar-title]").innerText(), "2026年9月");
  assert.equal((await dayStyle(previousPage, "2026-09-01")).state, "available", "an issue dated tomorrow locally is already openable");
  assert.equal((await dayStyle(previousPage, "2026-09-02")).state, "available", "the next collected issue is openable too");
  assert.equal(await previousPage.locator('[data-issue-calendar] [data-state^="today-"]').count(), 0, "September has no device today");
  await previousPage.screenshot({ path: resolve(output, "1280-device-previous-month.png"), fullPage: false, animations: "disabled" });
  await selectDate(previousPage, "2026-09-02", guidOf("2026-09-02"));
  assert.equal(openedIssue(previousPage), guidOf("2026-09-02"), "the next month's issue opens from the calendar");
  assert.equal(await previousPage.evaluate(() => window.scrollY), 0, "the newly opened issue starts at the article top");
  assert.equal(await previousPage.locator("[data-calendar-title]").innerText(), "2026年9月", "opening the issue keeps the browsed month");
  await previous.context.close();

  // ---- 西半球设备日期仍是上一月：今天跟随设备日期，而不是 UTC 日期 ----
  const west = await controlledPage(browser, { now: "2026-09-01T06:00:00Z", timezoneId: "America/Los_Angeles" });
  const westPage = west.page;
  await openIssue(westPage, "2026-08-24");
  await westPage.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await westPage.locator("[data-calendar-title]").innerText(), "2026年8月", "the UTC September date does not move the device month");
  assert.equal((await dayStyle(westPage, "2026-08-31")).state, "today-closed", "today is the device date, not the UTC date");
  await westPage.locator("[data-calendar-next]").click();
  assert.equal((await dayStyle(westPage, "2026-09-01")).state, "available", "the issue keeps its Juya date across the timezone");
  await selectDate(westPage, "2026-09-01", guidOf("2026-09-01"));
  assert.equal(openedIssue(westPage), guidOf("2026-09-01"), "a date that is still tomorrow locally opens from the calendar");
  assert.equal(await westPage.evaluate(() => window.scrollY), 0, "the tomorrow-locally issue starts at the article top");
  assert.equal(await westPage.locator("[data-calendar-title]").innerText(), "2026年9月", "the calendar keeps the month after opening the issue");
  await west.context.close();

  // ---- 设备当月晚于所有期号：月份范围仍包含设备当月 ----
  const future = await controlledPage(browser, { now: "2026-10-03T04:00:00Z" });
  const futurePage = future.page;
  await openIssue(futurePage, "2026-09-02");
  await futurePage.locator("[data-issue-widget-frame]").waitFor();
  assert.equal(await futurePage.locator("[data-calendar-title]").innerText(), "2026年10月", "the device month is the first view even without an issue");
  assert.equal((await dayStyle(futurePage, "2026-10-03")).state, "today-closed", "today is marked in an empty device month");
  assert.equal(await futurePage.locator("[data-calendar-next]").evaluate((node) => node.disabled), true, "no collected issue extends past the device month");
  assert.equal(await futurePage.locator("[data-calendar-prev]").evaluate((node) => node.disabled), false, "earlier collected months stay reachable");
  await futurePage.locator("[data-calendar-prev]").click();
  assert.equal(await futurePage.locator("[data-calendar-title]").innerText(), "2026年9月");
  assert.equal((await dayStyle(futurePage, "2026-09-01")).state, "available", "the last collected month is openable");
  assert.equal((await dayStyle(futurePage, "2026-09-02")).state, "current", "the issue being read is outlined in the last collected month");
  await future.context.close();

  // ---- 暗色：同一套通用外观 ----
  const dark = await controlledPage(browser, {
    now: "2026-09-30T15:58:00Z",
    tickingClock: true,
    items: [...issues, issue("2026-09-30")],
    colorScheme: "dark",
    settings: { ...LIGHT_SETTINGS, themeMode: "dark", darkThemeId: "windows-dark", refreshIntervalMin: 0 },
  });
  const darkPage = dark.page;
  await openIssue(darkPage, "2026-09-30");
  await darkPage.locator("[data-issue-widget-frame]").waitFor();
  const darkTokens = await tokensOf(darkPage);
  assert.notEqual(await darkPage.locator(".issue-clock-period").evaluate((node) => getComputedStyle(node).color), periodColor, "the clock accent follows the generic dark theme");
  assert.equal(hexToRgb(darkTokens.card), "rgb(45, 45, 45)", "the dark reading page uses Windows Dark");
  assert.equal(await darkPage.locator("[data-issue-widget-frame]").evaluate((node) => getComputedStyle(node).backgroundColor), hexToRgb(darkTokens.card), "the frame follows the current generic theme in dark mode");
  const darkToday = await dayStyle(darkPage, "2026-09-30");
  assert.equal(darkToday.background, hexToRgb(darkTokens.calendarToday));
  assert.equal(darkToday.color, "rgb(255, 255, 255)");
  await darkPage.screenshot({ path: resolve(output, "1280-dark-reader.png"), fullPage: false, animations: "disabled" });
  // 关闭订阅自动刷新后，设备跨月仍会更新日期和默认显示月份。
  await darkPage.clock.fastForward(3 * 60 * 1000);
  await darkPage.locator('[data-date="2026-10-01"][data-state="today-closed"]').waitFor();
  assert.equal(await darkPage.locator("[data-calendar-title]").innerText(), "2026年10月");
  assert.equal(await darkPage.locator("[data-calendar-prev]").isEnabled(), true);
  await settle(darkPage);
  const darkClosed = await dayStyle(darkPage, "2026-10-01");
  assert.equal(darkClosed.background, hexToRgb(darkTokens.calendarTodayUnavailable));
  assert.equal(darkClosed.color, "rgb(255, 255, 255)");
  await darkPage.screenshot({ path: resolve(output, "1280-dark-today-unavailable.png"), animations: "disabled" });
  await dark.context.close();

  // ---- 今天没有期号：灰色实心圆，不可点击 ----
  const quiet = await controlledPage(browser, { now: "2026-09-03T04:00:00Z" });
  const quietPage = quiet.page;
  await openIssue(quietPage, "2026-09-01");
  await quietPage.locator("[data-issue-widget-frame]").waitFor();
  const quietTokens = await tokensOf(quietPage);
  const quietToday = await dayStyle(quietPage, "2026-09-03");
  assert.equal(quietToday.state, "today-closed", "today is marked even when it has no issue");
  assert.equal(quietToday.tag, "span");
  assert.equal(quietToday.background, hexToRgb(quietTokens.calendarTodayUnavailable), "today without an issue uses the theme's grey fill");
  assert.equal(quietToday.color, "rgb(255, 255, 255)", "today without an issue uses white digits");
  const quietUrl = quietPage.url();
  await quietPage.locator('[data-date="2026-09-03"]').click();
  assert.equal(quietPage.url(), quietUrl, "a date without an issue does not navigate");
  await quietPage.locator('[data-date="2026-09-04"]').click();
  assert.equal(quietPage.url(), quietUrl, "a grey date does not navigate");
  assert.equal((await dayStyle(quietPage, "2026-09-01")).state, "current", "the issue being read is outlined");
  await quiet.context.close();

  // ---- 启用橘鸦定制风格：仍使用通用浮窗外观 ----
  // 橘鸦定制风格的订阅页由模板渲染，这里直接进阅读路由，同时验证直达链接下的浮窗
  const juya = await controlledPage(browser, {
    now: "2026-09-02T04:00:00Z",
    settings: { ...LIGHT_SETTINGS, juyaLightStyleId: "folio", juyaDarkStyleId: "nocturne" },
    hash: `#/issue/${encodeURIComponent(guidOf("2026-09-02"))}`,
  });
  const juyaPage = juya.page;
  await juyaPage.locator('[data-zoom-content] [data-juya-variant="folio-light"]').waitFor();
  await juyaPage.locator("[data-issue-widget]").waitFor();
  const juyaTokens = await tokensOf(juyaPage);
  assert.equal(await juyaPage.locator(".issue-clock-period").evaluate((node) => getComputedStyle(node).color), periodColor, "a customised issue inherits the generic clock colours");
  assert.equal(await juyaPage.locator("[data-issue-widget-frame]").count(), 1, "the widget keeps working on a customised issue");
  assert.equal(await juyaPage.locator("[data-issue-widget-frame]").evaluate((node) => getComputedStyle(node).backgroundColor), hexToRgb(juyaTokens.card), "a customised issue keeps the generic frame colours");
  const juyaToday = await dayStyle(juyaPage, "2026-09-02");
  assert.equal(juyaToday.state, "today-open");
  assert.equal(juyaToday.background, hexToRgb(juyaTokens.accent), "a customised issue keeps the generic today fill");
  assert.equal((await dayStyle(juyaPage, "2026-09-03")).color, hexToRgb(juyaTokens.textSecondary), "a customised issue keeps the generic grey dates");
  assert.equal((await dayStyle(juyaPage, "2026-09-01")).color, hexToRgb(juyaTokens.accent), "a customised issue keeps the generic accent dates");
  await juyaPage.screenshot({ path: resolve(output, "1280-juya-folio-reader.png"), fullPage: false, animations: "disabled" });
  await juya.context.close();

  // ---- 窄屏与减少动态效果：右侧空间不足，只留三点入口 ----
  const narrow = await controlledPage(browser, {
    now: "2026-09-02T04:00:00Z",
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const narrowPage = narrow.page;
  const narrowWidget = narrowPage.locator("[data-issue-widget]");
  const narrowFrame = narrowPage.locator("[data-issue-widget-frame]");
  await openIssue(narrowPage, "2026-09-02");
  await narrowPage.locator("[data-issue-widget-capsule]").waitFor();
  assert.equal(await narrowWidget.getAttribute("data-expanded"), "false", "a narrow page starts from the three-dot entry");
  assert.equal(await narrowWidget.getAttribute("data-space"), "narrow", "a 390px page measures the right gutter as insufficient");
  assert.equal(await narrowFrame.isVisible(), false, "no card covers the body by default");
  assert.equal(await narrowPage.locator("[data-reader-column]").isVisible(), true, "the body stays visible");
  const narrowCapsule = await narrowPage.locator("[data-issue-widget-capsule]").boundingBox();
  assert.ok(narrowCapsule.x + narrowCapsule.width <= 390, "the capsule stays inside the viewport");
  assert.ok(await narrowPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the widget adds no horizontal overflow on narrow screens");
  await narrowPage.screenshot({ path: resolve(output, "390-collapsed-reader.png"), fullPage: false, animations: "disabled" });

  // 减少动态效果：全局规则关掉过渡，开合瞬时完成，卡片也不缩放
  const reduced = await narrowFrame.evaluate((node) => {
    const style = getComputedStyle(node);
    return { transform: style.transform, duration: style.transitionDuration, property: style.transitionProperty };
  });
  assert.equal(reduced.property, "none", "reduced motion turns off the open/close transition");
  assert.equal(reduced.duration, "0s", "reduced motion drops the open/close duration");
  assert.equal(reduced.transform, "none", "the collapsed card does not scale under reduced motion");

  // 卡片收起时工具栏照常可操作
  const favorite = narrowPage.getByRole("button", { name: "收藏" });
  await favorite.click();
  assert.equal(await favorite.getAttribute("aria-pressed"), "true", "the reading toolbar stays operable while the card is collapsed");
  await favorite.click();
  assert.equal(await favorite.getAttribute("aria-pressed"), "false", "the reading toolbar keeps its own state");

  // 点迷你时间也能从右上角临时展开，可覆盖部分正文
  await narrowPage.locator("[data-issue-widget-capsule] time").click();
  await narrowFrame.waitFor();
  assert.equal(await narrowFrame.getByRole("region", { name: "时间" }).isVisible(), true, "the clock opens with the calendar");
  const quietLight = await narrowFrame.locator(".issue-clock-dot").evaluate((node) => {
    const { animationName, boxShadow } = getComputedStyle(node);
    return { animationName, boxShadow };
  });
  assert.deepEqual(quietLight, { animationName: "none", boxShadow: "none" }, "reduced motion shows a still clock dot without the pulsing glow");
  assert.equal(await narrowWidget.getAttribute("data-expanded"), "true", "the three-dot capsule expands the card");
  assert.equal(await narrowPage.locator("[data-calendar-title]").innerText(), "2026年9月");
  const narrowColumn = await narrowPage.locator("[data-reader-column]").boundingBox();
  const narrowCard = await narrowFrame.boundingBox();
  assert.ok(narrowCard.x < narrowColumn.x + narrowColumn.width, "the temporarily expanded card may cover part of the body");
  assert.ok(await narrowPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the expanded card adds no horizontal overflow");
  await narrowPage.screenshot({ path: resolve(output, "390-expanded-reader.png"), fullPage: false, animations: "disabled" });

  // 点浮窗外收回，且不改写宽屏偏好
  const beforeDismiss = await narrowPage.evaluate(() => ({
    scroll: window.scrollY,
    column: Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x),
  }));
  await narrowPage.mouse.click(40, 500);
  await narrowFrame.waitFor({ state: "hidden" });
  assert.equal(await narrowWidget.getAttribute("data-expanded"), "false", "clicking outside the card collapses it");
  const afterDismiss = await narrowPage.evaluate(() => ({
    scroll: window.scrollY,
    column: Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x),
  }));
  assert.deepEqual(afterDismiss, beforeDismiss, "dismissing the card neither scrolls nor moves the body");
  assert.equal(await narrowPage.evaluate(() => JSON.parse(localStorage.getItem("ai-daily:v1")).settings.issueWidgetExpanded ?? null), null, "a temporary expand never writes the wide preference");

  // 收起按钮收回，焦点转到同一锚点的三点胶囊
  await narrowPage.locator("[data-issue-widget-capsule]").click();
  await narrowFrame.waitFor();
  await narrowPage.locator("[data-widget-collapse]").click();
  await narrowFrame.waitFor({ state: "hidden" });
  assert.equal(await narrowWidget.getAttribute("data-expanded"), "false", "the collapse button closes the card");
  assert.equal(await narrowPage.evaluate(() => document.activeElement?.hasAttribute("data-issue-widget-capsule") ?? false), true, "collapsing hands the keyboard focus to the three-dot capsule");

  // 成功换期收回：从日历点另一期后不再挡住新一期
  await narrowPage.locator("[data-issue-widget-capsule]").click();
  await narrowFrame.waitFor();
  await selectDate(narrowPage, "2026-09-01", guidOf("2026-09-01"));
  await narrowFrame.waitFor({ state: "hidden" });
  assert.equal(await narrowWidget.getAttribute("data-expanded"), "false", "a successful issue switch collapses the temporary card");
  assert.equal(await narrowPage.locator("[data-issue-widget-capsule]").isVisible(), true, "the three-dot entry takes over after the switch");

  // 窄屏排版：图标、标题、箭头、星期与数字都对得上
  await narrowPage.locator("[data-issue-widget-capsule]").click();
  await narrowFrame.waitFor();
  assert.equal(await narrowPage.locator("[data-calendar-title]").innerText(), "2026年9月", "the browsed month survives the switch");
  await settle(narrowPage);
  const narrowLayout = await widgetLayout(narrowPage);
  assertCentred(narrowLayout, "at 390px");
  assert.equal(narrowLayout.motion.transform, "none", "the open card carries no scale under reduced motion");

  // 收起与展开共用右上角锚点
  await narrowPage.locator("[data-widget-collapse]").click();
  await narrowFrame.waitFor({ state: "hidden" });
  const narrowCapsuleLayout = await widgetLayout(narrowPage);
  assert.ok(narrowCapsuleLayout.capsuleAnchor, "the three-dot capsule is present after collapsing");
  assert.equal(Math.round(narrowCapsuleLayout.capsuleAnchor.x), Math.round(narrowLayout.cardAnchor.x), "the capsule keeps the card's right anchor at 390px");
  assert.equal(Math.round(narrowCapsuleLayout.capsuleAnchor.y), Math.round(narrowLayout.cardAnchor.y), "the capsule keeps the card's top anchor at 390px");
  await assertCapsuleLayout(narrowPage, "at 390px");
  await narrow.context.close();

  // ---- 宽屏减少动态效果：开合瞬时完成，正文与浮窗都不跳动 ----
  const calm = await controlledPage(browser, {
    now: "2026-09-02T04:00:00Z",
    reducedMotion: "reduce",
  });
  const calmPage = calm.page;
  const calmWidget = calmPage.locator("[data-issue-widget]");
  const calmFrame = calmPage.locator("[data-issue-widget-frame]");
  await openIssue(calmPage, "2026-09-02");
  await calmFrame.waitFor();
  assert.equal(await calmWidget.getAttribute("data-space"), "wide", "a 1280px page still leaves enough gutter under reduced motion");
  assert.equal(await calmWidget.getAttribute("data-expanded"), "true", "reduced motion keeps the default open state");
  const calmMotion = await calmFrame.evaluate((node) => {
    const style = getComputedStyle(node);
    return { property: style.transitionProperty, duration: style.transitionDuration, transform: style.transform };
  });
  assert.equal(calmMotion.property, "none", "reduced motion turns off the wide open/close transition");
  assert.equal(calmMotion.duration, "0s", "reduced motion drops the wide open/close duration");
  assert.equal(calmMotion.transform, "none", "the open card carries no scale under reduced motion");
  const calmColumn = await calmPage.evaluate(() => Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x));
  await calmPage.evaluate(() => window.scrollTo(0, 240));
  const calmScroll = await calmPage.evaluate(() => window.scrollY);

  await calmPage.locator("[data-widget-collapse]").click();
  await calmFrame.waitFor({ state: "hidden" });
  assert.equal(await calmFrame.evaluate((node) => getComputedStyle(node).transform), "none", "the hidden card keeps no scale under reduced motion");
  await calmPage.locator("[data-issue-widget-capsule]").click();
  await calmFrame.waitFor();
  const calmAfter = await calmPage.evaluate(() => ({
    scroll: window.scrollY,
    column: Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x),
  }));
  assert.deepEqual(calmAfter, { scroll: calmScroll, column: calmColumn }, "opening and closing neither scrolls nor moves the body");
  const calmLayout = await widgetLayout(calmPage);
  assertCentred(calmLayout, "under reduced motion");
  assert.equal(Math.round(calmLayout.cardAnchor.x), 1280 - 12, "the card keeps the right inset after a reduced-motion open/close");
  await calmPage.screenshot({ path: resolve(output, "1280-reduced-motion.png"), fullPage: false, animations: "disabled" });
  await calm.context.close();

  // ---- 宽屏开合偏好：换期与刷新都记得，缩放与缩窄窗口不改写 ----
  const preference = await controlledPage(browser, { now: "2026-09-02T04:00:00Z" });
  const prefPage = preference.page;
  const prefWidget = prefPage.locator("[data-issue-widget]");
  const prefFrame = prefPage.locator("[data-issue-widget-frame]");
  const savedPreference = () => prefPage.evaluate(() => JSON.parse(localStorage.getItem("ai-daily:v1")).settings.issueWidgetExpanded ?? null);

  await openIssue(prefPage, "2026-09-02");
  await prefFrame.waitFor();
  await settle(prefPage);
  assert.equal(await prefWidget.getAttribute("data-space"), "wide", "a 1280px reading page leaves enough right gutter");
  assert.equal(await prefWidget.getAttribute("data-expanded"), "true", "a first read opens the card without a saved preference");
  assert.equal(Math.round((await widgetLayout(prefPage)).cardAnchor.x), 1280 - 12, "the open card keeps the right inset");

  // 收起写入偏好，换期后仍收起
  await prefPage.locator("[data-widget-collapse]").click();
  await prefFrame.waitFor({ state: "hidden" });
  await prefPage.waitForFunction(() => JSON.parse(localStorage.getItem("ai-daily:v1")).settings.issueWidgetExpanded === false);
  assert.equal(await savedPreference(), false, "collapsing the card saves the wide preference");
  await prefPage.evaluate(() => { window.location.hash = "#/"; });
  await prefPage.locator('article[role="button"]').first().waitFor();
  await openIssue(prefPage, "2026-09-01");
  await prefFrame.waitFor({ state: "hidden" });
  assert.equal(await prefWidget.getAttribute("data-expanded"), "false", "the collapsed preference survives switching issues");

  // 手动展开，刷新后仍展开，并使用阅读页统一的动效
  await prefPage.locator("[data-issue-widget-capsule]").click();
  await prefFrame.waitFor();
  await prefPage.waitForFunction(() => JSON.parse(localStorage.getItem("ai-daily:v1")).settings.issueWidgetExpanded === true);
  const motion = await widgetLayout(prefPage);
  // 计算样式会把 --ease-out 的 .23 补成 0.23，比较前先把两边写成同一种小数格式
  const eased = (value) => value.replace(/0\.(\d)/g, ".$1");
  assert.match(motion.motion.duration, /0\.16s/, "open and close keep the reading page's 160ms rhythm");
  assert.ok(eased(motion.motion.easing).startsWith(eased(motion.easingToken)), `open and close use the reading page's shared easing: ${motion.motion.easing} vs ${motion.easingToken}`);
  await prefPage.reload();
  await prefFrame.waitFor();
  assert.equal(await prefWidget.getAttribute("data-expanded"), "true", "the open preference survives a refresh");

  // 正文放大到右侧放不下：改为三点入口，浮窗尺寸与排版不受缩放影响
  await prefPage.getByRole("button", { name: "放大", exact: true }).click();
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "narrow");
  await prefFrame.waitFor({ state: "hidden" });
  assert.equal(await prefWidget.getAttribute("data-expanded"), "false", "a zoomed body collapses the card when the gutter no longer fits");
  await prefPage.locator("[data-issue-widget-capsule]").click();
  await prefFrame.waitFor();
  await settle(prefPage);
  assert.equal(Math.round((await prefFrame.boundingBox()).width), 224, "the widget keeps its own size when the body is zoomed");
  const zoomedLayout = await widgetLayout(prefPage);
  assertCentred(zoomedLayout, "after zooming the body");
  await prefPage.locator("[data-widget-collapse]").click();
  await prefFrame.waitFor({ state: "hidden" });
  const zoomedCapsule = await widgetLayout(prefPage);
  await assertCapsuleLayout(prefPage, "after zooming the body");
  assert.ok(zoomedCapsule.capsuleAnchor, "the three-dot capsule is present after zooming the body");
  assert.equal(Math.round(zoomedCapsule.capsuleAnchor.x), Math.round(zoomedLayout.cardAnchor.x), "the capsule keeps the card's right anchor after zooming the body");
  assert.equal(Math.round(zoomedCapsule.capsuleAnchor.y), Math.round(zoomedLayout.cardAnchor.y), "the capsule keeps the card's top anchor after zooming the body");
  await prefPage.getByRole("button", { name: "重置为 100%" }).click();
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "wide");
  assert.equal(await prefWidget.getAttribute("data-expanded"), "true", "back at 100% the saved open preference returns");
  assert.equal(await savedPreference(), true, "zooming and zooming back never rewrite the wide preference");
  await prefPage.screenshot({ path: resolve(output, "1280-zoomed-body.png"), fullPage: false, animations: "disabled" });

  // 缩窄窗口：仍然优先保留正文；临时展开后回到宽屏，恢复原本的收起偏好
  await prefPage.locator("[data-widget-collapse]").click();
  await prefFrame.waitFor({ state: "hidden" });
  await prefPage.setViewportSize({ width: 900, height: 900 });
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "narrow");
  assert.equal(await prefWidget.getAttribute("data-expanded"), "false", "narrowing the window keeps the body free");
  assert.ok(await prefPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the narrowed page has no horizontal overflow");
  await prefPage.locator("[data-issue-widget-capsule]").click();
  await prefFrame.waitFor();
  assert.equal(await prefWidget.getAttribute("data-expanded"), "true", "the three-dot capsule still opens the card on a narrowed window");
  await prefPage.setViewportSize({ width: 1280, height: 900 });
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "wide");
  await prefFrame.waitFor({ state: "hidden" });
  assert.equal(await prefWidget.getAttribute("data-expanded"), "false", "returning to the wide window restores the collapsed preference");
  assert.equal(await savedPreference(), false, "a temporary expand never rewrites the wide preference");
  await prefPage.screenshot({ path: resolve(output, "1280-preference-collapsed.png"), fullPage: false, animations: "disabled" });

  // 同一浏览器里的宽屏偏好也允许是展开
  await prefPage.locator("[data-issue-widget-capsule]").click();
  await prefFrame.waitFor();
  await prefPage.setViewportSize({ width: 900, height: 900 });
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "narrow");
  await prefPage.setViewportSize({ width: 1280, height: 900 });
  await prefPage.waitForFunction(() => document.querySelector("[data-issue-widget]").dataset.space === "wide");
  assert.equal(await prefWidget.getAttribute("data-expanded"), "true", "returning to the wide window restores the open preference");
  await preference.context.close();

  // ---- 跨期阅读与浏览器后退：新一期从顶部开始，后退回到上一期离开时的位置（issue #20，T4）----
  const trip = await controlledPage(browser, { now: "2026-09-02T04:00:00Z" });
  const tripPage = trip.page;
  const tripFrame = tripPage.locator("[data-issue-widget-frame]");
  const tripMonth = tripPage.locator("[data-calendar-title]");
  const tripOpened = (date) => hashOpened(tripPage, guidOf(date));
  const tripScrolledTo = (top) => scrollSettles(tripPage, top);
  const backTo = async (date) => {
    await tripPage.goBack();
    await tripOpened(date);
  };
  const readingBack = tripPage.getByRole("button", { name: "返回", exact: true });
  const listCard = tripPage.locator('article[role="button"]').first();

  // 读到正文中部，从日历换到另一月的一期：新一期从顶部开始
  await openIssue(tripPage, "2026-09-02");
  await tripFrame.waitFor();
  await tripPage.evaluate(() => window.scrollTo(0, 360));
  await tripScrolledTo(360);
  await tripPage.locator("[data-calendar-prev]").click();
  assert.equal(await tripMonth.innerText(), "2026年8月");
  await selectDate(tripPage, "2026-08-24", guidOf("2026-08-24"));
  assert.equal(await tripPage.evaluate(() => Math.round(window.scrollY)), 0, "switching from the calendar starts the new issue at the article top");
  await tripPage.evaluate(() => window.scrollTo(0, 240));
  await tripScrolledTo(240);

  // 后退回到上一期及离开时的位置，日历保留最近浏览的月份。
  // 逐帧盯住后退过程：正文只应停在离开时和恢复后的位置，浮窗不应中途收起
  await tripPage.evaluate(() => {
    window.__tripFrames = [];
    const tick = () => {
      window.__tripFrames.push({
        top: Math.round(window.scrollY),
        expanded: document.querySelector("[data-issue-widget]")?.dataset.expanded ?? "missing",
      });
      window.__tripSampler = requestAnimationFrame(tick);
    };
    window.__tripSampler = requestAnimationFrame(tick);
  });
  await tripPage.waitForFunction(() => window.__tripFrames.length > 0);
  await backTo("2026-09-02");
  await tripScrolledTo(360);
  await tripPage.waitForFunction(() => window.__tripFrames.at(-1)?.top === 360);
  const tripFrames = await tripPage.evaluate(() => {
    cancelAnimationFrame(window.__tripSampler);
    return window.__tripFrames;
  });
  const tripPositions = [...new Set(tripFrames.map((frame) => frame.top))];
  assert.deepEqual(tripPositions, [240, 360], "sampled frames show only the leaving and restored body positions");
  assert.deepEqual([...new Set(tripFrames.map((frame) => frame.expanded))], ["true"], "the card stays open while the previous issue comes back");
  await tripFrame.waitFor();
  assert.equal(await tripMonth.innerText(), "2026年8月", "browser Back keeps the browsed month");
  assert.equal(await tripPage.locator('[data-issue-calendar] [data-state="current"]').count(), 0, "the August grid follows the restored issue");

  // 前进同样恢复：回到换过去的那一期及它的位置
  await tripPage.goForward();
  await tripOpened("2026-08-24");
  await tripScrolledTo(240);
  assert.equal(await tripMonth.innerText(), "2026年8月", "browser Forward keeps the browsed month");

  // 返回回到订阅页，再从订阅页开始一次新的阅读
  await readingBack.click();
  await tripPage.waitForURL(/#\/$/);
  await listCard.waitFor();
  assert.equal(await tripPage.locator("[data-issue-widget]").count(), 0, "the reading widget leaves with the reading page");

  // 连续换期超过两次：后退按阅读记录逐次回到上一次打开的期号
  await openIssue(tripPage, "2026-09-02");
  await tripFrame.waitFor();
  await tripPage.evaluate(() => window.scrollTo(0, 360));
  await tripScrolledTo(360);
  await selectDate(tripPage, "2026-09-01", guidOf("2026-09-01"));
  await tripPage.evaluate(() => window.scrollTo(0, 300));
  await tripScrolledTo(300);
  await tripPage.locator("[data-calendar-prev]").click();
  assert.equal(await tripMonth.innerText(), "2026年8月");
  await selectDate(tripPage, "2026-08-24", guidOf("2026-08-24"));
  await tripPage.evaluate(() => window.scrollTo(0, 120));
  await tripScrolledTo(120);
  await backTo("2026-09-01");
  await tripScrolledTo(300);
  await backTo("2026-09-02");
  await tripScrolledTo(360);

  // 同一期在历史里再打开一次：两条记录各记各的位置，后退不会混成一条
  await selectDate(tripPage, "2026-08-24", guidOf("2026-08-24"));
  await tripPage.evaluate(() => window.scrollTo(0, 240));
  await tripScrolledTo(240);
  await tripPage.locator("[data-calendar-next]").click();
  assert.equal(await tripMonth.innerText(), "2026年9月");
  await selectDate(tripPage, "2026-09-02", guidOf("2026-09-02"));
  assert.equal(await tripPage.evaluate(() => Math.round(window.scrollY)), 0, "re-opening an issue from the calendar starts at the article top");
  await backTo("2026-08-24");
  await tripScrolledTo(240);
  await backTo("2026-09-02");
  await tripScrolledTo(360);

  // 点当前期号日期保持正文与位置；随后的浏览器后退仍回到真实的上一条阅读记录
  const beforeCurrentDate = { url: tripPage.url(), scroll: await tripPage.evaluate(() => Math.round(window.scrollY)) };
  await tripPage.locator('[data-date="2026-09-02"]').click();
  await settle(tripPage);
  assert.deepEqual({ url: tripPage.url(), scroll: await tripPage.evaluate(() => Math.round(window.scrollY)) }, beforeCurrentDate, "selecting the issue being read keeps the body and its position");
  await selectDate(tripPage, "2026-09-01", guidOf("2026-09-01"));
  await backTo("2026-09-02");
  await tripScrolledTo(360);
  assert.equal(openedIssue(tripPage), guidOf("2026-09-02"), "browser Back still follows the real reading records");

  // 阅读工具栏的「返回」直接回到订阅页，不在途中换过的期号上逐个停下
  await readingBack.click();
  await tripPage.waitForURL(/#\/$/);
  await listCard.waitFor();
  assert.equal(openedIssue(tripPage), "", "the reading toolbar's Back leaves the reading route");

  // 从订阅页再进入一次阅读：月历按设备当月初始化
  await openIssue(tripPage, "2026-09-02");
  await tripFrame.waitFor();
  assert.equal(await tripMonth.innerText(), "2026年9月", "a new reading from the subscription page starts at the device month");
  await tripScrolledTo(0);
  await trip.context.close();

  // ---- 减少动态效果下跨期与后退：正文位置与浮窗状态在同一帧里到位 ----
  const calmTrip = await controlledPage(browser, { now: "2026-09-02T04:00:00Z", reducedMotion: "reduce" });
  const calmTripPage = calmTrip.page;
  const calmTripFrame = calmTripPage.locator("[data-issue-widget-frame]");
  await openIssue(calmTripPage, "2026-09-02");
  await calmTripFrame.waitFor();
  const calmColumnX = await calmTripPage.evaluate(() => Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x));
  await calmTripPage.evaluate(() => window.scrollTo(0, 340));
  await scrollSettles(calmTripPage, 340);
  await calmTripPage.locator("[data-calendar-prev]").click();
  await selectDate(calmTripPage, "2026-08-24", guidOf("2026-08-24"));
  await calmTripPage.goBack();
  await hashOpened(calmTripPage, guidOf("2026-09-02"));
  await scrollSettles(calmTripPage, 340);
  assert.equal(await calmTripPage.locator("[data-issue-widget]").getAttribute("data-expanded"), "true", "reduced motion keeps the card open across a cross-issue Back");
  assert.equal(await calmTripPage.evaluate(() => Math.round(document.querySelector("[data-reader-column]").getBoundingClientRect().x)), calmColumnX, "the restored issue keeps the reader column in place");
  await calmTripPage.screenshot({ path: resolve(output, "1280-restored-issue.png"), fullPage: false, animations: "disabled" });
  await calmTrip.context.close();

  // 直达 A 后通过日历换到 B 再读 A，两次 A 的阅读位置独立。
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const first = "2026-09-02";
    const second = "2026-09-01";
    const direct = await controlledPage(browser, {
      now: "2026-09-02T04:00:00Z",
      hash: `#/issue/${encodeURIComponent(guidOf(first))}`,
      reducedMotion,
    });
    const directPage = direct.page;
    const markPosition = async (top) => {
      await directPage.evaluate((position) => window.scrollTo(0, position), top);
      await scrollSettles(directPage, top);
      await directPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    await directPage.locator("[data-issue-widget-frame]").waitFor();
    await markPosition(250);
    await selectDate(directPage, second, guidOf(second));
    await markPosition(120);
    await selectDate(directPage, first, guidOf(first));
    await markPosition(340);
    await directPage.goBack();
    await hashOpened(directPage, guidOf(second));
    await scrollSettles(directPage, 120);
    await directPage.goBack();
    await hashOpened(directPage, guidOf(first));
    await scrollSettles(directPage, 250);
    // 跨过中间一期时 hash 相同，仍要恢复另一条浏览器历史记录。
    await directPage.evaluate(() => window.history.go(2));
    await scrollSettles(directPage, 340);
    assert.equal(openedIssue(directPage), guidOf(first));
    await direct.context.close();
  }

  // 横屏六周月历可以滚动到底部，键盘展开/收起时焦点在浮窗控件之间切换。
  const landscape = await controlledPage(browser, {
    now: "2026-03-03T04:00:00Z",
    items: [...issues, issue("2026-03-31")],
    viewport: { width: 844, height: 300 },
    hash: `#/issue/${encodeURIComponent(guidOf("2026-03-03"))}`,
    reducedMotion: "no-preference",
  });
  const landscapePage = landscape.page;
  const landscapeCapsule = landscapePage.locator("[data-issue-widget-capsule]");
  const landscapeCollapse = landscapePage.locator("[data-widget-collapse]");
  await landscapeCapsule.focus();
  await landscapePage.keyboard.press("Enter");
  assert.equal(await landscapeCollapse.evaluate((button) => button === document.activeElement), true);
  await landscapePage.keyboard.press("Tab");
  assert.equal(await landscapePage.evaluate(() => Boolean(document.activeElement.closest("[data-issue-calendar]"))), true);
  await landscapeCollapse.focus();
  await landscapePage.keyboard.press("Enter");
  assert.equal(await landscapeCapsule.evaluate((button) => button === document.activeElement), true);
  await landscapeCapsule.click();
  const landscapeBody = landscapePage.locator(".issue-widget-body");
  await landscapeBody.hover();
  await landscapePage.mouse.wheel(0, 220);
  await landscapePage.waitForFunction(() => document.querySelector(".issue-widget-body").scrollTop > 0);
  assert.equal(await landscapePage.evaluate(() => scrollY), 0, "scrolling the calendar keeps the article in place");
  const landscapeFrame = await landscapePage.locator("[data-issue-widget-frame]").boundingBox();
  assert.ok(landscapeFrame.y + landscapeFrame.height <= 300);
  const landscapeButton = await landscapeCollapse.boundingBox();
  assert.ok(landscapeButton.y >= landscapeFrame.y && landscapeButton.y + landscapeButton.height <= 300, "the collapse control remains on screen after scrolling");
  await landscapePage.screenshot({ path: resolve(output, "844x300-last-calendar-row.png"), animations: "disabled" });
  await selectDate(landscapePage, "2026-03-31", guidOf("2026-03-31"));
  await landscapeCapsule.waitFor();

  // 短视口中阅读超过一屏后，返回顶部按钮与其他浮动控件共用悬停阴影。
  await landscapePage.evaluate(() => window.scrollTo(0, window.innerHeight + 100));
  const backToTop = landscapePage.getByRole("button", { name: "返回顶部" });
  await backToTop.waitFor();
  assert.deepEqual(await assertHoverShadow(landscapePage, backToTop, "the back-to-top button"), frameShadows, "the back-to-top button shares the frame's shadows");
  const backToTopNode = landscapePage.locator(".backtop");
  await backToTop.evaluate((button) => {
    window.backToTopTransitions = {};
    button.addEventListener("transitionend", ({ propertyName }) => {
      // An entry transition can finish on the same frame that the button becomes inert.
      const targetOpacity = button.inert ? "0" : "1";
      if ((propertyName === "opacity" || propertyName === "transform") &&
          getComputedStyle(button).opacity === targetOpacity) {
        window.backToTopTransitions[propertyName] = button.inert;
      }
    });
  });
  const waitForBackToTopTransition = async (inert) => {
    await landscapePage.waitForFunction((expected) => {
      const { opacity, transform } = window.backToTopTransitions;
      return opacity === expected && transform === expected;
    }, inert, { timeout: 2500 });
    await landscapePage.evaluate(() => { window.backToTopTransitions = {}; });
  };
  for (const returnToTop of [() => landscapePage.mouse.wheel(0, -800), () => backToTop.click()]) {
    await returnToTop();
    await scrollSettles(landscapePage, 0);
    await waitForBackToTopTransition(true);
    assert.equal(await backToTop.count(), 0, "the hidden button is absent from the accessibility tree");
    assert.deepEqual(await backToTopNode.evaluate((button) => {
      button.focus();
      return { opacity: getComputedStyle(button).opacity, focused: button === document.activeElement };
    }), { opacity: "0", focused: false }, "the hidden button is transparent and cannot receive focus");

    await landscapePage.evaluate(() => window.scrollTo(0, window.innerHeight + 100));
    await backToTop.waitFor();
    await waitForBackToTopTransition(false);
  }

  await landscapePage.emulateMedia({ reducedMotion: "reduce" });
  await backToTop.click();
  await scrollSettles(landscapePage, 0);
  await backToTop.waitFor({ state: "hidden" });
  assert.deepEqual(await backToTopNode.evaluate((button) => {
    const { opacity, transform, transitionProperty } = getComputedStyle(button);
    return { opacity, transform, transitionProperty };
  }), { opacity: "0", transform: "none", transitionProperty: "none" });
  await landscape.context.close();

  // 尚未提交的跨期被后退取消时，临时浮窗仍展开。
  const interrupted = await controlledPage(browser, {
    now: "2026-09-02T04:00:00Z",
    viewport: { width: 390, height: 844 },
    hash: `#/issue/${encodeURIComponent(guidOf("2026-09-02"))}`,
    reducedMotion: "no-preference",
  });
  const interruptedPage = interrupted.page;
  await interruptedPage.locator("[data-issue-widget-capsule]").click();
  await interruptedPage.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    const gate = new Promise((resolve) => { window.releaseCalendarTransition = resolve; });
    document.startViewTransition = (callback) => start(async () => {
      window.calendarTransitionHeld = true;
      await gate;
      callback();
      window.calendarTransitionReleased = true;
    });
  });
  await interruptedPage.locator('[data-date="2026-09-01"]').click();
  await interruptedPage.waitForFunction(() => window.calendarTransitionHeld);
  assert.equal(await interruptedPage.locator("[data-issue-widget]").getAttribute("data-expanded"), "true");
  await interruptedPage.goBack();
  await interruptedPage.evaluate(() => window.releaseCalendarTransition());
  await interruptedPage.waitForFunction(() => window.calendarTransitionReleased);
  assert.equal(openedIssue(interruptedPage), guidOf("2026-09-02"));
  assert.equal(await interruptedPage.locator("[data-issue-widget]").getAttribute("data-expanded"), "true");
  await interrupted.context.close();

  // 同日期的历史版本保持正文、URL 和滚动位置。
  const olderGuid = `${guidOf("2026-09-01")}archive`;
  const duplicate = await controlledPage(browser, {
    now: "2026-09-02T04:00:00Z",
    items: [...issues, { ...issue("2026-09-01", "Mon, 31 Aug 2026 14:00:00 GMT"), guid: olderGuid }],
    hash: `#/issue/${encodeURIComponent(olderGuid)}`,
  });
  const duplicatePage = duplicate.page;
  await duplicatePage.locator('[data-date="2026-09-01"][data-state="current"]').waitFor();
  await duplicatePage.evaluate(() => window.scrollTo(0, 220));
  await scrollSettles(duplicatePage, 220);
  await duplicatePage.locator('[data-date="2026-09-01"]').click();
  await settle(duplicatePage);
  assert.equal(openedIssue(duplicatePage), olderGuid);
  assert.equal(await duplicatePage.evaluate(() => window.scrollY), 220);
  await duplicate.context.close();

  // Claude Design 在 175% 像素比例下检查时钟字高与日期数字的可见对齐。
  const optical = await controlledPage(browser, {
    now: "2026-12-02T07:08:49Z",
    settings: { ...LIGHT_SETTINGS, lightThemeId: "claude-design" },
    items: ["2026-12-01", "2026-12-02", "2026-12-10", "2026-12-21"].map((date) => issue(date)),
    hash: `#/issue/${encodeURIComponent(guidOf("2026-12-01"))}`,
    reducedMotion: "reduce",
    deviceScaleFactor: 1.75,
  });
  await optical.page.locator("[data-issue-widget-frame]").waitFor();
  await optical.page.evaluate(() => document.fonts.ready);
  await optical.page.locator("[data-issue-widget-frame]").screenshot({
    path: resolve(output, "1280-claude-design-dpr-1.75.png"),
    animations: "disabled",
    scale: "device",
  });
  await assertWidgetInkAlignment(optical.page);
  const collapseHover = optical.page.locator("[data-widget-collapse]");
  await collapseHover.hover({ position: { x: 3, y: 16 } });
  const hoverPaint = await collapseHover.evaluate((button) => {
    const target = getComputedStyle(button);
    const highlight = getComputedStyle(button, "::before");
    return {
      targetFill: target.backgroundColor,
      highlightFill: highlight.backgroundColor,
      highlightDiameter: [highlight.width, highlight.height],
    };
  });
  assert.deepEqual(hoverPaint, {
    targetFill: "rgba(0, 0, 0, 0)",
    highlightFill: hexToRgb((await tokensOf(optical.page)).chip),
    highlightDiameter: ["22px", "22px"],
  }, "hovering at the edge of the hit target only highlights the circle around the icon");
  const hoverGaps = await collapseHover.evaluate((button) => {
    const card = button.closest("[data-issue-widget-frame]").getBoundingClientRect();
    const target = button.getBoundingClientRect();
    const circle = getComputedStyle(button, "::before");
    return {
      top: target.top - card.top + (target.height - parseFloat(circle.height)) / 2,
      right: card.right - target.right + (target.width - parseFloat(circle.width)) / 2,
    };
  });
  assert.ok(Math.abs(hoverGaps.top - hoverGaps.right) <= 0.1, `the hover circle has equal corner insets: ${JSON.stringify(hoverGaps)}`);
  await optical.context.close();

  const directHash = `#/issue/${encodeURIComponent(guidOf("2026-09-02"))}`;
  for (const [timezoneId, now, expected] of [
    ["UTC", "2026-09-02T00:07:09Z", /UTC UTC\+0 12:07:09 AM/],
    ["GMT", "2026-09-02T00:07:09Z", /UTC UTC\+0 12:07:09 AM/],
    ["Etc/GMT+5", "2026-09-02T06:07:09Z", /LOCAL UTC-5 01:07:09 AM/],
    ["Europe/London", "2026-01-14T08:07:09Z", /LONDON UTC\+0 08:07:09 AM/],
    ["Asia/Kolkata", "2026-09-02T06:27:08Z", /UTC\+5:30 11:57:08 AM/],
    ["Asia/Kathmandu", "2026-09-02T06:27:08Z", /UTC\+5:45 12:12:08 PM/],
    ["America/St_Johns", "2026-01-14T08:07:09Z", /UTC-3:30 04:37:09 AM/],
  ]) {
    const zone = await controlledPage(browser, { now, timezoneId, hash: directHash });
    const time = zone.page.getByRole("region", { name: "时间" }).getByRole("time");
    await time.waitFor();
    assert.match(await time.textContent(), expected, `the clock formats local time in ${timezoneId}`);
    await zone.context.close();
  }

  const daylight = await controlledPage(browser, {
    now: "2026-03-08T06:59:00Z",
    timezoneId: "America/New_York",
    reducedMotion: "reduce",
    tickingClock: true,
    hash: directHash,
  });
  const daylightPage = daylight.page;
  const daylightTime = daylightPage.locator(".issue-clock time");
  await daylightTime.waitFor();
  await daylightPage.clock.pauseAt("2026-03-08T06:59:58Z");
  assert.match(await daylightTime.textContent(), /NEW YORK UTC-5 01:59:58 AM/);
  await daylightPage.clock.runFor(2000);
  assert.match(await daylightTime.textContent(), /NEW YORK UTC-4 03:00:00 AM/, "the local clock follows the daylight-saving boundary");

  await daylightPage.getByRole("button", { name: "收起阅读小组件" }).press("Enter");
  await daylightPage.clock.runFor(3000);
  assert.match(await daylightTime.textContent(), /03:00:00 AM/, "the hidden full clock pauses");
  assert.equal(await daylightPage.locator("[data-issue-widget-capsule] time").textContent(), "03:00 AM", "the mini clock uses the local hours and minutes");
  await daylightPage.getByRole("button", { name: "展开阅读小组件" }).press("Enter");
  assert.match(await daylightTime.textContent(), /03:00:03 AM/, "the reopened clock immediately shows current time");

  // Headless tabs may stay visible. Set the browser visibility boundary deterministically.
  await daylightPage.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await daylightPage.clock.runFor(4000);
  assert.match(await daylightTime.textContent(), /03:00:03 AM/, "a background tab stops refreshing");
  await daylightPage.evaluate(() => {
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.match(await daylightTime.textContent(), /03:00:07 AM/, "the foreground clock resumes at current time");

  await daylightPage.getByRole("button", { name: "收起阅读小组件" }).press("Enter");
  const mini = daylightPage.locator("[data-issue-widget-capsule] time");
  const miniWidth = (await mini.boundingBox()).width;
  await daylightPage.clock.runFor(52_000);
  assert.equal(await mini.textContent(), "03:00 AM", "the mini clock stays on the current minute");
  await daylightPage.clock.runFor(1_000);
  assert.equal(await mini.textContent(), "03:01 AM", "the mini clock updates on the minute boundary");
  assert.equal((await mini.boundingBox()).width, miniWidth, "the mini clock width stays stable as digits change");
  await daylight.context.close();

  const preferences = await controlledPage(browser, {
    now: "2026-09-02T07:08:49Z",
    hash: `#/issue/${encodeURIComponent(guidOf("2026-08-24"))}`,
  });
  const settingsPage = preferences.page;
  const settingsButton = settingsPage.getByRole("button", { name: "设置" });
  const drawer = settingsPage.getByRole("dialog", { name: "设置" });
  const widgetSettings = drawer.getByRole("region", { name: "小组件" });
  const master = widgetSettings.getByRole("switch", { name: "启用小组件浮窗" });
  const widgetGroups = widgetSettings.locator(".widget-settings-collapse").first();
  const clockToggle = widgetSettings.getByRole("switch", { name: "本地时钟" });
  const calendarToggle = widgetSettings.getByRole("switch", { name: "期号日历" });
  const clockDetails = widgetSettings.getByRole("group", { name: "本地时钟设置" }).locator(".widget-settings-collapse");
  const calendarDetails = widgetSettings.getByRole("group", { name: "期号日历设置" }).locator(".widget-settings-collapse");
  const secondsToggle = widgetSettings.getByRole("switch", { name: "显示秒数" });
  const zoneToggle = widgetSettings.getByRole("switch", { name: "显示地区与 UTC 偏移" });
  const hour12 = widgetSettings.getByRole("radio", { name: "12 小时制" });
  const hour24 = widgetSettings.getByRole("radio", { name: "24 小时制" });
  const sunday = widgetSettings.getByRole("radio", { name: "周日" });
  const issueMonth = widgetSettings.getByRole("radio", { name: "当前期号所在月" });
  const configuredWidget = settingsPage.locator("[data-issue-widget]");
  const configuredFrame = configuredWidget.locator("[data-issue-widget-frame]");
  const calendar = configuredWidget.locator("[data-issue-calendar]");
  const calendarTitle = calendar.locator("[data-calendar-title]");
  const fullTime = configuredWidget.locator(".issue-clock time");
  const miniTime = configuredWidget.locator(".issue-clock-mini");
  const openWidget = settingsPage.getByRole("button", { name: "展开阅读小组件" });
  const closeWidget = settingsPage.getByRole("button", { name: "收起阅读小组件" });
  const closeDrawer = async () => {
    await settingsPage.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
  };
  const trackTransition = (target, property) => target.evaluate((node, property) => {
    delete node.dataset.testTransitionDuration;
    const onEnd = (event) => {
      if (event.target === node && event.propertyName === property) {
        node.dataset.testTransitionDuration = String(event.elapsedTime);
        node.removeEventListener("transitionend", onEnd);
      }
    };
    node.addEventListener("transitionend", onEnd);
  }, property);
  const transitionFinished = (target, duration = 0.16) => target.and(settingsPage.locator(`[data-test-transition-duration="${duration}"]`)).waitFor({ state: "attached" });
  const bottomSpace = (selector) => configuredFrame.evaluate(async (node, selector) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished.catch(() => {})));
    const border = parseFloat(getComputedStyle(node).borderBottomWidth);
    const content = node.querySelector(selector).getBoundingClientRect();
    return node.getBoundingClientRect().bottom - border - content.bottom;
  }, selector);
  const readConfiguredClockLayout = (widget) => widget.evaluate((node) => {
    const box = (selector) => node.querySelector(selector)?.getBoundingClientRect();
    const clock = box(".issue-clock-main");
    const collapse = box("[data-widget-collapse]");
    const divider = box(".issue-widget-divider");
    const calendarTop = box("[data-issue-calendar]")?.top;
    return {
      clock: { top: clock.top, right: clock.right, bottom: clock.bottom },
      collapse: collapse.toJSON(),
      periodGap: box(".issue-clock-period")?.left - clock.right,
      calendarTop,
      gapBeforeDivider: divider && divider.top - box(".issue-widget-chrome").bottom,
      gapAfterDivider: divider && calendarTop - divider.bottom,
    };
  });

  await calendarTitle.waitFor();
  assert.equal(await calendarTitle.textContent(), "2026年9月", "existing settings use the device month by default");
  await settingsButton.click();
  const sections = await drawer.getByRole("heading", { level: 3 }).allTextContents();
  assert.deepEqual(sections.slice(sections.indexOf("布局"), sections.indexOf("布局") + 3), ["布局", "小组件", "数据"]);
  for (const control of [master, clockToggle, calendarToggle, secondsToggle, zoneToggle, hour12]) {
    assert.equal(await control.isChecked(), true, "existing users inherit the current widget defaults");
  }
  const appearanceOf = (button) => button.evaluate((node) => {
    const style = getComputedStyle(node);
    return [style.backgroundColor, style.borderColor, style.color, style.transitionProperty, style.transitionDuration, style.transitionTimingFunction];
  });
  assert.deepEqual(await appearanceOf(hour12), await appearanceOf(drawer.getByRole("button", { name: "封面", exact: true })), "widget choices inherit the selected settings button appearance and motion");
  await trackTransition(hour24, "background-color");
  await hour12.press("ArrowRight");
  assert.equal(await hour24.isChecked(), true, "the clock format can be changed with the keyboard");
  assert.equal(await hour24.evaluate((button) => button === document.activeElement), true, "the arrow key focuses the selected option");
  await transitionFinished(hour24);
  await zoneToggle.press("Space");
  const compactWithSeconds = await readConfiguredClockLayout(configuredWidget);
  assert.ok(compactWithSeconds.clock.top < compactWithSeconds.collapse.bottom, "the clock shares the collapse row even with seconds visible");
  assert.match((await fullTime.textContent()).trim(), /^15:08:\d{2}$/);
  await zoneToggle.press("Space");
  const secondsThumb = secondsToggle.locator("..").locator('span[aria-hidden="true"] > span');
  await trackTransition(secondsThumb, "transform");
  await secondsToggle.press("Space");
  await transitionFinished(secondsThumb);
  await hour24.press("ArrowLeft");
  const separateClock = await readConfiguredClockLayout(configuredWidget);
  assert.equal(separateClock.periodGap, 8, "hiding seconds moves AM/PM next to the digits even with the zone row visible");
  await zoneToggle.press("Space");
  const compactClock = await readConfiguredClockLayout(configuredWidget);
  assert.equal(compactClock.periodGap, 8, "AM/PM stays adjacent to the time in the compact row");
  assert.ok(compactClock.clock.top < compactClock.collapse.bottom && compactClock.clock.bottom > compactClock.collapse.top);
  assert.ok(compactClock.calendarTop < separateClock.calendarTop, "hiding the zone row removes the extra vertical space");
  assert.deepEqual(compactClock.collapse, separateClock.collapse, "the collapse target stays anchored at the same size and position");
  near(compactClock.gapBeforeDivider, 10, "the compact clock row shares the divider spacing");
  near(compactClock.gapAfterDivider, 10, "the gap below the divider is unchanged in compact mode");
  await hour12.press("ArrowRight");
  await sunday.press("Space");
  await issueMonth.press("Space");
  assert.equal((await fullTime.textContent()).trim(), "15:08", "expanded clock applies all three options immediately");
  assert.equal(await configuredWidget.locator(".issue-clock-period, .issue-clock-seconds, .issue-clock-header").count(), 0);
  assert.equal(await calendarTitle.textContent(), "2026年8月", "the first read can start on the issue month");
  assert.deepEqual(await calendar.locator(".issue-calendar-weekdays span").allTextContents(), ["日", "一", "二", "三", "四", "五", "六"]);
  assert.equal(await calendar.locator('.issue-calendar-grid > :nth-child(7)').getAttribute("data-date"), "2026-08-01", "Saturday lines up with the last column in Sunday-first mode");
  await widgetSettings.evaluate((section) => Promise.all(section.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {}))));
  const switchAlignment = await widgetSettings.getByRole("switch").evaluateAll((inputs) => inputs.map((input) => {
    const track = input.nextElementSibling.getBoundingClientRect();
    const thumb = input.nextElementSibling.firstElementChild.getBoundingClientRect();
    return {
      right: track.right,
      top: thumb.top - track.top,
      bottom: track.bottom - thumb.bottom,
      end: input.checked ? track.right - thumb.right : thumb.left - track.left,
    };
  }));
  for (const { right, top, bottom, end } of switchAlignment) {
    assert.equal(right, switchAlignment[0].right, "the master and group switches share a right edge");
    assert.equal(top, bottom, "the thumbs are vertically centered");
    assert.equal(top, end, "both positions use the same inset as the vertical edges");
  }
  await widgetSettings.screenshot({ path: resolve(output, "1280-widget-settings.png"), animations: "disabled" });
  await closeDrawer();

  await calendar.locator("[data-calendar-next]").click();
  await selectDate(settingsPage, "2026-09-01", guidOf("2026-09-01"));
  await settingsPage.goBack();
  await hashOpened(settingsPage, guidOf("2026-08-24"));
  assert.equal(await calendarTitle.textContent(), "2026年9月", "manual browsing survives changing issues and browser Back");
  await closeWidget.click();
  assert.equal(await miniTime.textContent(), "15:08", "the mini clock follows the chosen hour cycle");

  await settingsButton.click();
  await zoneToggle.press("Space");
  assert.equal(await master.getAttribute("aria-controls"), await widgetGroups.getAttribute("id"));
  await trackTransition(widgetGroups, "grid-template-rows");
  await master.press("Space");
  assert.equal(await configuredWidget.count(), 0, "the master switch hides the entire widget and its entry");
  assert.equal(await widgetSettings.getByRole("switch").count(), 1, "the master is the only switch exposed when disabled");
  await settingsPage.keyboard.press("Tab");
  assert.ok(await drawer.getByRole("heading", { name: "数据" }).locator("..").evaluate((section) => section.contains(document.activeElement)), "Tab moves straight to the data settings");
  await transitionFinished(widgetGroups, 0.2);
  assert.equal((await widgetGroups.boundingBox()).height, 0, "the entire group takes up no space when disabled");
  await widgetSettings.screenshot({ path: resolve(output, "1280-widget-settings-master-off.png"), animations: "disabled" });
  await trackTransition(widgetGroups, "grid-template-rows");
  await master.press("Space");
  await transitionFinished(widgetGroups, 0.2);
  assert.equal(await hour24.isChecked(), true, "the saved clock options return when enabling the group");
  assert.equal(await sunday.isChecked(), true, "the saved calendar options return when enabling the group");
  assert.equal(await clockToggle.getAttribute("aria-controls"), await clockDetails.getAttribute("id"));
  await trackTransition(clockDetails, "grid-template-rows");
  await clockToggle.press("Space");
  assert.equal(await hour24.count(), 0, "disabled clock settings are removed from the accessibility tree");
  await settingsPage.keyboard.press("Tab");
  assert.equal(await calendarToggle.evaluate((control) => control === document.activeElement), true, "Tab skips the collapsed clock details");
  await transitionFinished(clockDetails, 0.2);
  assert.equal((await clockDetails.boundingBox()).height, 0, "collapsed clock details take up no space");
  await closeDrawer();
  await openWidget.waitFor();
  assert.equal(await miniTime.count(), 0, "with the clock disabled, only the expand button remains in the collapsed state");
  assert.equal(await fullTime.count(), 0);
  await settingsPage.reload();
  await openWidget.waitFor();
  assert.equal(await miniTime.count(), 0, "reload preserves the per-widget switch and the wide collapse preference");
  await openWidget.click();
  await closeWidget.waitFor();
  assert.equal(await calendarTitle.textContent(), "2026年8月", "reload starts again from the issue month");
  assert.equal(await configuredWidget.locator(".issue-widget-divider").count(), 0, "a single widget has no separator");
  near(await bottomSpace(".issue-calendar-grid"), 14, "the calendar on its own keeps the card bottom inset");

  await settingsButton.click();
  assert.equal(await hour24.count(), 0, "the clock details stay collapsed after reload");
  assert.equal((await clockDetails.boundingBox()).height, 0);
  assert.equal(await sunday.isChecked(), true);
  assert.equal(await issueMonth.isChecked(), true);
  await trackTransition(calendarDetails, "grid-template-rows");
  await calendarToggle.press("Space");
  assert.equal(await configuredWidget.count(), 0, "turning off both components leaves no empty widget");
  assert.equal(await sunday.count(), 0, "the calendar options collapse with its own switch");
  await transitionFinished(calendarDetails, 0.2);
  assert.equal((await calendarDetails.boundingBox()).height, 0, "collapsed calendar details take up no space");
  await widgetSettings.screenshot({ path: resolve(output, "1280-widget-settings-collapsed.png"), animations: "disabled" });
  await trackTransition(clockDetails, "grid-template-rows");
  await clockToggle.press("Space");
  await transitionFinished(clockDetails, 0.2);
  assert.ok((await clockDetails.boundingBox()).height > 0, "turning the clock back on restores its details");
  assert.equal(await hour24.isChecked(), true, "reopening restores the saved hour cycle");
  assert.equal(await secondsToggle.isChecked(), false, "reopening retains the saved seconds setting");
  assert.equal(await sunday.count(), 0, "reopening the clock leaves the calendar details collapsed");
  await closeWidget.waitFor();
  assert.equal(await calendar.count(), 0);
  assert.match((await fullTime.textContent()).trim(), /^SHANGHAI UTC\+8 15:08$/, "clock-only mode keeps its saved options across the master switch and reload");
  assert.equal(await configuredWidget.locator(".issue-widget-divider").count(), 0);
  near(await bottomSpace(".issue-clock-face"), 14, "the clock on its own keeps the card bottom inset");
  await zoneToggle.press("Space");
  assert.equal(await configuredWidget.locator(".issue-widget-body").count(), 0, "a compact clock needs no empty scroll region");
  near(await bottomSpace("[data-widget-collapse]"), 14, "the compact clock row keeps the card bottom inset");
  await master.press("Space");
  await settingsPage.reload();
  await settingsButton.click();
  assert.equal(await configuredWidget.count(), 0, "the master switch also survives reload");
  assert.equal(await widgetSettings.getByRole("switch").count(), 1);
  assert.equal((await widgetGroups.boundingBox()).height, 0);
  await master.press("Space");
  assert.equal(await clockToggle.isChecked(), true);
  assert.equal(await calendarToggle.isChecked(), false);
  assert.equal(await sunday.count(), 0, "a disabled widget still has its details collapsed after restoring the group");
  await calendarToggle.press("Space");
  assert.equal(await sunday.isChecked(), true, "reopening restores the saved first day of the week");
  assert.equal(await issueMonth.isChecked(), true, "reopening restores the saved initial month");
  await preferences.context.close();

  const narrowSettings = await controlledPage(browser, {
    now: "2026-09-02T07:08:49Z",
    hash: `#/issue/${encodeURIComponent(guidOf("undated"))}`,
    items: [...issues, issue("undated", "Wed, 02 Sep 2026 01:36:00 GMT")],
    settings: { ...LIGHT_SETTINGS, readingWidgets: { clock: { showSeconds: false, showZone: false }, calendar: { initialMonth: "issue", weekStartsOn: "invalid" } } },
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await narrowSettings.page.getByRole("button", { name: "展开阅读小组件" }).click();
  const narrowClockLayout = await readConfiguredClockLayout(narrowSettings.page.locator("[data-issue-widget-frame]"));
  assert.equal(narrowClockLayout.periodGap, 8);
  assert.ok(narrowClockLayout.clock.right < narrowClockLayout.collapse.left && narrowClockLayout.collapse.right <= 390, "the compact time clears the collapse button on a narrow viewport");
  assert.equal(await narrowSettings.page.locator("[data-calendar-title]").textContent(), "2026年9月", "an undated issue falls back to the device month");
  await narrowSettings.page.getByRole("button", { name: "设置" }).click();
  const narrowWidgetSettings = narrowSettings.page.getByRole("region", { name: "小组件" });
  assert.equal(await narrowWidgetSettings.getByRole("radio", { name: "周一" }).isChecked(), true, "invalid settings fall back to their defaults");
  const narrowSeconds = narrowWidgetSettings.getByRole("switch", { name: "显示秒数" });
  assert.equal(await narrowSeconds.isChecked(), false, "a stored false is preserved when other fields are absent");
  const narrowThumb = narrowSeconds.locator("..").locator('span[aria-hidden="true"] > span');
  assert.equal(await narrowThumb.evaluate((node) => getComputedStyle(node).transitionDuration), "0s", "reduced motion skips the thumb slide");
  await narrowSeconds.press("Space");
  assert.equal(await narrowSeconds.isChecked(), true, "the switch still responds with reduced motion");
  await narrowWidgetSettings.screenshot({ path: resolve(output, "390-widget-settings.png"), animations: "disabled" });
  const narrowCalendar = narrowWidgetSettings.getByRole("switch", { name: "期号日历" });
  const narrowCalendarDetails = narrowWidgetSettings.locator(".widget-settings-collapse").last();
  assert.equal(await narrowCalendarDetails.evaluate((node) => getComputedStyle(node).transitionDuration), "0s", "reduced motion skips the collapse animation");
  await narrowCalendar.press("Space");
  assert.equal((await narrowCalendarDetails.boundingBox()).height, 0);
  await narrowWidgetSettings.screenshot({ path: resolve(output, "390-widget-settings-calendar-collapsed.png"), animations: "disabled" });
  const narrowMaster = narrowWidgetSettings.getByRole("switch", { name: "启用小组件浮窗" });
  const narrowGroups = narrowWidgetSettings.locator(".widget-settings-collapse").first();
  assert.equal(await narrowGroups.evaluate((node) => getComputedStyle(node).transitionDuration), "0s", "reduced motion also skips the master collapse animation");
  await narrowMaster.press("Space");
  assert.equal((await narrowGroups.boundingBox()).height, 0);
  await narrowWidgetSettings.screenshot({ path: resolve(output, "390-widget-settings-master-off.png"), animations: "disabled" });
  assert.equal(await narrowSettings.page.evaluate(() => document.documentElement.scrollWidth), 390, "settings fit a narrow viewport");
  await narrowSettings.context.close();

  assert.deepEqual(pageErrors, [], "the reading pages report no errors");
  console.log(`PASS local clock, calendar, widget settings and persistence, responsive layout and keyboard focus, issue navigation and per-entry scroll restoration; evidence: ${output}`);
} finally {
  await browser?.close();
  await new Promise((next) => server.close(next));
}
