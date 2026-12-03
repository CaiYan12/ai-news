import type { Article, ReadingWidgetSettings } from "../shared/types";

/** 期号日历的日期运算。全部基于「不带时区的日历日」：
 *  - 今天取设备本地日期（读者所在时区）；
 *  - 期号取橘鸦标注的期号日期（订阅源 link / 标题里的 YYYY-MM-DD）。
 *  两者都只保留年月日，西半球读者的本地日期晚于 UTC 时不会把期号挤到前一天。 */

/** 日历日期键：YYYY-MM-DD */
export type DateKey = string;

/** 月引用：month 与 Date 一致取 0–11 */
export interface MonthRef {
	year: number;
	month: number;
}

/** 可打开的日期格：期号一定存在，today 与 current 的含义见各级注释 */
interface OpenDay {
	key: DateKey;
	day: number;
	/** 是否设备今天 */
	today: boolean;
	/** today-open：今天且有期号；current：正在阅读的期号日期；available：其他可打开的期号日期 */
	state: "today-open" | "current" | "available";
	article: Article;
}

/** 不可打开的日期格 */
interface ClosedDay {
	key: DateKey;
	day: number;
	today: boolean;
	/** today-closed：今天但没有期号；unavailable：既不是今天也没有期号 */
	state: "today-closed" | "unavailable";
	article: null;
}

/** 日期格状态：可打开与否直接在类型上分开，组件按 article 分支即可 */
export type CalendarDay = OpenDay | ClosedDay;

/** null 为首尾对齐星期用的空白格 */
export type CalendarCell = CalendarDay | null;

export interface CalendarMonth {
	/** 实际排出的月份（越界时已夹回首尾范围内） */
	ref: MonthRef;
	/** 年月标题，如「2026年9月」 */
	label: string;
	weekdays: readonly string[];
	/** 按所选起始日排列的完整周行 */
	weeks: CalendarCell[][];
	canPrev: boolean;
	canNext: boolean;
}

export interface MonthOptions {
	/** 设备今天的日期键 */
	today: DateKey;
	/** 期号日期索引（见 issueDates） */
	issues: Map<DateKey, Article>;
	/** 正在阅读的期号日期键；当前期号没有标注日期时为 null */
	current: DateKey | null;
	weekStartsOn?: ReadingWidgetSettings["calendar"]["weekStartsOn"];
}

export const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"] as const;
const SUNDAY_FIRST_WEEKDAY_LABELS = [WEEKDAY_LABELS[6], ...WEEKDAY_LABELS.slice(0, 6)];

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 从任意文本里取第一个「年-月-日」；后面不能再接数字，避免命中 2026-09-011 之类 */
const DATE_IN_TEXT = /(\d{4})-(\d{2})-(\d{2})(?!\d)/;
/** 没有任何日期线索时退到 1970 年 1 月，只为让调用方不必再判空 */
const FALLBACK_MONTH: MonthRef = { year: 1970, month: 0 };

function pad2(value: number): string {
	return value < 10 ? `0${value}` : String(value);
}

/** 由年、月（0–11）、日拼出日期键 */
export function dateKeyOf(year: number, month: number, day: number): DateKey {
	return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

/** 解析日期键；不是真实存在的补零日期时返回 null */
export function parseDateKey(
	key: DateKey,
): { year: number; month: number; day: number } | null {
	const match = DATE_KEY.exec(key);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]) - 1;
	const day = Number(match[3]);
	const utc = new Date(Date.UTC(year, month, day));
	if (
		utc.getUTCFullYear() !== year ||
		utc.getUTCMonth() !== month ||
		utc.getUTCDate() !== day
	) {
		return null;
	}
	return { year, month, day };
}

/** 设备今天：取本地年月日，不用 UTC 日期 */
export function todayKey(now: Date = new Date()): DateKey {
	return dateKeyOf(now.getFullYear(), now.getMonth(), now.getDate());
}

/** 期号日期：读 link 里的期号路径，读不到再读标题。
 *  只认橘鸦标注日期——按本地发布日期归期会把跨时区读者看到的期号推错一天；
 *  没有标注日期的条目（换成别的订阅源）不进日历，而不是猜一个日期。 */
