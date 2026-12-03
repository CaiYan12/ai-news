import { useLayoutEffect } from "react";
import { readerPosition } from "./readerPosition";

/** 路由与正文滚动之间的桥。滚动位置由本应用接管：浏览器自带的自动恢复会在
 *  SPA 换页前后跟路由抢位置。应用内打开的一期从正文顶部读起，
 *  浏览器前进/后退回到上一期时停在离开时的位置。
 *  传 null 表示页面还没就绪（首帧载入态），此时不动滚动位置。 */
export function useReadingPosition(entryId: string | null): void {
	useLayoutEffect(() => {
		if ("scrollRestoration" in window.history) {
			window.history.scrollRestoration = "manual";
		}
	}, []);

	// 新的历史条目与正文一并提交，滚动位置在绘制前恢复。
	useLayoutEffect(() => {
		if (entryId === null) return;
		// 先滚到目标位置再挂监听：程序自己的滚动不算读者读到的位置
		const target = readerPosition.resolveScroll(entryId);
		if (target !== null) window.scrollTo(0, target);
		const record = (): void => readerPosition.record(entryId, window.scrollY);
		window.addEventListener("scroll", record, { passive: true });
		return () => window.removeEventListener("scroll", record);
	}, [entryId]);
}
