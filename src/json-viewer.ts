/**
 * JSONViewer - by Roman Makudera -2016- 2026 (c) MIT licence.
 */

const STYLE_ID = "json-viewer-styles";

const DARK_VARS = `
	--jv-color: #ddd;
	--jv-muted: #777;
	--jv-guide: #444;
	--jv-string: #8bd17c;
	--jv-date: #e8b36a;
	--jv-number: #79b8ff;
	--jv-null: #d18ae8;
	--jv-match: #665c00;
	--jv-focus: #79b8ff;
`;

const CSS = `
.json-viewer {
	--jv-color: #000;
	--jv-muted: #aaa;
	--jv-guide: #ccc;
	--jv-string: #0B7500;
	--jv-date: #CB7500;
	--jv-number: #1A01CC;
	--jv-null: #90a;
	--jv-match: #ff0;
	--jv-focus: #1a73e8;
	color: var(--jv-color);
	padding-left: 20px;
}

.json-viewer[data-theme="dark"] {${DARK_VARS}}

@media (prefers-color-scheme: dark) {
	.json-viewer[data-theme="auto"] {${DARK_VARS}}
}

.json-viewer ul {
	list-style-type: none;
	margin: 0 0 0 1px;
	border-left: 1px dotted var(--jv-guide);
	padding-left: 2em;
}

.json-viewer .hide {
	display: none;
}

.json-viewer .type-string, .json-viewer .type-regexp {
	color: var(--jv-string);
}

.json-viewer .type-date {
	color: var(--jv-date);
}

.json-viewer .type-boolean {
	color: var(--jv-number);
	font-weight: bold;
}

.json-viewer .type-number, .json-viewer .type-bigint {
	color: var(--jv-number);
}

.json-viewer .type-null, .json-viewer .type-undefined,
.json-viewer .type-symbol, .json-viewer .type-function {
	color: var(--jv-null);
}

.json-viewer .type-circular {
	color: var(--jv-muted);
	font-style: italic;
}

.json-viewer .match {
	background: var(--jv-match);
}

.json-viewer button {
	font: inherit;
	color: inherit;
	background: none;
	border: 0;
	margin: 0;
	padding: 0;
	cursor: pointer;
}

.json-viewer button:focus-visible {
	outline: 1px solid var(--jv-focus);
}

.json-viewer .list-link {
	position: relative;
	text-align: inherit;
}

.json-viewer .list-link:before {
	color: var(--jv-muted);
	content: "\\25BC";
	position: absolute;
	display: inline-block;
	width: 1em;
	left: -1em;
}

.json-viewer .list-link.collapsed:before {
	content: "\\25B6";
}

.json-viewer .items-ph {
	color: var(--jv-muted);
	padding: 0 1em;
}

.json-viewer .items-ph:hover {
	text-decoration: underline;
}

.json-viewer .jv-actions {
	margin-left: 1em;
}

.json-viewer .jv-actions button {
	font-size: 0.8em;
	color: var(--jv-muted);
	border: 1px solid var(--jv-guide);
	border-radius: 3px;
	padding: 0 0.4em;
	margin-right: 0.3em;
}

.json-viewer .jv-actions button.copied {
	color: var(--jv-string);
}
`;

export type Theme = "light" | "dark" | "auto";

export type CopyKind = "path" | "value";

export interface JSONViewerOptions {
	/** Insert default styles into the document (once per document). Default true. */
	injectStyles?: boolean;
	/** Color theme, "auto" follows prefers-color-scheme. Default "light". */
	theme?: Theme;
	/** Date formatter. Default `date.toLocaleString()`. */
	dateFormatter?: (date: Date) => string;
	/** Called after path|value was copied to the clipboard. */
	onCopy?: (text: string, kind: CopyKind) => void;
}

export interface ShowOptions {
	/** Process only to max level, where 0..n, -1 unlimited. Default -1. */
	maxLvl?: number;
	/** Collapse at level, where 0..n, -1 unlimited. Default -1. */
	collapseAt?: number;
}

type DateFormatter = (date: Date) => string;

type Kind = "object" | "array" | "map" | "set" | "simple";

