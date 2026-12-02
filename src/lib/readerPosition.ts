/** 阅读位置的记录。浏览器前进/后退回到上一期时，正文停在离开时的位置；
 *  应用内打开另一期算一次新的阅读 —— 从正文顶部开始，并丢掉那一期上次留下的位置。
 *  纯状态机，便于在 node:test 里覆盖；滚动与路由的部分在 useReadingPosition 里。 */

/** 每个历史条目一条记录，键是路由 hash（含期号 guid） */
export class ReaderPosition {
	private readonly saved = new Map<string, number>();
	/** 应用内打开的页面：这一次切换从顶部开始，而不是按记录恢复 */
	private pending: string | null = null;
	/** 初次加载由浏览器自己恢复（例如刷新后停在读到的地方），不在这里抢 */
	private primed = false;

	/** 应用内打开一页（列表点开、日历换期）：从顶部读起 */
	startAt(key: string): void {
		this.pending = key;
	}

	/** 读者滚动正文：随时记下当前位置，供后退回来时使用 */
	record(key: string, top: number): void {
		this.saved.set(key, Math.max(0, Math.round(top)));
	}

	/** 本次路由切换要滚到哪；null 表示不动（直接进入页面，首次加载） */
	take(key: string): number | null {
		const pending = this.pending;
		this.pending = null;
		// 打开的意图只对这一次切换有效：方向相反的导航（例如紧接着按了后退）
		// 仍按记录恢复，也不会把意图留给后面的一次打开
		if (pending === key) {
			this.primed = true;
			this.saved.set(key, 0);
			return 0;
		}
		if (!this.primed) {
			this.primed = true;
			return null;
		}
		return this.saved.get(key) ?? 0;
	}
}

/** 全站唯一一份记录：一次阅读的整个来回都在同一份里 */
export const readerPosition = new ReaderPosition();
