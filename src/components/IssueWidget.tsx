import {
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from "react";
import { Ellipsis, Minimize2 } from "lucide-react";
import {
	READER_COLUMN_SELECTOR,
	READER_HEADER_SELECTOR,
	READER_ZOOM_SELECTOR,
	stickyHeaderBottom,
	readingColumnRight,
} from "../lib/readerLayout";
import {
	collapseTemporary,
	fitWidget,
	toggleWidget,
	widgetExpanded,
	type WidgetFit,
	type WidgetSpace,
} from "../lib/issueWidget";
import { useAppStore } from "../stores/useAppStore";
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
	/** 整个浮窗的无障碍名称 */
	label: string;
	readingGuid: string;
	capsuleContent?: ReactNode;
	children: (expanded: boolean, collapseControl: ReactNode) => ReactNode;
}

/** 阅读页小组件浮窗：随视口固定，锚在双层吸顶栏下方的右上角。
 *  展开态是承载小组件的圆角卡片，收起态是同一锚点上的三点胶囊。
 *  空间足够时按读者持久化的开合偏好显示，第一次默认展开；空间不足时只留胶囊入口，
 *  读者主动展开的部分正文可以被暂时覆盖，收起按钮、点浮窗外或成功换期都会收回。
 *  卡片收起时只隐藏不卸载：重新展开、换期时的月份与小组件状态都留在原处。 */
export function IssueWidget({ label, readingGuid, capsuleContent, children }: Props): JSX.Element {
	/** 吸顶栏底部位置；量到之前按 0 排，useLayoutEffect 保证首帧就已是量好的值 */
	const [top, setTop] = useState<number | null>(null);
	const [fit, setFit] = useState<WidgetFit>({
		space: "unknown",
		temporary: false,
	});
	const preference = useAppStore((s) => s.settings.issueWidgetExpanded);
	const updateSettings = useAppStore((s) => s.updateSettings);

	const capsuleDescription = useId();
	const root = useRef<HTMLDivElement>(null);
	const capsule = useRef<HTMLButtonElement>(null);
	const collapseButton = useRef<HTMLButtonElement>(null);
	const focusTarget = useRef<"capsule" | "collapse" | null>(null);
	const previousGuid = useRef(readingGuid);

	const expanded = widgetExpanded(fit, preference);

	// 依赖 children：换期后阅读页的栏宽可能不同，每次重渲染都重新贴当前列元素量一次
	useLayoutEffect(() => {
		const header = document.querySelector<HTMLElement>(READER_HEADER_SELECTOR);
		const column = document.querySelector<HTMLElement>(READER_COLUMN_SELECTOR);
		const zoomed = document.querySelector<HTMLElement>(READER_ZOOM_SELECTOR);
		const measure = (): void => {
			const headerBottom = stickyHeaderBottom();
			if (headerBottom !== null) setTop(headerBottom);
			const columnRight = readingColumnRight() ?? window.innerWidth;
			const space: WidgetSpace = fitsRightGutter(window.innerWidth - columnRight)
				? "wide"
				: "narrow";
			setFit((current) => fitWidget(current, space));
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

	// 空间不足时点浮窗外收回：临时展开是为了随手看一眼，不该一直盖着正文。
	// 宽屏的展开是读者的持久偏好，点正文不会让它消失。
	useEffect(() => {
		if (fit.space !== "narrow" || !expanded) return;
		const dismiss = (event: PointerEvent): void => {
			if (root.current?.contains(event.target as Node)) return;
			setFit((current) => collapseTemporary(current));
		};
		document.addEventListener("pointerdown", dismiss);
		return () => document.removeEventListener("pointerdown", dismiss);
	}, [expanded, fit.space]);

	// 阅读页提交了新一期后再关闭临时浮窗，取消的导航不会触发这一步。
	useLayoutEffect(() => {
		if (previousGuid.current === readingGuid) return;
		previousGuid.current = readingGuid;
		if (!fit.temporary) return;
		if (root.current?.contains(document.activeElement)) focusTarget.current = "capsule";
		setFit(collapseTemporary);
	}, [readingGuid, fit.temporary]);

	// 用户操作卸载或隐藏原按钮时，把焦点交给新状态的控件。
	useLayoutEffect(() => {
		const target = expanded ? "collapse" : "capsule";
		if (focusTarget.current !== target) return;
		focusTarget.current = null;
		(expanded ? collapseButton : capsule).current?.focus({ preventScroll: true });
	}, [expanded]);

	const toggle = (): void => {
		const next = toggleWidget(fit, preference);
		setFit(next.fit);
		if (next.preference !== preference) {
			updateSettings({ issueWidgetExpanded: next.preference });
		}
	};

	const collapse = (): void => {
		focusTarget.current = "capsule";
		toggle();
	};

	const expand = (): void => {
		if (capsule.current === document.activeElement) focusTarget.current = "collapse";
		toggle();
	};

	const style = {
		"--issue-widget-top": `${(top ?? 0) + HEADER_GAP}px`,
		"--issue-widget-width": `${WIDTH}px`,
		"--issue-widget-inset": `${INSET}px`,
	} as CSSProperties;

	return (
		<div
			ref={root}
			className="issue-widget"
			data-issue-widget=""
			data-expanded={expanded ? "true" : "false"}
			data-space={fit.space}
			style={style}
		>
			<div
				className="issue-widget-frame rounded-card border border-border bg-card shadow-sm"
				data-issue-widget-frame=""
				role="group"
				aria-label={label}
				// 收起态只是隐藏：小组件保持挂载，但焦点与读屏都不能进去
				inert={!expanded}
			>
				{children(
					expanded,
					<button
						ref={collapseButton}
						className="issue-widget-collapse"
						type="button"
						data-widget-collapse=""
						aria-label={`收起${label}`}
						title={`收起${label}`}
						onClick={collapse}
					>
						<Minimize2 aria-hidden="true" />
					</button>,
				)}
			</div>
			{!expanded && (
				<button
					ref={capsule}
					type="button"
					className="issue-widget-capsule rounded-full border border-border bg-card shadow-sm"
					data-issue-widget-capsule=""
					aria-label={`展开${label}`}
					aria-describedby={capsuleContent ? capsuleDescription : undefined}
					title={`展开${label}`}
					onClick={expand}
				>
					{capsuleContent && <span id={capsuleDescription}>{capsuleContent}</span>}
					<Ellipsis size={16} aria-hidden="true" />
				</button>
			)}
		</div>
	);
}