interface Entry {
	/** Kind of the parent container */
	parentKind: Kind;
	key: unknown;
	value: unknown;
}

interface TreeNode {
	value: unknown;
	kind: Kind;
	/** null for root */
	entry: Entry | null;
	parent: TreeNode | null;
	lvl: number;
	/** li element, or container for root */
	el: HTMLElement;
	keyEl?: HTMLElement;
	valueEl?: HTMLElement;
	expanded: boolean;
	// only expandable containers
	toggle?: HTMLButtonElement;
	count?: HTMLSpanElement;
	close?: Text;
	// rendered lazily on first expand
	list?: HTMLUListElement;
	children?: TreeNode[];
}

interface SearchMatch {
	path: number[];
	key: boolean;
	value: boolean;
}

const IDENT = /^[A-Za-z_$][\w$]*$/;

const styledDocs = new WeakSet<Document>();

/**
 * Insert default styles into the document, only once.
 */
function injectStyles(doc: Document): void {
	if (styledDocs.has(doc) || doc.getElementById(STYLE_ID)) {
		return;
	}

	styledDocs.add(doc);

	// constructable stylesheet is not blocked by CSP style-src
	if ("adoptedStyleSheets" in doc && typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype) {
		const sheet = new CSSStyleSheet();

		sheet.replaceSync(CSS);
		doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];

		return;
	}

	const styleEl = doc.createElement("style");

	styleEl.id = STYLE_ID;
	styleEl.textContent = CSS;
	doc.head.appendChild(styleEl);
}

function kindOf(value: unknown): Kind {
	if (typeof value !== "object" || value === null || value instanceof Date || value instanceof RegExp) {
		return "simple";
	}

	if (Array.isArray(value)) {
		return "array";
	}

	if (value instanceof Map) {
		return "map";
	}

	return value instanceof Set ? "set" : "object";
}

/**
 * Items count of object|array|map|set, without creating entries.
 */
function countOf(value: unknown, kind: Kind): number {
	switch (kind) {
		case "array":
			return (value as unknown[]).length;
		case "map":
		case "set":
			return (value as Map<unknown, unknown> | Set<unknown>).size;
		case "object":
			return Object.keys(value as object).length;
		default:
			return 0;
	}
}

function getEntries(value: unknown, kind: Kind): Entry[] {
	switch (kind) {
		case "array":
			// Array.from - holes in sparse arrays as undefined
			return Array.from(value as unknown[], (item, ind) => ({ parentKind: kind, key: ind, value: item }));
		case "set":
			return Array.from(value as Set<unknown>, (item, ind) => ({ parentKind: kind, key: ind, value: item }));
		case "map":
			return Array.from(value as Map<unknown, unknown>, ([key, item]) => ({ parentKind: kind, key, value: item }));
		case "object":
			return Object.entries(value as object).map(([key, item]) => ({ parentKind: kind, key, value: item }));
		default:
			return [];
	}
}

/**
 * Opening text & closing bracket, e.g. ["Map {", "}"].
 */
function getBrackets(kind: Kind): [string, string] {
	switch (kind) {
		case "array":
			return ["[", "]"];
		case "set":
			return ["Set [", "]"];
		case "map":
			return ["Map {", "}"];
		default:
			return ["{", "}"];
	}
}

/**
 * Get type & text for simple value (no object|array|map|set).
 */
function formatSimple(value: unknown, formatDate: DateFormatter): { type: string; text: string } {
	if (value === null) {
		return { type: "null", text: "null" };
	}

	if (value instanceof Date) {
		return { type: "date", text: isNaN(value.getTime()) ? "Invalid Date" : formatDate(value) };
	}

	if (value instanceof RegExp) {
		return { type: "regexp", text: String(value) };
	}

	switch (typeof value) {
		case "string":
			return { type: "string", text: JSON.stringify(value) };
		case "bigint":
			return { type: "bigint", text: value + "n" };
		case "function":
			return { type: "function", text: "ƒ " + (value.name || "anonymous") + "()" };
		default:
			return { type: typeof value, text: String(value) };
	}
}

