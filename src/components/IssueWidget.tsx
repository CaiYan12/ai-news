import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Ellipsis, Minimize2 } from "lucide-react";
import {
	READER_COLUMN_SELECTOR,
	READER_HEADER_SELECTOR,
	READER_ZOOM_SELECTOR,
	stickyHeaderBottom,
	readingColumnRight,
} from "../lib/readerLayout";
import "../styles/issue-widget.css";

/** 浮窗宽度、贴边距离与吸顶栏下方的间距。前两个同时注入 CSS 自定义属性，
 *  保证「判断右侧留白」和「实际绘制」用的是同一组数值。 */
const WIDTH = 224;
const INSET = 12;
const HEADER_GAP = 8;
/** 与正文栏之间保留的最小留白：小于它就不自动展开，正文优先 */
const GUTTER_CLEARANCE = 16;

/** 右侧留白是否足够展开浮窗。留白按实际渲染尺寸量取，正文缩放后自然收紧。 */
function fitsRightGutter(available: number): boolean {
	return available >= WIDTH + INSET + GUTTER_CLEARANCE;
}

interface Props {
	/** 浮窗的无障碍名称，例如「期号日历」 */
	label: string;
	children: ReactNode;
}

/** 阅读页小组件浮窗：随视口固定，锚在双层吸顶栏下方的右上角。
 *  展开态是承载小组件的圆角卡片，收起态是同一锚点上的三点胶囊。
 *  首次进入按右侧留白决定开合；读者手动开合后以手动结果为准（含空间不足时的临时展开）。
 *  卡片收起时只隐藏不卸载：重新展开、换期时的月份与小组件状态都留在原处。 */
export function IssueWidget({ label, children }: Props): JSX.Element {
	/** 吸顶栏底部位置；量到之前按 0 排，useLayoutEffect 保证首帧就已是量好的值 */
	const [top, setTop] = useState<number | null>(null);
	/** 右侧留白是否足够展开；null 表示还没量过 */
	const [fits, setFits] = useState<boolean | null>(null);
	/** 读者手动开合的结果；null 表示还没动过，跟随可用空间 */
	const [manual, setManual] = useState<boolean | null>(null);

	// 依赖 children：换期后阅读页的栏宽可能不同，每次重渲染都重新贴当前列元素量一次
	useLayoutEffect(() => {
		const header = document.querySelector<HTMLElement>(READER_HEADER_SELECTOR);
		const column = document.querySelector<HTMLElement>(READER_COLUMN_SELECTOR);
		const zoomed = document.querySelector<HTMLElement>(READER_ZOOM_SELECTOR);
		const measure = (): void => {
			const headerBottom = stickyHeaderBottom();
			if (headerBottom !== null) setTop(headerBottom);
			const columnRight = readingColumnRight() ?? window.innerWidth;
			setFits(fitsRightGutter(window.innerWidth - columnRight));
		};
		measure();
		const resize = new ResizeObserver(measure);
		if (header) resize.observe(header);
		if (column) resize.observe(column);
		// 正文缩放改的是祖先元素的 zoom 样式：既不触发 window.resize，
		// 也不一定让被观察元素报出新的内容盒尺寸，所以单独盯住这处样式变化
		const zoom = new MutationObserver(measure);
		if (zoomed) zoom.observe(zoomed, { attributes: true, attributeFilter: ["style"] });
		window.addEventListener("resize", measure);
		return () => {
			resize.disconnect();
			zoom.disconnect();
			window.removeEventListener("resize", measure);
		};
	}, [children]);

	const expanded = manual ?? fits ?? true;
	const style = {
		top: (top ?? 0) + HEADER_GAP,
		"--issue-widget-width": `${WIDTH}px`,
		"--issue-widget-inset": `${INSET}px`,
	} as CSSProperties;

	return (
		<div
			className="issue-widget"
			data-issue-widget=""
			data-expanded={expanded ? "true" : "false"}
			style={style}
		>
			<div
				className="issue-widget-frame rounded-card border border-border bg-card shadow-sm"
				data-issue-widget-frame=""
				role="group"
				aria-label={label}
				hidden={!expanded}
			>
				<div className="issue-widget-chrome">
					<button
						type="button"
						data-widget-collapse=""
						aria-label={`收起${label}`}
						title={`收起${label}`}
						onClick={() => setManual(false)}
					>
						<Minimize2 size={14} aria-hidden="true" />
					</button>
				</div>
				<div className="issue-widget-body">{children}</div>
			</div>
			{!expanded && (
				<button
					type="button"
					className="issue-widget-capsule rounded-full border border-border bg-card shadow-sm"
					data-issue-widget-capsule=""
					aria-label={`展开${label}`}
					title={`展开${label}`}
					onClick={() => setManual(true)}
				>
					<Ellipsis size={16} aria-hidden="true" />
				</button>
			)}
		</div>
	);
}
