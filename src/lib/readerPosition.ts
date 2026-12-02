/** 阅读位置的记录。浏览器前进/后退回到上一期时，正文停在离开时的位置；
 *  应用内打开另一期算一次新的阅读 —— 从正文顶部开始。
 *  按阅读记录（历史层 + 路由）记账：同一个期号在历史里出现两次，各记各的位置，
 *  否则后退时会把两次读到的位置混成一条。
 *  纯状态机，便于在 node:test 里覆盖；滚动与路由的部分在 useReadingPosition 里。 */

export class ReaderPosition {
	private readonly saved = new Map<string, number>();
	/** 应用内打开的页面：这一次切换从顶部开始，而不是按记录恢复 */
	private pending: string | null = null;
	/** 页面直接打开时不动滚动位置，把首屏交给浏览器自己的处理 */
	private loaded = false;

	/** 应用内打开一页（列表点开、日历换期）：从顶部读起 */
	startAt(key: string): void {
		this.pending = key;
	}

	/** 读者滚动正文：随时记下当前位置，供后退回来时使用 */
	record(key: string, top: number): void {
		this.saved.set(key, Math.max(0, Math.round(top)));
	}

	/** 本次路由切换要滚到哪；null 表示不动滚动位置（直接进入页面时的首次加载） */
	resolveScroll(key: string): number | null {
		const pending = this.pending;
		this.pending = null;
		// 打开的意图只对这一次切换有效：方向相反的导航（例如紧接着按了后退）
		// 仍按记录恢复，也不会把意图留给后面的一次打开
		if (pending === key) {
			this.loaded = true;
			this.saved.set(key, 0);
			return 0;
		}
		if (!this.loaded) {
			this.loaded = true;
			return null;
		}
		return this.saved.get(key) ?? 0;
	}
}

/** 全站唯一一份记录：一次阅读的整个来回都在同一份里 */
export const readerPosition = new ReaderPosition();