/**
 * Key title for object|map entry, null for array|set.
 */
function formatKey(entry: Entry, formatDate: DateFormatter): string | null {
	const { parentKind, key } = entry;

	if (parentKind === "array" || parentKind === "set") {
		return null;
	}

	if (typeof key === "string") {
		return IDENT.test(key) || /^\d+$/.test(key) ? key : JSON.stringify(key);
	}

	const keyKind = kindOf(key);

	if (keyKind === "simple") {
		return formatSimple(key, formatDate).text;
	}

	return keyKind === "array" || keyKind === "set" ? "[…]" : "{…}";
}

function getPathSegment(entry: Entry): string {
	const { parentKind, key } = entry;

	switch (parentKind) {
		case "array":
		case "set":
			return "[" + key + "]";
		case "map":
			return ".get(" + (typeof key === "string" ? JSON.stringify(key) : String(key)) + ")";
		default:
			return IDENT.test(key as string) ? "." + key : "[" + JSON.stringify(key) + "]";
	}
}

/**
 * Path to the node, e.g. "a.b[2]["my key"]".
 */
function getPath(node: TreeNode): string {
	let path = "";

	for (let item: TreeNode | null = node; item?.entry; item = item.parent) {
		path = getPathSegment(item.entry) + path;
	}

	return path.replace(/^\./, "");
}

/**
 * Convert value to JSON serializable value (map, set, bigint, circular references).
 */
function toPlain(value: unknown, ancestors = new Set<unknown>()): unknown {
	const kind = kindOf(value);

	if (kind === "simple") {
		if (typeof value === "bigint") {
			return value.toString();
		}

		return value instanceof RegExp ? String(value) : value;
	}

	if (ancestors.has(value)) {
		return "[Circular]";
	}

	ancestors.add(value);

	const entries = getEntries(value, kind);
	const result = kind === "array" || kind === "set"
		? entries.map(entry => toPlain(entry.value, ancestors))
		: Object.fromEntries(entries.map(entry => [String(entry.key), toPlain(entry.value, ancestors)]));

	ancestors.delete(value);

	return result;
}

/**
 * Value as text for clipboard - raw string or JSON.
 */
function valueToText(value: unknown): string {
	if (typeof value === "string") {
		return value;
	}

	return JSON.stringify(toPlain(value), null, 2) ?? String(value);
}

function writeClipboard(text: string): Promise<void> {
	if (navigator.clipboard?.writeText) {
		return navigator.clipboard.writeText(text);
	}

	// fallback for insecure contexts (http)
	const textarea = document.createElement("textarea");
	let copied = false;

	textarea.value = text;
	textarea.style.position = "fixed";
	textarea.style.opacity = "0";
	document.body.appendChild(textarea);
	textarea.select();

	try {
		copied = document.execCommand("copy");
	} catch {
		// not supported
	}

	textarea.remove();

	return copied ? Promise.resolve() : Promise.reject(new Error("Copy to clipboard failed"));
}

/**
 * Get correct item|s title for count.
 */
function getItemsTitle(count: number): string {
	const itemsTxt = count > 1 || count === 0 ? "items" : "item";

	return count + " " + itemsTxt;
}

function createText(text: string): Text {
	return document.createTextNode(text);
}

function createSpan(className: string, text: string): HTMLSpanElement {
	const spanEl = document.createElement("span");

	spanEl.className = className;
	spanEl.textContent = text;

	return spanEl;
}

/**
 * Create items count element.
 */
function createItemsCount(count: number, visible = false): HTMLSpanElement {
	const itemsCount = createSpan("items-ph", getItemsTitle(count));

	itemsCount.classList.toggle("hide", !visible);

	return itemsCount;
}

function createButton(className: string, text = ""): HTMLButtonElement {
	const buttonEl = document.createElement("button");

	buttonEl.type = "button";
	buttonEl.className = className;
	buttonEl.textContent = text;

	return buttonEl;
}

function toLevel(value: number | null | undefined): number {
	return typeof value === "number" ? value : -1;
}

