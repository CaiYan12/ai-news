import test from "node:test";
import assert from "node:assert/strict";
import {
  HOME_DEPTH, currentReadingEntryId, depthOf, ensureReadingEntryId,
  nextDepth, nextIssueDepth, pushReading, stepsToSubscription,
} from "../src/lib/readingHistory.ts";

/** 阅读记录在浏览器历史里的位置（issue #20，日历浮窗 T4）：
 *  订阅页记为第 0 层，站内每换一期再深一层；阅读工具栏的「返回」据此一步退回订阅页。
 *  同一个期号可以在历史里出现多次，每一次单独成一条阅读记录。 */

test("订阅页是第 0 层，站内每换一期再深一层", () => {
  assert.equal(HOME_DEPTH, 0);
  assert.equal(nextDepth(HOME_DEPTH), 1);
  assert.equal(nextDepth(1), 2);
});

test("直达链接没有标记，换期后也不猜自己的位置", () => {
  assert.equal(depthOf(null), null);
  assert.equal(nextDepth(null), null);
});

test("坏掉的 state 当作没有标记", () => {
  assert.equal(depthOf(undefined), null);
  assert.equal(depthOf("1"), null);
  assert.equal(depthOf({ readingDepth: -1 }), null);
  assert.equal(depthOf({ readingDepth: 1.5 }), null);
  assert.equal(depthOf({ readingDepth: "1" }), null);
  assert.equal(depthOf({ other: 1 }), null);
});

test("从 history.state 里读回深度", () => {
  assert.equal(depthOf({ readingDepth: 0 }), 0);
  assert.equal(depthOf({ readingDepth: 3 }), 3);
});

test("直达链接与后续同一期的访问拥有独立标识，且不写入订阅页深度", () => {
  const issue = "#/issue/2026-09-02";
  const history = {
    state: { preserved: true },
    replaceState(state) { this.state = state; },
    pushState(state) { this.state = state; },
  };
  const original = globalThis.window;
  globalThis.window = { history };
  try {
    const first = ensureReadingEntryId();
    const firstState = history.state;
    assert.equal(ensureReadingEntryId(), first);
    assert.equal(firstState.preserved, true);
    assert.equal(stepsToSubscription(), null);
    const second = pushReading(issue, null);
    assert.notEqual(second, first);
    assert.equal(currentReadingEntryId(), second);
    assert.equal(stepsToSubscription(), null);
    history.state = firstState;
    assert.equal(currentReadingEntryId(), first);
  } finally {
    globalThis.window = original;
  }
});

test("只有记着自己位置的记录才能一步退回订阅页", () => {
  const fakeWindow = { history: { state: { readingDepth: 2 } } };
  const original = globalThis.window;
  globalThis.window = fakeWindow;
  try {
    assert.equal(nextIssueDepth(true), 1, "从订阅页打开是第 1 层");
    assert.equal(nextIssueDepth(false), 3, "从第 2 层再换一期是第 3 层");
    assert.equal(stepsToSubscription(), 2, "从第 2 层退回订阅页要两步");
    globalThis.window = { history: { state: { readingDepth: HOME_DEPTH } } };
    assert.equal(stepsToSubscription(), null, "订阅页自己没有上级");
    globalThis.window = { history: { state: null } };
    assert.equal(stepsToSubscription(), null, "直达链接不猜自己在历史里的位置");
    assert.equal(nextIssueDepth(false), null, "从这里换期也不记深度");
  } finally {
    globalThis.window = original;
  }
});
