import test from "node:test";
import assert from "node:assert/strict";
import {
  WEEKDAY_LABELS,
  buildCalendarMonth,
  dateKeyOf,
  issueDateKey,
  issueDates,
  monthLabel,
  monthOfKey,
  monthRange,
  parseDateKey,
  shiftMonth,
  todayKey,
} from "../src/lib/issueCalendar.ts";

/** 受控期号：link 是橘鸦标注日期的唯一来源，pubDate 允许跨时区早一天。 */
const issue = (day, { link, title, pubDate } = {}) => ({
  guid: `guid-${day}`,
  sourceId: "juya-daily",
  title: title ?? day,
  link: link === undefined ? `https://daily.juya.uk/issues/${day}/` : link,
  pubDate: pubDate ?? new Date(2026, 8, 1, 9, 0).toISOString(),
  summary: "",
  contentHtml: "",
  coverUrl: null,
});

const localDate = (year, month, day, hour = 12) => new Date(year, month, day, hour, 0, 0);

test("dateKeyOf 以本地日历字段拼出补零日期键", () => {
  assert.equal(dateKeyOf(2026, 8, 1), "2026-09-01");
  assert.equal(dateKeyOf(2026, 11, 31), "2026-12-31");
});

test("parseDateKey 只接受真实存在的补零日期", () => {
  assert.deepEqual(parseDateKey("2026-09-02"), { year: 2026, month: 8, day: 2 });
  assert.deepEqual(parseDateKey("2024-02-29"), { year: 2024, month: 1, day: 29 });
  assert.equal(parseDateKey("2026-02-29"), null);
  assert.equal(parseDateKey("2026-9-2"), null);
  assert.equal(parseDateKey("2026-13-01"), null);
  assert.equal(parseDateKey("2026-09-02T00:00:00Z"), null);
  assert.equal(parseDateKey(""), null);
});

test("todayKey 使用设备本地日期而不是 UTC 日期", () => {
  assert.equal(todayKey(localDate(2026, 8, 2, 0)), "2026-09-02");
  assert.equal(todayKey(localDate(2026, 8, 2, 23)), "2026-09-02");
  assert.equal(todayKey(localDate(2026, 8, 1, 23, 59)), "2026-09-01");
});

test("issueDateKey 以橘鸦标注日期归期，忽略提前一天的 pubDate", () => {
  const crossZone = issue("2026-09-01", { pubDate: localDate(2026, 7, 31, 23, 30).toISOString() });
  assert.equal(issueDateKey(crossZone), "2026-09-01");
});

test("issueDateKey 在 link 缺失时读标题，没有标注日期则不猜日期", () => {
  assert.equal(issueDateKey(issue("2026-09-05", { link: "" })), "2026-09-05");
  assert.equal(
    issueDateKey(issue("x", { link: "", title: "橘鸦AI早报 2026-08-30", pubDate: localDate(2026, 7, 29, 23, 30).toISOString() })),
    "2026-08-30",
  );
  // 本地发布日期跨时区会推错一天，宁可不收进日历
  assert.equal(
    issueDateKey(issue("x", { link: "", title: "无日期标题", pubDate: localDate(2026, 7, 29, 23, 30).toISOString() })),
    null,
  );
  assert.equal(issueDateKey(issue("x", { link: "", title: "无日期标题", pubDate: "not-a-date" })), null);
});

test("issueDateKey 丢弃不存在的标注日期，继续向下回退", () => {
  assert.equal(
    issueDateKey(issue("x", { link: "https://daily.juya.uk/issues/2026-02-30/", title: "2026-03-01" })),
    "2026-03-01",
  );
});

test("issueDates 按期号日期建索引，同一天只保留先出现的期号", () => {
  const first = issue("2026-09-01");
  const second = { ...issue("2026-09-01"), guid: "guid-dup" };
  const dates = issueDates([first, second, issue("2026-08-31")]);
  assert.deepEqual([...dates.keys()], ["2026-09-01", "2026-08-31"]);
  assert.equal(dates.get("2026-09-01").guid, "guid-2026-09-01");
});

test("monthLabel 与 shiftMonth 跨年推进", () => {
  assert.equal(monthLabel({ year: 2026, month: 8 }), "2026年9月");
  assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 0 }, -1), { year: 2025, month: 11 });
  assert.deepEqual(monthOfKey("2026-09-02"), { year: 2026, month: 8 });
  assert.equal(monthOfKey("nope"), null);
});

test("monthRange 合并设备当月与期号覆盖的月份", () => {
  const dates = issueDates([issue("2026-08-24"), issue("2026-08-31"), issue("2026-09-02")]);
  assert.deepEqual(monthRange("2026-09-02", dates), { first: { year: 2026, month: 7 }, last: { year: 2026, month: 8 } });
  // 设备仍在上个月：站内已可打开下个月期号，右边界必须包含下个月
  assert.deepEqual(monthRange("2026-08-31", dates), { first: { year: 2026, month: 7 }, last: { year: 2026, month: 8 } });
  // 设备当月晚于所有期号
  assert.deepEqual(monthRange("2026-10-03", dates), { first: { year: 2026, month: 7 }, last: { year: 2026, month: 9 } });
});