export default class JSONViewer {
	/** Default styles, e.g. for shadow DOM together with `injectStyles: false`. */
	static readonly css = CSS;

	private readonly _container: HTMLPreElement;
	private readonly _options: JSONViewerOptions;
	private readonly _formatDate: DateFormatter;
	/** li|toggle element -> tree node, for event delegation */
	private _nodes = new WeakMap<Element, TreeNode>();
	private _root: TreeNode | null = null;
	private _maxLvl = -1;
	private _colAt = -1;
	private _toolbar: HTMLSpanElement | null = null;
	private _toolbarNode: TreeNode | null = null;

	constructor(options: JSONViewerOptions = {}) {
		this._options = options;
		this._formatDate = options.dateFormatter ?? (date => date.toLocaleString());
		this._container = document.createElement("pre");
		this._container.classList.add("json-viewer");
		this.setTheme(options.theme ?? "light");

		this._container.addEventListener("click", event => this._onClick(event));
		this._container.addEventListener("keydown", event => this._onKeydown(event));
		this._container.addEventListener("mouseover", event => this._onHover(event));
		this._container.addEventListener("focusin", event => this._onHover(event));
		this._container.addEventListener("mouseleave", () => this._hideToolbar());

		if (options.injectStyles !== false) {
			injectStyles(document);
		}
	}

	/**
	 * Visualise JSON object.
	 *
	 * @param jsonValue Input value
	 * @param options Max level & collapse settings
	 */
	showJSON(jsonValue: unknown, options?: ShowOptions): void;
	/**
	 * Visualise JSON object.
	 *
	 * @param jsonValue Input value
	 * @param maxLvl Process only to max level, where 0..n, -1 unlimited
	 * @param collapseAt Collapse at level, where 0..n, -1 unlimited
	 */
	showJSON(jsonValue: unknown, maxLvl?: number | null, collapseAt?: number | null): void;
	showJSON(jsonValue: unknown, optionsOrMaxLvl?: ShowOptions | number | null, inputColAt?: number | null): void {
		const options: ShowOptions = typeof optionsOrMaxLvl === "object" && optionsOrMaxLvl !== null
			? optionsOrMaxLvl
			: { maxLvl: optionsOrMaxLvl ?? undefined, collapseAt: inputColAt ?? undefined };

		this._maxLvl = toLevel(options.maxLvl);
		this._colAt = toLevel(options.collapseAt);
		this._hideToolbar(true);
		this._container.replaceChildren();
		this._root = this._createNode(this._container, jsonValue, null, null);
	}

	/**
	 * Get container with pre object - this container is used for visualise JSON data.
	 */
	getContainer(): HTMLPreElement {
		return this._container;
	}

	setTheme(theme: Theme): void {
		this._container.dataset.theme = theme;
	}

	expandAll(): void {
		this.collapseToLevel(-1);
	}

	collapseAll(): void {
		this.collapseToLevel(0);
	}

	/**
	 * Expand levels lower than level, collapse the others (-1 expand all).
	 */
	collapseToLevel(level: number): void {
		this._colAt = level;

		if (this._root) {
			this._applyLevel(this._root);
		}
	}

	/**
	 * Highlight keys & values containing query (case-insensitive) and expand their parents.
	 * Empty query clears highlighting.
	 *
	 * @return Count of matched entries
	 */
	search(query: string): number {
		this._container.querySelectorAll(".match").forEach(el => el.classList.remove("match"));

		const needle = query.toLowerCase();

		if (!needle || !this._root) {
			return 0;
		}

		const matches: SearchMatch[] = [];

		this._collectMatches(this._root.value, null, [], [], needle, matches);

		for (const match of matches) {
			const node = this._reveal(match.path);

			if (match.key) {
				node.keyEl?.classList.add("match");
			}

			if (match.value) {
				node.valueEl?.classList.add("match");
			}
		}

		this._container.querySelector(".match")?.scrollIntoView?.({ block: "nearest" });

		return matches.length;
	}

