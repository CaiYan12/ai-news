/** 阅读页布局的两个锚点：双层吸顶栏与正文栏。
 *  选择器只在这里维护，浮窗定位、概览跳转等测量都走这个模块。 */

export const READER_HEADER_SELECTOR = "[data-reader-header]";
export const READER_COLUMN_SELECTOR = "[data-reader-column]";
/** 正文缩放的作用域：它的 zoom 样式变化会改变正文栏的实际渲染尺寸 */
export const READER_ZOOM_SELECTOR = "[data-zoom-content]";

/** 吸顶栏底部在视口内的位置（吸顶后滚动不改变它）；页面上没有吸顶栏时返回 null。 */
export function stickyHeaderBottom(): number | null {
	const header = document.querySelector(READER_HEADER_SELECTOR);
	return header ? header.getBoundingClientRect().bottom : null;
}

/** 正文栏右缘在视口内的位置，已包含正文缩放；找不到正文栏时返回 null。 */
export function readingColumnRight(): number | null {
	const column = document.querySelector(READER_COLUMN_SELECTOR);
	return column ? column.getBoundingClientRect().right : null;
}
