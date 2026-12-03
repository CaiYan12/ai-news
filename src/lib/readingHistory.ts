/** 阅读记录在浏览器历史里的位置：订阅页是第 0 层，从订阅页进一期是第 1 层，
 *  再用日历换一期再深一层。深度记在 history.state 里 —— 后退、前进，以及后退后
 *  再打开新的一期都会截断历史，只有每条记录自己记下的深度仍然准确。
 *  阅读工具栏的「返回」据此一步退回订阅页，而不是在换过的期号上逐个停下。 */

/** 订阅页的深度：一条阅读记录总是从这里出发 */
export const HOME_DEPTH = 0;

const DEPTH_KEY = "readingDepth";
const ENTRY_ID_KEY = "readingEntryId";

function newEntryId(): string {
	return crypto.getRandomValues(new Uint32Array(4)).join("-");
}

/** 阅读位置按历史条目区分，包含没有订阅页深度的直达链接。 */
export function currentReadingEntryId(): string | null {
	const value = window.history.state?.[ENTRY_ID_KEY];
	return typeof value === "string" && value !== "" ? value : null;
}

export function ensureReadingEntryId(): string {
	const existing = currentReadingEntryId();
	if (existing) return existing;
	const entryId = newEntryId();
	window.history.replaceState({ ...window.history.state, [ENTRY_ID_KEY]: entryId }, "");
	return entryId;
}

/** 一条历史记录的深度；直达链接、手改 hash 的条目没有标记 */
export function depthOf(state: unknown): number | null {
	if (!state || typeof state !== "object") return null;
	const depth = (state as Record<string, unknown>)[DEPTH_KEY];
	if (typeof depth !== "number" || !Number.isInteger(depth) || depth < HOME_DEPTH)
		return null;
	return depth;
}

/** 当前这一条历史记录的深度 */
export function currentDepth(): number | null {
	return depthOf(window.history.state);
}

/** 从一层记录出发打开下一期：起点没有标记时保持没有标记，不猜自己的位置 */
export function nextDepth(from: number | null): number | null {
	return from === null ? null : from + 1;
}

/** 站内打开一期时这一条记录的深度：从订阅页出发是第 1 层，从另一期出发再深一层 */
export function nextIssueDepth(fromSubscription: boolean): number | null {
	return nextDepth(fromSubscription ? HOME_DEPTH : currentDepth());
}

/** 回到订阅页要后退几步；直达链接、手改 hash 的记录没有标记，只能另写一条 */
export function stepsToSubscription(): number | null {
	const depth = currentDepth();
	return depth !== null && depth > HOME_DEPTH ? depth : null;
}

/** 在当前标签新开一条阅读记录：浏览器后退会回到出发的那一层 */
export function pushReading(hash: string, depth: number | null): string {
	const entryId = newEntryId();
	window.history.pushState({ [ENTRY_ID_KEY]: entryId, [DEPTH_KEY]: depth }, "", hash);
	return entryId;
}

/** 把当前这一条记录改写成订阅页，不新增历史条目 */
export function replaceReading(hash: string, depth: number): void {
	window.history.replaceState({ ...window.history.state, [DEPTH_KEY]: depth }, "", hash);
}