	/**
	 * Render value into el (li|container), children of expanded containers recursively.
	 */
	private _createNode(el: HTMLElement, value: unknown, entry: Entry | null, parent: TreeNode | null): TreeNode {
		const node: TreeNode = {
			value,
			kind: kindOf(value),
			entry,
			parent,
			lvl: parent ? parent.lvl + 1 : 0,
			el,
			expanded: false,
		};
		const keyTitle = entry && formatKey(entry, this._formatDate);
		const prefix: Node[] = [];

		this._nodes.set(el, node);

		if (keyTitle !== null) {
			node.keyEl = createSpan("key", keyTitle);
			prefix.push(node.keyEl, createText(": "));
		}

		// circular reference
		if (node.kind !== "simple" && this._isAncestor(parent, value)) {
			node.kind = "simple";
			node.valueEl = createSpan("type-circular", "[Circular]");
			el.append(...prefix, node.valueEl);

			return node;
		}

		// simple values, null, date
		if (node.kind === "simple") {
			const { type, text } = formatSimple(value, this._formatDate);

			node.valueEl = createSpan("type-" + type, text);
			el.append(...prefix, node.valueEl);

			return node;
		}

		const count = countOf(value, node.kind);
		const [open, close] = getBrackets(node.kind);

		// empty
		if (!count) {
			if (parent) {
				el.append(...prefix, createText(open + close));
			} else {
				el.append(createText(open), createItemsCount(0, true), createText(close));
			}

			return node;
		}

		// maxLvl - only text with items count, no toggle
		if (this._maxLvl >= 0 && node.lvl >= this._maxLvl) {
			el.append(...prefix, createText(open), createItemsCount(count, true), createText(close));

			return node;
		}

		// 1+ items
		node.toggle = createButton("list-link");
		node.count = createItemsCount(count);
		node.close = createText(close);
		node.toggle.append(...prefix, createText(open), node.count);
		el.append(node.toggle, node.close);
		this._nodes.set(node.toggle, node);

		this._setExpanded(node, this._colAt < 0 || node.lvl < this._colAt);

		return node;
	}

	private _isAncestor(node: TreeNode | null, value: unknown): boolean {
		for (let item = node; item; item = item.parent) {
			if (item.value === value) {
				return true;
			}
		}

		return false;
	}

	private _renderChildren(node: TreeNode): void {
		const ulList = document.createElement("ul");
		const entries = getEntries(node.value, node.kind);

		ulList.setAttribute("data-level", String(node.lvl));
		ulList.classList.add("type-" + node.kind);
		node.list = ulList;
		node.children = [];

		entries.forEach((entry, ind) => {
			const li = document.createElement("li");

			node.children!.push(this._createNode(li, entry.value, entry, node));

			// add comma to the end
			if (ind < entries.length - 1) {
				li.appendChild(createText(","));
			}

			ulList.appendChild(li);
		});

		node.el.insertBefore(ulList, node.close!);
	}

	private _setExpanded(node: TreeNode, expanded: boolean): void {
		if (!node.toggle) {
			return;
		}

		if (expanded && !node.list) {
			this._renderChildren(node);
		}

		node.expanded = expanded;
		node.toggle.classList.toggle("collapsed", !expanded);
		node.toggle.setAttribute("aria-expanded", String(expanded));
		node.count!.classList.toggle("hide", expanded);
		node.list?.classList.toggle("hide", !expanded);
	}

	private _applyLevel(node: TreeNode): void {
		this._setExpanded(node, this._colAt < 0 || node.lvl < this._colAt);
		node.children?.forEach(child => this._applyLevel(child));
	}

	/**
	 * Walk data (not DOM, children may not be rendered yet) and collect matching entries.
	 */
	private _collectMatches(value: unknown, entry: Entry | null, path: number[], ancestors: unknown[], needle: string, matches: SearchMatch[]): void {
		const keyTitle = entry && formatKey(entry, this._formatDate);
		const kind = kindOf(value);
		const isCircular = kind !== "simple" && ancestors.includes(value);
		const keyMatch = keyTitle !== null && keyTitle.toLowerCase().includes(needle);
		const valueMatch = kind === "simple" && this._searchText(value).includes(needle);

		if (keyMatch || valueMatch) {
			matches.push({ path: [...path], key: keyMatch, value: valueMatch });
		}

		if (kind === "simple" || isCircular || (this._maxLvl >= 0 && path.length >= this._maxLvl)) {
			return;
		}

		ancestors.push(value);
		getEntries(value, kind).forEach((child, ind) => {
			path.push(ind);
			this._collectMatches(child.value, child, path, ancestors, needle, matches);
			path.pop();
		});
		ancestors.pop();
	}

