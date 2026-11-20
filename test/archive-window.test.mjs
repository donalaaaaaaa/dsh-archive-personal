import assert from "node:assert/strict";
import test from "node:test";
import { createVisibilityTracker } from "../src/archive-window.ts";

test("window blocks share the actual scrolling ancestor and release observations on unmount", () => {
  const priorObserver = globalThis.IntersectionObserver;
  const priorStyle = globalThis.getComputedStyle;
  const observers = [];
  globalThis.IntersectionObserver = class {
    elements = new Set();
    disconnected = false;
    constructor(notify, options) { this.notify = notify; this.options = options; observers.push(this); }
    observe(node) { this.elements.add(node); }
    unobserve(node) { this.elements.delete(node); }
    disconnect() { this.disconnected = true; }
  };
  globalThis.getComputedStyle = element => ({ overflowY: element.overflow });
  try {
    const ownerDocument = { scrollingElement: {} };
    const viewport = { overflow: "auto", getBoundingClientRect: () => ({ top: 80, bottom: 680 }) };
    const card = { overflow: "hidden", parentElement: viewport };
    const block = top => ({ ownerDocument, parentElement: card, getBoundingClientRect: () => ({ top, bottom: top + 660 }) });
    const near = block(100);
    const far = block(4000);
    const changes = [];
    const watch = createVisibilityTracker();
    const stopNear = watch(near, value => changes.push(["near", value]));
    const stopFar = watch(far, value => changes.push(["far", value]));
    assert.equal(observers.length, 1);
    assert.equal(observers[0].options.root, viewport);
    assert.deepEqual(changes, [["near", true], ["far", false]]);
    stopNear();
    observers[0].notify([{ target: near, isIntersecting: false }, { target: far, isIntersecting: true }]);
    assert.deepEqual(changes, [["near", true], ["far", false], ["far", true]]);
    assert.equal(observers[0].disconnected, false);
    stopFar();
    assert.equal(observers[0].disconnected, true);
    const stopAgain = watch(far, () => {});
    assert.equal(observers.length, 2);
    stopAgain();
  } finally {
    if (priorObserver === undefined) delete globalThis.IntersectionObserver;
    else globalThis.IntersectionObserver = priorObserver;
    if (priorStyle === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = priorStyle;
  }
});
