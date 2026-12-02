import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Article } from "../shared/types";
import { useAppStore } from "../stores/useAppStore";
import { useIssueWidgetAfterSwitch } from "./IssueWidget";
import {
	WEEKDAY_LABELS,
	buildCalendarMonth,
	issueDateKey,
	issueDates,
	shiftMonth,
	todayKey,
	type CalendarCell,
	type MonthRef,
} from "../lib/issueCalendar";

interface Props {
	/** 正在阅读的这一期 */
	article: Article;
}

/** 期号日历：首版浮窗里的小组件。月份、日期状态与换期入口都在这里，
 *  浮窗只负责位置和开合，两层可分别被后续风格定制。 */
export function IssueCalendar({ article }: Props): JSX.Element {
	const articles = useAppStore((s) => s.articles);
	const openArticle = useAppStore((s) => s.openArticle);
	const afterSwitch = useIssueWidgetAfterSwitch();
	/** 最近浏览的月份；null 表示跟随设备当月。收起再展开与站内换期都保留它；
	 *  从订阅页开始新的阅读或刷新阅读页时组件重新挂载，回到设备当月。 */
	const [browsed, setBrowsed] = useState<MonthRef | null>(null);

	const today = todayKey();
	const issues = useMemo(() => issueDates(articles), [articles]);
	const month = buildCalendarMonth(browsed, {
		today,
		issues,
		current: issueDateKey(article),
	});

	/** 点另一期：同一标签打开并从正文顶部读起。点正在读的这一期保持正文与滚动位置。
	 *  成功换期后通知浮窗收回临时展开，读者从新一期继续读时不再被日历挡住。 */
	const select = (target: Article): void => {
		if (target.guid === article.guid) return;
		openArticle(target);
		window.scrollTo({ top: 0 });
		afterSwitch();
	};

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
		const target = cell.article;
		if (!target) {
			return (
				<span {...shared} key={cell.key} aria-disabled="true" title={label}>
					{cell.day}
				</span>
			);
		}
		return (
			<button
				{...shared}
				key={cell.key}
				type="button"
				aria-label={label}
				onClick={() => select(target)}
			>
				{cell.day}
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
				{WEEKDAY_LABELS.map((label) => (
					<span key={label}>{label}</span>
				))}
			</div>
			<div className="issue-calendar-grid" role="group" aria-label={`${month.label}期号`}>
				{month.weeks.flat().map(renderCell)}
			</div>
		</div>
	);
}
