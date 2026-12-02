import test from "node:test";
import assert from "node:assert/strict";
import { ReaderPosition } from "../src/lib/readerPosition.ts";

/** 跨期阅读与浏览器后退（issue #20，日历浮窗 T4）：
 *  应用内打开另一期算一次新的阅读，从正文顶部开始；
 *  浏览器前进/后退回来时按离开时的位置恢复，初次加载不动浏览器已恢复的位置。 */

const KEY_A = "#/issue/a";
const KEY_B = "#/issue/b";

/** 已经过初次加载的记录：后续导航都接管滚动位置 */
const loaded = () => {
  const position = new ReaderPosition();
  position.take(KEY_A);
  return position;
};

test("浏览器后退回到上一期时恢复离开时的位置", () => {
  const position = loaded();
  position.record(KEY_A, 640);
  position.startAt(KEY_B);
  assert.equal(position.take(KEY_B), 0, "新打开的一期从正文顶部开始");
  position.record(KEY_B, 220);
  assert.equal(position.take(KEY_A), 640, "后退回到上一期并恢复离开时的位置");
  assert.equal(position.take(KEY_B), 220, "再前进回这一期时恢复它的位置");
});

test("应用内打开另一期从顶部开始，即使那一期以前留下过位置", () => {
  const position = loaded();
  position.record(KEY_B, 512);
  position.startAt(KEY_B);
  assert.equal(position.take(KEY_B), 0);
  assert.equal(position.take(KEY_B), 0, "丢掉的位置不会在下一次后退时复活");
});

test("没有记录的页面停在顶部", () => {
  assert.equal(loaded().take(KEY_A), 0);
});

test("初次加载不动滚动位置", () => {
  const position = new ReaderPosition();
  assert.equal(position.take(KEY_A), null, "刷新时浏览器已恢复的位置不被覆盖");
  assert.equal(position.take(KEY_A), 0, "之后的路由切换才接管");
});

test("一次性意图只对这一次打开的页面生效", () => {
  const position = loaded();
  position.record(KEY_A, 320);
  position.record(KEY_B, 480);
  position.startAt(KEY_B);
  assert.equal(position.take(KEY_A), 320, "换个方向的导航按记录恢复，不套用上一次打开的意图");
  assert.equal(position.take(KEY_B), 480, "用掉的意图不会再让别的导航从顶部开始");
});

test("滚动位置取整，负值归零", () => {
  const position = loaded();
  position.record(KEY_A, 640.7);
  assert.equal(position.take(KEY_A), 641);
  position.record(KEY_A, -20);
  assert.equal(position.take(KEY_A), 0);
});
