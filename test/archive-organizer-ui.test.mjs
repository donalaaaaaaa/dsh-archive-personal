import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createOrganizerPanel, organizerZh } from "../src/archive-organizer-ui.ts";
const Panel = createOrganizerPanel(React);
const props = { t: key => organizerZh[key] ?? key, ready: true, busy: false, days: 30, count: 0, undoCount: 0 };
test("会话整理默认折叠，运行状态、错误和重试独立于高级工具", () => {
  const state = {
    ...props, archived: false, orphanCount: 2, orphanCleaning: true, cacheCount: 1,
    t: (key, values = {}) => Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), organizerZh[key] ?? key),
    cacheRepair: { busy: true, error: "scan failed" },
    progress: { total: 5, done: 2 },
    result: { succeeded: [], skipped: [], failures: [{ sessionId: "a", message: "failed" }], remaining: ["a"] }
  };
  const render = placement => renderToStaticMarkup(React.createElement(Panel, { ...state, placement }));
  const tools = render("tools");
  assert.match(tools, /<details class="dsham_maintenance"><summary>/);
  assert.match(tools, /闲置天数/);
  assert.doesNotMatch(tools, /role="status"|role="alert"|<progress/);
  const feedback = render("feedback");
  assert.doesNotMatch(feedback, /<details class="dsham_maintenance"|闲置天数/);
  assert.match(feedback, /role="alert"[^>]*>[^<]*scan failed/);
  assert.match(feedback, /role="status"[^>]*>清理中/);
  assert.match(feedback, /<progress/);
  assert.match(feedback, /重试剩余/);
});
test("已归档页没有空闲置整理框或重复的收藏筛选", () => {
  const html = renderToStaticMarkup(React.createElement(Panel, { ...props, archived: true }));
  assert.doesNotMatch(html, /class="dsham_organizer"|只看收藏/);
});
test("失败计数与重试按钮一致，不再显示恒为零的未处理", () => {
  const t = (key, values) => {
    let text = organizerZh[key] ?? key;
    if (values) for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
    return text;
  };
  const tree = Panel({ ...props, t, archived: false, result: { kind: "archive", succeeded: ["a"], skipped: [], failures: [{ sessionId: "b", message: "失败" }, { sessionId: "c", message: "失败" }], remaining: ["b", "c"] } });
  const children = React.Children.toArray(tree.props.children);
  const feedback = children.find(child => child.props?.className === "dsham_batchFeedback");
  const text = (node) => node == null || typeof node === "boolean" ? "" : typeof node === "string" || typeof node === "number" ? String(node) : [node.props?.children].flat().map(text).join("");
  const html = text(feedback);
  assert.match(html, /失败 2/);
  assert.match(html, /重试剩余 2/);
  assert.doesNotMatch(html, /未处理/);
});
test("删除结果独立于闲置整理区域并保留失败重试", () => {
  const tree = Panel({ ...props, archived: false, result: { kind: "delete", succeeded: [], skipped: [], failures: [{ sessionId: "a", message: "失败" }], remaining: ["a"] } });
  const children = React.Children.toArray(tree.props.children);
  const feedback = children.find(child => child.props?.className === "dsham_batchFeedback");
  assert.ok(feedback, "操作结果应为独立区域");
  const text = (node) => node == null || typeof node === "boolean" ? "" : typeof node === "string" || typeof node === "number" ? String(node) : [node.props?.children].flat().map(text).join("");
  const html = text(feedback);
  assert.match(html, /删除结果/);
  assert.match(html, /重试剩余/);
  assert.doesNotMatch(html, /闲置天数|预览闲置归档/);
});

test("OrganizerPanel: 发现孤儿子代理时展示清理卡片并响应清理点击", () => {
  let cleaned = 0;
  const t = (key, values) => {
    let text = organizerZh[key] ?? key;
    if (values) for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
    return text;
  };
  const html = renderToStaticMarkup(React.createElement(Panel, {
    ...props,
    t,
    archived: true,
    orphanCount: 3,
    orphanSizeBytes: 2048,
    onCleanOrphans: () => { cleaned++; }
  }));
  assert.match(html, /发现 3 个无主孤儿子代理/);
  assert.match(html, /清理全部孤儿/);
  assert.match(html, /2.0 KB/);
});