	private _searchText(value: unknown): string {
		return (typeof value === "string" ? value : formatSimple(value, this._formatDate).text).toLowerCase();
	}

	/**
	 * Expand all parents of node on path (entry indexes) and return the node.
	 */
	private _reveal(path: number[]): TreeNode {
		let node = this._root!;

		for (const ind of path) {
			this._setExpanded(node, true);
			node = node.children![ind];
		}

		return node;
	}

	private _onClick(event: MouseEvent): void {
		const target = event.target;

		if (!(target instanceof Element)) {
			return;
		}

		const actionEl = target.closest<HTMLButtonElement>(".jv-actions button");

		if (actionEl && this._toolbarNode) {
			this._copy(this._toolbarNode, actionEl.dataset.action as CopyKind, actionEl);

			return;
		}

		const toggle = target.closest(".list-link");
		const node = toggle && this._nodes.get(toggle);

		if (node) {
			this._setExpanded(node, !node.expanded);
		}
	}

	private _onKeydown(event: KeyboardEvent): void {
		const target = event.target as Element;
		const node = this._nodes.get(target);

		if (!node?.toggle || node.toggle !== target) {
			return;
		}

		const toggles = [...this._container.querySelectorAll<HTMLButtonElement>(".list-link")]
			.filter(toggle => !toggle.closest(".hide"));
		const ind = toggles.indexOf(node.toggle);

		switch (event.key) {
			case "ArrowRight":
				this._setExpanded(node, true);
				break;
			case "ArrowLeft":
				if (node.expanded) {
					this._setExpanded(node, false);
				} else {
					node.parent?.toggle?.focus();
				}
				break;
			case "ArrowDown":
				toggles[ind + 1]?.focus();
				break;
			case "ArrowUp":
				toggles[ind - 1]?.focus();
				break;
			case "Home":
				toggles[0]?.focus();
				break;
			case "End":
				toggles[toggles.length - 1]?.focus();
				break;
			default:
				return;
		}

		event.preventDefault();
	}

	/**
	 * Show copy toolbar for hovered|focused entry.
	 */
	private _onHover(event: Event): void {
		const target = event.target;

		if (!(target instanceof Element) || this._toolbar?.contains(target)) {
			return;
		}

		const li = target.closest("li");
		const node = li && this._nodes.get(li);

		if (node && node !== this._toolbarNode) {
			this._showToolbar(node);
		}
	}

	private _showToolbar(node: TreeNode): void {
		if (!this._toolbar) {
			this._toolbar = document.createElement("span");
			this._toolbar.className = "jv-actions";

			for (const kind of ["path", "value"] as const) {
				const buttonEl = createButton("", "copy " + kind);

				buttonEl.dataset.action = kind;
				this._toolbar.appendChild(buttonEl);
			}
		}

		this._toolbarNode = node;

		// container - on the line with opening bracket, others at the end of line
		if (node.toggle) {
			node.toggle.after(this._toolbar);
		} else {
			node.el.appendChild(this._toolbar);
		}
	}

	private _hideToolbar(force = false): void {
		if (!force && this._toolbar?.contains(document.activeElement)) {
			return;
		}

		this._toolbar?.remove();
		this._toolbarNode = null;
	}

	private _copy(node: TreeNode, kind: CopyKind, buttonEl: HTMLElement): void {
		const text = kind === "path" ? getPath(node) : valueToText(node.value);

		writeClipboard(text).then(() => {
			buttonEl.classList.add("copied");
			setTimeout(() => buttonEl.classList.remove("copied"), 1000);
			this._options.onCopy?.(text, kind);
		}, () => {
			// clipboard not available, nothing to do
		});
	}
}
