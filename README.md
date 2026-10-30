JSONViewer
=======
## information
* visualise JSON objects, root level may contains array or object
* no jquery or other libraries
* single TypeScript source file `src/json-viewer.ts`, styles are included
* also visualise JS values - Date, Map, Set, BigInt, RegExp, functions, symbols, circular references (`[Circular]`)
* lazy rendering - children of collapsed nodes are rendered on first expand, so big data with `collapseAt` are fast
* copy path (`a.b[2]["my key"]`) or value of any entry using buttons shown on hover
* search in keys & values with highlighting
* light, dark & auto (`prefers-color-scheme`) theme, colors are CSS variables (`--jv-string`, `--jv-number`, ...)
* keyboard support - Tab to toggles, arrows Left/Right collapse/expand, Up/Down/Home/End move between toggles

## use
* ES module: `import JSONViewer from "json-viewer"` (see `dist/json-viewer.js`)
* or classic script: `<script src="dist/json-viewer.iife.js"></script>` exposes global `JSONViewer`

```js
const viewer = new JSONViewer({
	theme: "auto", // "light" (default) | "dark" | "auto"
	dateFormatter: date => date.toISOString(), // default date.toLocaleString()
	onCopy: (text, kind) => console.log("copied", kind, text), // kind "path" | "value"
	injectStyles: true, // default true, see below
});

document.body.append(viewer.getContainer());

viewer.showJSON(data, {
	maxLvl: -1, // visualise to max level, -1 unlimited, 0..n
	collapseAt: 1, // collapse all at level, -1 unlimited, 0..n
});
// legacy signature is still supported: viewer.showJSON(data, maxLvl, collapseAt)

viewer.expandAll();
viewer.collapseAll();
viewer.collapseToLevel(2);
viewer.search("prague"); // returns count of matched entries, "" clears highlighting
viewer.setTheme("dark");
```

### styles
* styles are inserted into the document once, using constructable stylesheet (`adoptedStyleSheets`, not blocked by CSP `style-src`), with `<style>` fallback
* for shadow DOM or own styles use `injectStyles: false`, default styles are available as `JSONViewer.css`

## development
* `npm install`
* `npm run dev` - test page `test/index.html` with live reload
* `npm test` - unit tests (Vitest + jsdom), `npm run test:watch` for watch mode
* `npm run typecheck` - TypeScript check
* `npm run build` - build `dist/` (ES module, IIFE, type declarations)

## credits
* create by Roman Makudera 2026 (c)
* MIT licence, code is free to use