test("设备仍在上个月时，月历从设备当月开始并可翻到已收录的下月期号", () => {
  const dates = issueDates([issue("2026-09-01"), issue("2026-09-02")]);
  const today = "2026-08-31";
  const august = buildCalendarMonth(null, { today, issues: dates, current: "2026-08-31" });
  assert.deepEqual(august.ref, { year: 2026, month: 7 }, "the first view stays on the device month");
  assert.equal(august.canNext, true, "the collected September issues open the right edge");
  assert.equal(august.canPrev, false, "time before the device month is out of range");
  assert.equal(
    august.weeks.flat().filter(Boolean).find((cell) => cell.key === "2026-08-31").state,
    "today-closed",
    "today follows the device date even without an issue",
  );

  const september = buildCalendarMonth({ year: 2026, month: 8 }, { today, issues: dates, current: "2026-08-31" });
  const cells = new Map(september.weeks.flat().filter(Boolean).map((cell) => [cell.key, cell]));
  assert.equal(cells.get("2026-09-01").state, "available", "a date that is still tomorrow locally is openable");
  assert.equal(cells.get("2026-09-01").article.guid, "guid-2026-09-01");
  assert.equal(cells.get("2026-09-02").state, "available");
  assert.equal(cells.has("2026-08-31"), false, "the device date stays in the August grid");
  assert.equal(september.canNext, false, "September is the last collected month");
  assert.equal(september.canPrev, true);
});

test("2026 年 9 月按周一开头排布，首尾补空白格", () => {
  const { weeks, label } = buildCalendarMonth(
    { year: 2026, month: 8 },
    { today: "2026-09-02", issues: issueDates([issue("2026-09-02")]), current: "2026-09-02" },
  );
  assert.equal(label, "2026年9月");
  assert.deepEqual(WEEKDAY_LABELS, ["一", "二", "三", "四", "五", "六", "日"]);
  assert.equal(weeks.length, 5);
  assert.deepEqual(weeks[0][0], null, "9 月 1 日是周二，周一留空");
  assert.equal(weeks[0][1].key, "2026-09-01");
  assert.deepEqual(weeks[4].slice(3), [null, null, null, null], "9 月 30 日是周三，其后补满一周");
  assert.equal(weeks.flat().filter(Boolean).length, 30);
});

test("日期格状态覆盖今天、当前期号、可打开与不可打开", () => {
  const dates = issueDates([issue("2026-09-01"), issue("2026-09-02"), issue("2026-09-05")]);
  const days = new Map(
    buildCalendarMonth(
      { year: 2026, month: 8 },
      { today: "2026-09-02", issues: dates, current: "2026-09-01" },
    )
      .weeks.flat()
      .filter(Boolean)
      .map((cell) => [cell.key, cell]),
  );
  assert.equal(days.get("2026-09-02").state, "today-open");
  assert.equal(days.get("2026-09-02").article.guid, "guid-2026-09-02");
  assert.equal(days.get("2026-09-01").state, "current");
  assert.equal(days.get("2026-09-05").state, "available");
  assert.equal(days.get("2026-09-03").state, "unavailable");
  assert.equal(days.get("2026-09-03").article, null);

  // 当天与当前期号重合：今天优先
  const overlapping = buildCalendarMonth(
    { year: 2026, month: 8 },
    { today: "2026-09-02", issues: dates, current: "2026-09-02" },
  ).weeks.flat().filter(Boolean).find((cell) => cell.key === "2026-09-02");
  assert.equal(overlapping.state, "today-open");
});

test("今天没有期号时仍标出今天，且没有可打开的期号", () => {
  const todayCell = buildCalendarMonth(
    { year: 2026, month: 8 },
    { today: "2026-09-03", issues: issueDates([issue("2026-09-01")]), current: "2026-09-01" },
  ).weeks.flat().filter(Boolean).find((cell) => cell.key === "2026-09-03");
  assert.equal(todayCell.state, "today-closed");
  assert.equal(todayCell.article, null);
});

test("空月照常排出整月，翻月范围夹在首尾月份之间", () => {
  const options = { today: "2026-09-02", issues: issueDates([issue("2026-07-15"), issue("2026-09-02")]), current: "2026-09-02" };
  const empty = buildCalendarMonth({ year: 2026, month: 7 }, options);
  assert.deepEqual(empty.ref, { year: 2026, month: 7 }, "中间的八月没有任何期号，仍可查看");
  assert.equal(empty.weeks.flat().filter(Boolean).length, 31);
  assert.ok(empty.weeks.flat().filter(Boolean).every((cell) => cell.state === "unavailable"));
  assert.equal(empty.canPrev, true);
  assert.equal(empty.canNext, true);

  const earliest = buildCalendarMonth({ year: 2026, month: 6 }, options);
  assert.equal(earliest.canPrev, false, "最早月份禁用上个月");

  const clamped = buildCalendarMonth({ year: 2026, month: 1 }, options);
  assert.deepEqual(clamped.ref, { year: 2026, month: 6 }, "越界的浏览月份夹回范围");

  const latest = buildCalendarMonth({ year: 2026, month: 8 }, options);
  assert.equal(latest.canNext, false, "最晚月份禁用下个月");
});
