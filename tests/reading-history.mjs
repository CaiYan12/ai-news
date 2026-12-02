import test from "node:test";
import assert from "node:assert/strict";
import { HOME_DEPTH, nextDepth, readingDepth } from "../src/lib/readingHistory.ts";

/** 阅读记录在浏览器历史里的位置（issue #20，日历浮窗 T4）：
 *  订阅页记为第 0 层，站内每换一期再深一层；阅读工具栏的「返回」据此一步退回订阅页。 */

test("订阅页是第 0 层，站内每换一期再深一层", () => {
  assert.equal(HOME_DEPTH, 0);
  assert.equal(nextDepth(HOME_DEPTH), 1);
  assert.equal(nextDepth(1), 2);
});

test("直达链接没有标记，换期后也不猜自己的位置", () => {
  assert.equal(readingDepth(null), null);
  assert.equal(nextDepth(null), null);
});

test("坏掉的 state 当作没有标记", () => {
  assert.equal(readingDepth(undefined), null);
  assert.equal(readingDepth("1"), null);
  assert.equal(readingDepth({ readingDepth: -1 }), null);
  assert.equal(readingDepth({ readingDepth: 1.5 }), null);
  assert.equal(readingDepth({ readingDepth: "1" }), null);
  assert.equal(readingDepth({ other: 1 }), null);
});

test("从 history.state 里读回深度", () => {
  assert.equal(readingDepth({ readingDepth: 0 }), 0);
  assert.equal(readingDepth({ readingDepth: 3 }), 3);
});