export function issueDateKey(article: Article): DateKey | null {
	for (const text of [article.link, article.title]) {
		const match = text ? DATE_IN_TEXT.exec(text) : null;
		if (!match) continue;
		const key = `${match[1]}-${match[2]}-${match[3]}`;
		if (parseDateKey(key)) return key;
	}
	return null;
}

/** 期号日期索引；同一天出现多条时保留先出现（列表按发布时间倒序，即最新）的一条。 */
export function issueDates(articles: Article[]): Map<DateKey, Article> {
	const dates = new Map<DateKey, Article>();
	for (const article of articles) {
		const key = issueDateKey(article);
		if (!key || dates.has(key)) continue;
		dates.set(key, article);
	}
	return dates;
}

export function monthOfKey(key: DateKey): MonthRef | null {
	const parsed = parseDateKey(key);
	return parsed ? { year: parsed.year, month: parsed.month } : null;
}

export function monthLabel(ref: MonthRef): string {
	return `${ref.year}年${ref.month + 1}月`;
}

/** 月份加减；借 Date.UTC 归一化跨年 */
export function shiftMonth(ref: MonthRef, delta: number): MonthRef {
	const shifted = new Date(Date.UTC(ref.year, ref.month + delta, 1));
	return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() };
}

function compareMonth(a: MonthRef, b: MonthRef): number {
	return a.year * 12 + a.month - (b.year * 12 + b.month);
}

/** 可浏览范围：设备当月与站内可打开期号覆盖的月份共同决定，中间空月照常可翻。 */
export function monthRange(
	today: DateKey,
	issues: Map<DateKey, Article>,
): { first: MonthRef; last: MonthRef } {
	const months: MonthRef[] = [];
	const todayMonth = monthOfKey(today) ?? FALLBACK_MONTH;
	months.push(todayMonth);
	for (const key of issues.keys()) {
		const month = monthOfKey(key);
		if (month) months.push(month);
	}
	return months.reduce(
		(range, month) => ({
			first: compareMonth(month, range.first) < 0 ? month : range.first,
			last: compareMonth(month, range.last) > 0 ? month : range.last,
		}),
		{ first: todayMonth, last: todayMonth },
	);
}

/** 排出一个月：首尾补空白格凑满整周。
 *  ref 为 null 时排设备当月；越出可浏览范围时夹回首尾月份。 */
export function buildCalendarMonth(
	ref: MonthRef | null,
	options: MonthOptions,
): CalendarMonth {
	const { today, issues, current, weekStartsOn } = options;
	const range = monthRange(today, issues);
	let month = ref ?? monthOfKey(today) ?? range.first;
	if (compareMonth(month, range.first) < 0) month = range.first;
	if (compareMonth(month, range.last) > 0) month = range.last;

	const first = new Date(Date.UTC(month.year, month.month, 1));
	const sundayFirst = weekStartsOn === "sunday";
	const offset = sundayFirst ? first.getUTCDay() : (first.getUTCDay() + 6) % 7;
	const total = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();

	const cells: CalendarCell[] = Array.from({ length: offset }, () => null);
	for (let day = 1; day <= total; day += 1) {
		const key = dateKeyOf(month.year, month.month, day);
		cells.push(describeDay(key, day, today, current, issues.get(key) ?? null));
	}
	const trailing = (7 - (cells.length % 7)) % 7;
	for (let i = 0; i < trailing; i += 1) cells.push(null);

	const weeks: CalendarCell[][] = [];
	for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

	return {
		ref: month,
		label: monthLabel(month),
		weekdays: sundayFirst ? SUNDAY_FIRST_WEEKDAY_LABELS : WEEKDAY_LABELS,
		weeks,
		canPrev: compareMonth(month, range.first) > 0,
		canNext: compareMonth(month, range.last) < 0,
	};
}

/** 一个日期的外观归类。今天优先于正在阅读的期号日期：
 *  两者重合时仍按今天显示，点击后停在原处即可。 */
function describeDay(
	key: DateKey,
	day: number,
	today: DateKey,
	current: DateKey | null,
	article: Article | null,
): CalendarDay {
	if (key === today) {
		return article
			? { key, day, today: true, state: "today-open", article }
			: { key, day, today: true, state: "today-closed", article: null };
	}
	if (!article) return { key, day, today: false, state: "unavailable", article: null };
	return key === current
		? { key, day, today: false, state: "current", article }
		: { key, day, today: false, state: "available", article };
}
