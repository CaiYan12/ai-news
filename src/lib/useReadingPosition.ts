import { useLayoutEffect } from "react";
import { routeToHash, type Route } from "./hash";
import { readerPosition } from "./readerPosition";

/** 路由与正文滚动之间的桥。滚动位置由本应用接管：浏览器自带的自动恢复会在
 *  SPA 换页前后跟路由抢位置。应用内打开的一期从正文顶部读起，
 *  浏览器前进/后退回到上一期时停在离开时的位置。
 *  传 null 表示页面还没就绪（首帧载入态），此时不动滚动位置。 */
export function useReadingPosition(route: Route | null): void {
	const key = route === null ? null : routeToHash(route);

	useLayoutEffect(() => {
		if ("scrollRestoration" in window.history) {
			window.history.scrollRestoration = "manual";
		}
	}, []);

	// 依赖 key：新一期已经渲染出来，恢复位置和换页在同一次提交里，看不到跳动
	useLayoutEffect(() => {
		if (key === null) return;
		// 先滚到目标位置再挂监听：程序自己的滚动不算读者读到的位置
		const target = readerPosition.take(key);
		if (target !== null) window.scrollTo(0, target);
		const record = (): void => readerPosition.record(key, window.scrollY);
		window.addEventListener("scroll", record, { passive: true });
		return () => window.removeEventListener("scroll", record);
	}, [key]);
}
