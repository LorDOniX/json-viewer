import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSONViewer, { type JSONViewerOptions, type ShowOptions } from "../src/json-viewer";

function render(value: unknown, showOptions?: ShowOptions, options?: JSONViewerOptions): HTMLPreElement {
	const viewer = new JSONViewer(options);

	viewer.showJSON(value, showOptions);
	document.body.appendChild(viewer.getContainer());

	return viewer.getContainer();
}

function click(el: Element | null): MouseEvent {
	const event = new MouseEvent("click", { bubbles: true, cancelable: true });

	el!.dispatchEvent(event);

	return event;
}

function keydown(el: Element, key: string): KeyboardEvent {
	const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });

	el.dispatchEvent(event);

	return event;
}

function itemsText(el: Element, selector = "li"): Array<string | null> {
	return [...el.querySelectorAll(selector)].map(li => li.textContent);
}

beforeEach(() => {
	document.body.innerHTML = "";
});

describe("JSONViewer", () => {
	it("creates pre container with json-viewer class and light theme", () => {
		const el = new JSONViewer().getContainer();

		expect(el.tagName).toBe("PRE");
		expect(el.classList.contains("json-viewer")).toBe(true);
		expect(el.dataset.theme).toBe("light");
	});

	it("sets theme", () => {
		const viewer = new JSONViewer({ theme: "auto" });

		expect(viewer.getContainer().dataset.theme).toBe("auto");
		viewer.setTheme("dark");
		expect(viewer.getContainer().dataset.theme).toBe("dark");
	});

	it("clears previous output on next showJSON", () => {
		const viewer = new JSONViewer();

		viewer.showJSON({ a: 1 });
		viewer.showJSON([2]);

		expect(viewer.getContainer().textContent).toBe("[1 item2]");
	});

	it("exposes default css", () => {
		expect(JSONViewer.css).toContain(".json-viewer");
		expect(JSONViewer.css).toContain("prefers-color-scheme: dark");
	});
});

