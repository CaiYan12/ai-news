import { useEffect, type ReactNode } from "react";
import { useAppStore } from "./stores/useAppStore";
import { TopBar } from "./components/TopBar";
import { FilterBar } from "./components/FilterBar";
import { HomeView } from "./components/HomeView";
import { ReaderView, ReaderToolbar } from "./components/ReaderView";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { Footer } from "./components/Footer";
import { BackToTop } from "./components/BackToTop";
import { ZoomWidget } from "./components/ZoomWidget";
import { IssueWidget } from "./components/IssueWidget";
import { IssueClock, IssueClockHeader, IssueClockMini, useIssueClock } from "./components/IssueClock";
import { IssueCalendar } from "./components/IssueCalendar";
import { Toast } from "./components/Toast";
import { useReadingPosition } from "./lib/useReadingPosition";
import type { Article, ReadingWidgetSettings } from "./shared/types";

function ReadingWidgetContents({
	expanded,
	collapseControl,
	clock,
	children,
}: {
	expanded: boolean;
	collapseControl: ReactNode;
	clock: ReadingWidgetSettings["clock"];
	children: ReactNode;
}): JSX.Element {
	const mode = expanded && clock.enabled ? "expanded" : "paused";
	const reading = useIssueClock(mode, clock.hourCycle, clock.showSeconds);
	const clockBesideCollapse = clock.enabled && !clock.showZone;
	const clockFace = clock.enabled && <IssueClock reading={reading} settings={clock} />;
	return (
		<>
			<div className="issue-widget-chrome">
				{clockBesideCollapse ? clockFace : clock.enabled && (
					<IssueClockHeader region={reading.region} offset={reading.offset} />
				)}
				{collapseControl}
			</div>
			{(children || (clock.enabled && !clockBesideCollapse)) && (
				<div className="issue-widget-body">
					{!clockBesideCollapse && clockFace}
					{clock.enabled && children && <hr className="issue-widget-divider" />}
					{children}
				</div>
			)}
		</>
	);
}

function ReadingWidgets({ article }: { article: Article }): JSX.Element | null {
	const { enabled, clock, calendar } = useAppStore((state) => state.settings.readingWidgets);
	if (!enabled || (!clock.enabled && !calendar.enabled)) return null;

	return (
		<IssueWidget
			label="阅读小组件"
			readingGuid={article.guid}
			capsuleContent={clock.enabled ? <IssueClockMini hourCycle={clock.hourCycle} /> : undefined}
		>
			{(expanded, collapseControl) => (
				<ReadingWidgetContents expanded={expanded} collapseControl={collapseControl} clock={clock}>
					{calendar.enabled && <IssueCalendar article={article} settings={calendar} />}
				</ReadingWidgetContents>
			)}
		</IssueWidget>
	);
}

/** 网页外壳：文档流滚动。顶栏（详情页连同阅读工具条）sticky 吸顶，
 *  下方按路由二选一 —— 主页（筛选条 + 期号列表）或详情页正文。
 *  路由来自 URL hash（#/issue/<guid>），浏览器前进/返回可用。 */
export default function App(): JSX.Element {
	const ready = useAppStore((s) => s.ready);
	const init = useAppStore((s) => s.init);
	const route = useAppStore((s) => s.route);
	const readingEntryId = useAppStore((s) => s.readingEntryId);
	const articles = useAppStore((s) => s.articles);
	const refreshing = useAppStore((s) => s.refreshing);
	const back = useAppStore((s) => s.back);

	useEffect(() => {
		void init();
	}, [init]);

	// 就绪后接管正文滚动：应用内打开的一期从顶部读起，浏览器后退回到离开时的位置
	useReadingPosition(readingEntryId);

	if (!ready) {
		return (
			<div className="flex min-h-screen items-center justify-center text-sm text-text-secondary">
				正在载入…
			</div>
		);
	}

	if (route.view === "issue") {
		const article = articles.find((a) => a.guid === route.guid);
		if (article) {
			return (
				<div className="flex min-h-screen flex-col">
					<div className="sticky top-0 z-30" data-reader-header>
						<TopBar />
						<ReaderToolbar article={article} />
					</div>
					<ReaderView article={article} />
					<Footer />
					<BackToTop />
					<ZoomWidget />
					<ReadingWidgets article={article} />
					<SettingsDrawer />
					<Toast />
				</div>
			);
		}
		// 直达链接 / 缓存被清理：文章尚未加载出来时先给载入态，加载完仍找不到才判为不存在
		return (
			<div className="flex min-h-screen flex-col">
				<div className="sticky top-0 z-30">
					<TopBar />
				</div>
				<div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-text-secondary">
					{articles.length === 0 && refreshing ? (
						<span>正在载入…</span>
					) : (
						<>
							<span>
								找不到这期日报，可能已被清理或链接有误。
							</span>
							<button
								onClick={back}
								className="rounded-card border border-border bg-card px-3 py-1.5 text-text hover:bg-chip"
							>
								返回列表
							</button>
						</>
					)}
				</div>
				<Footer />
				<ZoomWidget />
				<SettingsDrawer />
				<Toast />
			</div>
		);
	}

	return (
		<div className="flex min-h-screen flex-col">
			<div className="sticky top-0 z-30">
				<TopBar />
			</div>
			<FilterBar />
			<HomeView />
			<Footer />
			<BackToTop />
			<ZoomWidget />
			<SettingsDrawer />
			<Toast />
		</div>
	);
}
