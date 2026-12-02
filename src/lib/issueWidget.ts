/** 阅读页小组件浮窗的开合状态。空间足够时按持久化偏好开合，第一次默认展开；
 *  空间不足时只允许临时展开，缩放、缩窄窗口、点浮窗外与成功换期都不改写宽屏偏好。
 *  纯函数便于在 node:test 里覆盖这些组合，组件只负责测量空间、写入偏好与绘制。 */

/** unknown = 还没量到右侧留白；此时先不展开，避免首帧闪一下再收起 */
export type WidgetSpace = "unknown" | "wide" | "narrow";

/** 组件自己记的状态：量到的右侧留白与窄屏下的临时展开。
 *  空间足够时的开合偏好由设置持久化，作为参数单独传入。 */
export interface WidgetFit {
	space: WidgetSpace;
	temporary: boolean;
}

/** 卡片是否展开 */
export function widgetExpanded(fit: WidgetFit, preference: boolean | null): boolean {
	if (fit.space === "unknown") return false;
	if (fit.space === "narrow") return fit.temporary;
	return preference ?? true;
}

export interface WidgetToggle {
	fit: WidgetFit;
	/** 需要写回设置的开合偏好；窄屏临时展开时原样返回 */
	preference: boolean | null;
}

/** 点浮窗上的开合按钮（收起按钮或三点胶囊）：宽屏改写偏好，窄屏只改临时展开。 */
export function toggleWidget(fit: WidgetFit, preference: boolean | null): WidgetToggle {
	const expanded = widgetExpanded(fit, preference);
	return fit.space === "narrow"
		? { fit: { ...fit, temporary: !expanded }, preference }
		: { fit, preference: !expanded };
}

/** 点浮窗外或成功换期：只收回临时展开，宽屏偏好原样保留。 */
export function collapseTemporary(fit: WidgetFit): WidgetFit {
	return fit.temporary ? { ...fit, temporary: false } : fit;
}

/** 重新量到右侧留白：空间一变就丢掉临时展开，避免换窗口尺寸后浮窗自己弹回来；
 *  同一空间内的重复测量保持原状，不打断读者刚做的临时展开。 */
export function fitWidget(fit: WidgetFit, space: WidgetSpace): WidgetFit {
	return space === fit.space ? fit : { space, temporary: false };
}
