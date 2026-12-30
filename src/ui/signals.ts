/** 极简细粒度响应式信号核心：零 VDOM、零 React 重渲染，供内嵌原生 DOM 工作台直接驱动局部更新。 */

type Subscriber = () => void;

let currentObserver: Subscriber | null = null;
let batchDepth = 0;
const pendingEffects = new Set<Subscriber>();

export interface Signal<T> {
	get(): T;
	peek(): T;
	set(next: T | ((prev: T) => T)): void;
	subscribe(listener: Subscriber): () => void;
}

export interface Computed<T> {
	get(): T;
	peek(): T;
	subscribe(listener: Subscriber): () => void;
}

function schedule(fn: Subscriber) {
	if (batchDepth > 0) pendingEffects.add(fn);
	else fn();
}

export function batch<T>(fn: () => T): T {
	batchDepth++;
	try {
		return fn();
	} finally {
		batchDepth--;
		if (batchDepth === 0 && pendingEffects.size > 0) {
			const queue = [...pendingEffects];
			pendingEffects.clear();
			for (const run of queue) run();
		}
	}
}

export function createSignal<T>(initial: T, equals: (a: T, b: T) => boolean = Object.is): Signal<T> {
	let value = initial;
	const listeners = new Set<Subscriber>();
	return {
		get() {
			if (currentObserver) listeners.add(currentObserver);
			return value;
		},
		peek() { return value; },
		set(next) {
			const resolved = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
			if (equals(value, resolved)) return;
			value = resolved;
			for (const listener of [...listeners]) schedule(listener);
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
	};
}

export function createEffect(fn: () => void | (() => void)): () => void {
	let disposed = false;
	let cleanup: (() => void) | void;
	const tracked: (() => void)[] = [];

	const run = () => {
		if (disposed) return;
		if (typeof cleanup === "function") { try { cleanup(); } catch {} cleanup = undefined; }
		const prev = currentObserver;
		currentObserver = run;
		try {
			cleanup = fn();
		} finally {
			currentObserver = prev;
		}
	};

	run();
	return () => {
		disposed = true;
		if (typeof cleanup === "function") { try { cleanup(); } catch {} cleanup = undefined; }
		for (const unsub of tracked.splice(0)) try { unsub(); } catch {}
	};
}

export function createComputed<T>(compute: () => T, equals: (a: T, b: T) => boolean = Object.is): Computed<T> {
	const sig = createSignal<T>(undefined as T, equals);
	const stop = createEffect(() => { sig.set(compute()); });
	return {
		get: () => sig.get(),
		peek: () => sig.peek(),
		subscribe: (listener) => {
			const off = sig.subscribe(listener);
			return () => { off(); void stop; };
		},
	};
}