describe("styles", () => {
	// injected documents are remembered in module state - use fresh module for each test
	async function freshJSONViewer(): Promise<typeof JSONViewer> {
		vi.resetModules();

		return (await import("../src/json-viewer")).default;
	}

	beforeEach(() => {
		document.head.innerHTML = "";
	});

	afterEach(() => {
		delete (document as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
	});

	it("injects <style> only once when adoptedStyleSheets are not supported", async () => {
		const Viewer = await freshJSONViewer();

		new Viewer();
		new Viewer();

		expect(document.head.querySelectorAll("style#json-viewer-styles")).toHaveLength(1);
	});

	it("uses adoptedStyleSheets when supported (CSP safe)", async () => {
		const Viewer = await freshJSONViewer();

		Object.defineProperty(document, "adoptedStyleSheets", { value: [], writable: true, configurable: true });
		new Viewer();
		new Viewer();

		expect(document.adoptedStyleSheets).toHaveLength(1);
		expect(document.head.querySelector("style")).toBeNull();
	});

	it("does not inject styles when disabled", async () => {
		const Viewer = await freshJSONViewer();

		new Viewer({ injectStyles: false });

		expect(document.head.querySelector("style")).toBeNull();
	});
});

describe("simple values", () => {
	it.each([
		["abc", "type-string", '"abc"'],
		['a"b\nc', "type-string", '"a\\"b\\nc"'],
		[12, "type-number", "12"],
		[true, "type-boolean", "true"],
		[null, "type-null", "null"],
		[undefined, "type-undefined", "undefined"],
		[10n, "type-bigint", "10n"],
		[Symbol("s"), "type-symbol", "Symbol(s)"],
		[function foo() {}, "type-function", "ƒ foo()"],
		[/a+/g, "type-regexp", "/a+/g"],
		[new Date(NaN), "type-date", "Invalid Date"],
	])("renders %s", (value, className, text) => {
		const span = render(value).querySelector("span")!;

		expect(span.className).toBe(className);
		expect(span.textContent).toBe(text);
	});

	it("renders date with default formatter", () => {
		const date = new Date(2020, 0, 1);
		const span = render({ d: date }).querySelector("li .type-date")!;

		expect(span.textContent).toBe(date.toLocaleString());
	});

	it("renders date with custom formatter", () => {
		const el = render(new Date(Date.UTC(2020, 0, 1)), {}, { dateFormatter: date => date.toISOString() });

		expect(el.textContent).toBe("2020-01-01T00:00:00.000Z");
	});
});

describe("objects & arrays", () => {
	it("renders object with keys, commas and brackets", () => {
		const el = render({ a: 1, b: "x", c: null });

		expect(itemsText(el)).toEqual(["a: 1,", 'b: "x",', "c: null"]);
		expect(el.querySelector("ul")!.getAttribute("data-level")).toBe("0");
		expect(el.querySelector("ul")!.classList.contains("type-object")).toBe(true);
		expect(el.lastChild!.textContent).toBe("}");
	});

	it("quotes keys which are not identifiers", () => {
		const el = render({ ok_1: 1, 2: 2, "my key": 3, 'a"b': 4 });

		expect(itemsText(el, ".key")).toEqual(["2", "ok_1", '"my key"', '"a\\"b"']);
	});

	it("renders nested structures", () => {
		const el = render({ a: [1, { b: 2 }] });

		expect(el.querySelectorAll("ul")).toHaveLength(3);
		expect(el.querySelector("ul ul")!.classList.contains("type-array")).toBe(true);
		expect(el.querySelector("ul ul ul")!.getAttribute("data-level")).toBe("2");
		expect(el.textContent).toBe("{1 itema: [2 items1,{1 itemb: 2}]}");
	});

	it.each([
		[{}, "{0 items}"],
		[[], "[0 items]"],
	])("renders empty root %j", (value, text) => {
		const el = render(value);

		expect(el.textContent).toBe(text);
		expect(el.querySelector("button")).toBeNull();
	});

	it("renders empty nested containers", () => {
		expect(itemsText(render({ a: [], b: {} }))).toEqual(["a: [],", "b: {}"]);
		expect(itemsText(render([[], {}, new Map(), new Set()]))).toEqual(["[],", "{},", "Map {},", "Set []"]);
	});

	it("renders holes in sparse arrays as undefined", () => {
		// eslint-disable-next-line no-sparse-arrays
		expect(itemsText(render([1, , 3]))).toEqual(["1,", "undefined,", "3"]);
	});

	it("renders Map & Set", () => {
		const el = render({ m: new Map<unknown, unknown>([["a", 1], [2, new Set(["x"])]]) });

		expect(el.querySelector("ul ul")!.classList.contains("type-map")).toBe(true);
		expect(itemsText(el, "ul[data-level='1'] > li")).toEqual(['a: 1,', '2: Set [1 item"x"]']);
	});

	it("uses singular item title", () => {
		const el = render({ a: { b: 1 } });

		expect(el.querySelector("li .items-ph")!.textContent).toBe("1 item");
	});
});

describe("circular references", () => {
	it("renders circular reference as [Circular]", () => {
		const value: Record<string, unknown> = { a: 1 };

		value.self = value;
		value.nested = { parent: value };

		const el = render(value);

		expect(el.querySelectorAll(".type-circular")).toHaveLength(2);
		expect(itemsText(el, "ul > li")).toContain("self: [Circular],");
	});

	it("renders shared (not circular) references normally", () => {
		const shared = { x: 1 };
		const el = render({ a: shared, b: shared });

		expect(el.querySelector(".type-circular")).toBeNull();
		expect(el.querySelectorAll("ul ul")).toHaveLength(2);
	});
});

describe("XSS", () => {
	it("renders string values as text", () => {
		const el = render({ a: "<img src=x onerror=alert(1)>" });

		expect(el.querySelector("img")).toBeNull();
	});

	it("renders object keys as text", () => {
		const el = render({ "<img src=x onerror=alert(1)>": { b: 1 } });

		expect(el.querySelector("img")).toBeNull();
		expect(el.querySelector("li > button")!.textContent).toContain('"<img src=x onerror=alert(1)>": {');
	});
});

describe("showJSON arguments", () => {
	it("accepts options object", () => {
		const el = render({ a: { b: 1 } }, { maxLvl: 1 });

		expect(el.querySelectorAll("ul")).toHaveLength(1);
	});

	it("accepts legacy positional arguments", () => {
		const viewer = new JSONViewer();

		viewer.showJSON({ a: { b: 1 } }, null, 1);

		expect(viewer.getContainer().querySelector("ul")!.classList.contains("hide")).toBe(false);
		expect(viewer.getContainer().querySelector("li > button")!.classList.contains("collapsed")).toBe(true);

		viewer.showJSON({ a: { b: 1 } }, 1);

		expect(viewer.getContainer().querySelectorAll("ul")).toHaveLength(1);
	});
});

describe("max level", () => {
	it("maxLvl 0 shows only root with items count", () => {
		const el = render({ a: 1, b: 2 }, { maxLvl: 0 });

		expect(el.querySelector("ul")).toBeNull();
		expect(el.querySelector("button")).toBeNull();
		expect(el.textContent).toBe("{2 items}");
	});

	it("maxLvl 1 shows nested containers as text with items count", () => {
		const el = render({ a: { b: 1 }, c: 2 }, { maxLvl: 1 });
		const li = el.querySelector("li")!;

		expect(el.querySelectorAll("ul")).toHaveLength(1);
		expect(li.querySelector("button")).toBeNull();
		expect(li.textContent).toBe("a: {1 item},");
	});
});

describe("collapse", () => {
	it("collapseAt 0 collapses root and click expands it", () => {
		const el = render({ a: 1 }, { collapseAt: 0 });
		const toggle = el.querySelector("button.list-link")!;

		expect(toggle.classList.contains("collapsed")).toBe(true);
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(toggle.querySelector(".items-ph")!.classList.contains("hide")).toBe(false);

		click(toggle);

		expect(toggle.classList.contains("collapsed")).toBe(false);
		expect(toggle.getAttribute("aria-expanded")).toBe("true");
		expect(el.querySelector("ul")!.classList.contains("hide")).toBe(false);
		expect(toggle.querySelector(".items-ph")!.classList.contains("hide")).toBe(true);

		click(toggle);

		expect(el.querySelector("ul")!.classList.contains("hide")).toBe(true);
	});

	it("collapseAt 1 collapses nested lists only", () => {
		const el = render({ a: { b: 1 } }, { collapseAt: 1 });
		const nested = el.querySelector("li > button.list-link")!;

		expect(el.querySelector("ul")!.classList.contains("hide")).toBe(false);
		expect(nested.classList.contains("collapsed")).toBe(true);

		click(nested);

		expect(el.querySelector("ul ul")!.classList.contains("hide")).toBe(false);
	});

	it("toggles are buttons, which do not submit forms", () => {
		const el = render({ a: { b: 1 } });

		expect((el.querySelector(".list-link") as HTMLButtonElement).type).toBe("button");
	});

	it.each([
		[0, 0],
		[1, 0],
		[1, 1],
	])("does not throw for maxLvl %i and collapseAt %i", (maxLvl, collapseAt) => {
		expect(() => render({ a: { b: { c: 1 } } }, { maxLvl, collapseAt })).not.toThrow();
	});
});

describe("lazy rendering", () => {
	it("does not render children of collapsed nodes", () => {
		const el = render({ a: { b: { c: 1 } } }, { collapseAt: 1 });

		expect(el.querySelectorAll("ul")).toHaveLength(1);

		click(el.querySelector("li > button"));

		expect(el.querySelectorAll("ul")).toHaveLength(2);
		// next level is collapsed again
		expect(el.querySelector("ul ul > li > button")!.classList.contains("collapsed")).toBe(true);
	});

	it("renders big collapsed data quickly", () => {
		const big = Array.from({ length: 200 }, (_, i) => ({ id: i, items: Array.from({ length: 500 }, (__, j) => ({ j })) }));
		const el = render(big, { collapseAt: 1 });

		expect(el.querySelectorAll("li")).toHaveLength(200);
	});

	it("re-expanding keeps once rendered children", () => {
		const el = render({ a: { b: 1 } });
		const nested = el.querySelector("li > button")!;
		const list = el.querySelector("ul ul");

		click(nested);
		click(nested);

		expect(el.querySelector("ul ul")).toBe(list);
	});
});

describe("expand & collapse API", () => {
	const data = { a: { b: { c: 1 } }, d: [1, [2]] };

	function expandedLevels(el: Element): boolean[] {
		return [...el.querySelectorAll(".list-link")].map(toggle => toggle.getAttribute("aria-expanded") === "true");
	}

	it("expandAll renders & expands everything", () => {
		const viewer = new JSONViewer();

		viewer.showJSON(data, { collapseAt: 0 });
		viewer.expandAll();

		expect(viewer.getContainer().querySelectorAll("ul")).toHaveLength(5);
		expect(expandedLevels(viewer.getContainer()).every(Boolean)).toBe(true);
	});

	it("collapseAll collapses all rendered nodes", () => {
		const viewer = new JSONViewer();

		viewer.showJSON(data);
		viewer.collapseAll();

		expect(expandedLevels(viewer.getContainer()).some(Boolean)).toBe(false);
	});

	it("collapseToLevel expands only lower levels", () => {
		const viewer = new JSONViewer();
		const el = viewer.getContainer();

		viewer.showJSON(data, { collapseAt: 0 });
		viewer.collapseToLevel(1);

		expect(el.querySelector("ul")!.classList.contains("hide")).toBe(false);
		expect([...el.querySelectorAll("ul > li > .list-link")].every(toggle => toggle.classList.contains("collapsed"))).toBe(true);

		// lazily rendered children follow the last level
		click(el.querySelector("li > .list-link"));
		expect(el.querySelector("ul ul > li > .list-link")!.classList.contains("collapsed")).toBe(true);
	});

	it("respects maxLvl", () => {
		const viewer = new JSONViewer();

		viewer.showJSON(data, { maxLvl: 1 });
		viewer.expandAll();

		expect(viewer.getContainer().querySelectorAll("ul")).toHaveLength(1);
	});
});

describe("search", () => {
	const data = { name: "Alice", nested: { deep: { city: "Prague" } }, list: ["prague", 42] };

	it("highlights matching keys and values and expands parents", () => {
		const viewer = new JSONViewer();
		const el = viewer.getContainer();

		viewer.showJSON(data, { collapseAt: 0 });

		expect(viewer.search("PRAG")).toBe(2);
		expect(itemsText(el, ".match")).toEqual(['"Prague"', '"prague"']);
		expect(el.querySelector(".match")!.closest("ul.hide")).toBeNull();
	});

	it("matches keys and other value types", () => {
		const viewer = new JSONViewer();

		viewer.showJSON(data);

		expect(viewer.search("deep")).toBe(1);
		expect(viewer.getContainer().querySelector(".key.match")!.textContent).toBe("deep");
		expect(viewer.search("42")).toBe(1);
	});

	it("clears highlighting", () => {
		const viewer = new JSONViewer();

		viewer.showJSON(data);
		viewer.search("a");

		expect(viewer.search("")).toBe(0);
		expect(viewer.getContainer().querySelector(".match")).toBeNull();
	});

	it("respects maxLvl and circular references", () => {
		const value: Record<string, unknown> = { a: { target: 1 } };

		value.self = value;

		const viewer = new JSONViewer();

		viewer.showJSON(value);
		expect(viewer.search("target")).toBe(1);

		viewer.showJSON(value, { maxLvl: 1 });
		expect(viewer.search("target")).toBe(0);
	});
});

describe("keyboard", () => {
	it("arrows expand, collapse and move focus", () => {
		const el = render({ a: { b: 1 }, c: { d: 1 } }, { collapseAt: 1 });
		const [root, a, c] = [...el.querySelectorAll<HTMLButtonElement>(".list-link")];

		a.focus();
		keydown(a, "ArrowRight");
		expect(a.getAttribute("aria-expanded")).toBe("true");

		keydown(a, "ArrowLeft");
		expect(a.getAttribute("aria-expanded")).toBe("false");

		keydown(a, "ArrowLeft");
		expect(document.activeElement).toBe(root);

		keydown(root, "ArrowDown");
		expect(document.activeElement).toBe(a);

		keydown(a, "End");
		expect(document.activeElement).toBe(c);

		expect(keydown(c, "ArrowUp").defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(a);
	});

	it("skips hidden toggles", () => {
		const el = render({ a: { b: { c: 1 } }, d: { e: 1 } }, { collapseAt: 1 });
		const [, a, d] = [...el.querySelectorAll<HTMLButtonElement>(".list-link")];

		a.focus();
		keydown(a, "ArrowDown");
		expect(document.activeElement).toBe(d);
	});
});

describe("copy", () => {
	const writeText = vi.fn<(text: string) => Promise<void>>();

	beforeEach(() => {
		writeText.mockReset().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
	});

	afterEach(() => {
		delete (navigator as { clipboard?: unknown }).clipboard;
	});

	async function copy(el: Element, li: Element, kind: "path" | "value"): Promise<string> {
		li.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
		click(el.querySelector(`.jv-actions [data-action="${kind}"]`));
		await Promise.resolve();

		return writeText.mock.lastCall![0];
	}

	it("shows toolbar on hover", () => {
		const el = render({ a: 1 });
		const li = el.querySelector("li")!;

		li.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
		expect(li.querySelector(".jv-actions")).not.toBeNull();

		el.dispatchEvent(new MouseEvent("mouseleave"));
		expect(el.querySelector(".jv-actions")).toBeNull();
	});

	it("copies path", async () => {
		const el = render({ a: { "my key": [0, { b: 1 }] } });

		expect(await copy(el, el.querySelector("ul ul ul ul > li")!, "path")).toBe('a["my key"][1].b');
	});

	it("copies value as raw string or JSON", async () => {
		const value: Record<string, unknown> = { s: "a\"b", o: { n: 1n, m: new Map([["k", new Set([1])]]) } };

		value.o = { ...(value.o as object), self: value };

		const el = render(value);
		const [s, o] = el.querySelectorAll("ul[data-level='0'] > li");

		expect(await copy(el, s, "value")).toBe('a"b');
		expect(JSON.parse(await copy(el, o, "value"))).toEqual({ n: "1", m: { k: [1] }, self: { s: 'a"b', o: "[Circular]" } });
	});

	it("calls onCopy and toggles copied class", async () => {
		const onCopy = vi.fn();
		const el = render({ a: 1 }, {}, { onCopy });
		const text = await copy(el, el.querySelector("li")!, "path");

		expect(text).toBe("a");
		expect(onCopy).toHaveBeenCalledWith("a", "path");
		expect(el.querySelector('[data-action="path"]')!.classList.contains("copied")).toBe(true);
	});

	it("does not toggle node when clicking toolbar inside toggle line", async () => {
		const el = render({ a: { b: 1 } });
		const li = el.querySelector("li")!;

		await copy(el, li, "value");

		expect(li.querySelector(".list-link")!.getAttribute("aria-expanded")).toBe("true");
	});
});
