import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Article, ReadingWidgetSettings } from "../shared/types";
import { useAppStore } from "../stores/useAppStore";
import {
	buildCalendarMonth,
	issueDateKey,
	issueDates,
	monthOfKey,
	shiftMonth,
	todayKey,
	type CalendarCell,
	type DateKey,
	type MonthRef,
} from "../lib/issueCalendar";

interface Props {
	/** 正在阅读的这一期 */
	article: Article;
	settings: ReadingWidgetSettings["calendar"];
}

function useDeviceToday(): DateKey {
	const [today, setToday] = useState(todayKey);
	useEffect(() => {
		let timer: number;
		const sync = (): void => {
			window.clearTimeout(timer);
			const now = new Date();
			setToday(todayKey(now));
			const midnight = new Date(now);
			midnight.setHours(24, 0, 0, 0);
			timer = window.setTimeout(sync, midnight.getTime() - now.getTime());
		};
		sync();
		document.addEventListener("visibilitychange", sync);
		window.addEventListener("focus", sync);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", sync);
			window.removeEventListener("focus", sync);
		};
	}, []);
	return today;
}

/** 期号日历：首版浮窗里的小组件。月份、日期状态与换期入口都在这里，
 *  浮窗只负责位置和开合，两层可分别被后续风格定制。 */
export function IssueCalendar({ article, settings }: Props): JSX.Element {
	const articles = useAppStore((s) => s.articles);
	const openArticle = useAppStore((s) => s.openArticle);
	const currentDate = issueDateKey(article);
	// 站内换期后仍以进入本次日历时的期号作为初始月份。
	const [entryMonth] = useState(() => currentDate ? monthOfKey(currentDate) : null);
	// 手动浏览过的月份优先，收起浮窗和换期时都保留。
	const [browsed, setBrowsed] = useState<MonthRef | null>(null);

	const today = useDeviceToday();
	const issues = useMemo(() => issueDates(articles), [articles]);
	const initialMonth = settings.initialMonth === "issue" ? entryMonth : null;
	const month = buildCalendarMonth(browsed ?? initialMonth, {
		today,
		issues,
		current: currentDate,
		weekStartsOn: settings.weekStartsOn,
	});

	const renderCell = (cell: CalendarCell, index: number): JSX.Element => {
		if (!cell) {
			return <span className="issue-calendar-blank" key={`blank-${index}`} aria-hidden="true" />;
		}
		const label = `${month.label}${cell.day}日`;
		const current = cell.today ? ("date" as const) : undefined;
		const shared = {
			className: "issue-calendar-day",
			"data-date": cell.key,
			"data-state": cell.state,
			"aria-current": current,
		};
		const digit = <span className="issue-calendar-digit">{cell.day}</span>;
		const target = cell.article;
		if (!target) {
			return (
				<span {...shared} key={cell.key} aria-disabled="true" title={label}>
					{digit}
				</span>
			);
		}
		return (
			<button
				{...shared}
				key={cell.key}
				type="button"
				aria-label={label}
				onClick={() => {
					// 同一日期可能有多条记录，点击当前日期仍保留正在读的版本。
					if (cell.key !== currentDate) openArticle(target);
				}}
			>
				{digit}
			</button>
		);
	};

	return (
		<div className="issue-calendar" data-issue-calendar="">
			<div className="issue-calendar-head">
				<button
					type="button"
					className="issue-calendar-nav"
					data-calendar-prev=""
					aria-label="上个月"
					title="上个月"
					disabled={!month.canPrev}
					onClick={() => setBrowsed(shiftMonth(month.ref, -1))}
				>
					<ChevronLeft size={14} aria-hidden="true" />
				</button>
				<span className="issue-calendar-title" data-calendar-title="">
					{month.label}
				</span>
				<button
					type="button"
					className="issue-calendar-nav"
					data-calendar-next=""
					aria-label="下个月"
					title="下个月"
					disabled={!month.canNext}
					onClick={() => setBrowsed(shiftMonth(month.ref, 1))}
				>
					<ChevronRight size={14} aria-hidden="true" />
				</button>
			</div>
			<div className="issue-calendar-weekdays" aria-hidden="true">
				{month.weekdays.map((label) => (
					<span key={label}>{label}</span>
				))}
			</div>
			<div className="issue-calendar-grid" role="group" aria-label={`${month.label}期号`}>
				{month.weeks.flat().map(renderCell)}
			</div>
		</div>
	);
}
