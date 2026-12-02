import test from "node:test";
import assert from "node:assert/strict";
import {
  collapseTemporary,
  fitWidget,
  toggleWidget,
  widgetExpanded,
} from "../src/lib/issueWidget.ts";

/** 阅读页小组件浮窗的开合状态（issue #19，日历浮窗 T3）：
 *  空间足够时按持久化偏好开合，空间不足时只允许临时展开；
 *  缩放、缩窄窗口、点浮窗外与成功换期都不得改写宽屏偏好。 */

const wide = (temporary = false) => ({ space: "wide", temporary });
const narrow = (temporary = false) => ({ space: "narrow", temporary });

test("空间足够时按偏好展开，首次默认展开", () => {
  assert.equal(widgetExpanded(wide(), null), true, "还没手动开合过时首次默认展开");
  assert.equal(widgetExpanded(wide(), true), true);
  assert.equal(widgetExpanded(wide(), false), false, "手动收起后刷新仍收起");
});

test("还没量到空间时先不展开，首帧不闪一下", () => {
  assert.equal(widgetExpanded({ space: "unknown", temporary: false }, null), false);
  assert.equal(widgetExpanded({ space: "unknown", temporary: true }, true), false);
});

test("空间不足时只看临时展开，不读宽屏偏好", () => {
  assert.equal(widgetExpanded(narrow(), null), false, "空间不足时默认只留三点入口");
  assert.equal(widgetExpanded(narrow(), true), false, "宽屏偏好不会让窄屏自动盖住正文");
  assert.equal(widgetExpanded(narrow(true), true), true, "临时展开可以覆盖部分正文");
});

test("宽屏点开合按钮改写偏好，窄屏只改临时展开", () => {
  assert.deepEqual(toggleWidget(wide(), null), { fit: wide(), preference: false }, "展开状态下点收起");
  assert.deepEqual(toggleWidget(wide(), false), { fit: wide(), preference: true }, "收起状态下点胶囊");
  assert.deepEqual(toggleWidget(narrow(), null), { fit: narrow(true), preference: null }, "窄屏点胶囊只临时展开");
  assert.deepEqual(toggleWidget(narrow(true), true), { fit: narrow(), preference: true }, "窄屏点收起不碰宽屏偏好");
});

test("点浮窗外与成功换期只收回临时展开", () => {
  assert.deepEqual(collapseTemporary(narrow(true)), narrow(), "收回后不再挡住新一期");
  assert.equal(widgetExpanded(collapseTemporary(narrow(true)), true), false);
  assert.deepEqual(collapseTemporary(narrow()), narrow(), "本来没有临时展开时保持原状");
  assert.equal(widgetExpanded(collapseTemporary(wide()), true), true, "宽屏展开不受点浮窗外影响");
  assert.equal(widgetExpanded(collapseTemporary(wide()), false), false);
});

test("重新量到空间：变窄立即让出正文，回到宽屏恢复偏好", () => {
  assert.deepEqual(fitWidget(wide(), "narrow"), narrow(), "缩窄窗口或放大正文后收起");
  assert.equal(widgetExpanded(fitWidget(wide(), "narrow"), true), false, "空间不足时不自动展开");
  assert.deepEqual(fitWidget(narrow(true), "wide"), wide(), "回到宽屏丢掉临时展开");
  assert.equal(widgetExpanded(fitWidget(narrow(true), "wide"), false), false, "回到宽屏恢复收起的偏好");
  assert.deepEqual(fitWidget(narrow(true), "narrow"), narrow(true), "再次量到窄屏不打断临时展开");
  assert.deepEqual(fitWidget(wide(), "wide"), wide(), "宽屏重复测量保持原状");
});
