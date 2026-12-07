# REA Rebuild Studio

**Turn reverse-engineering evidence into a build plan.**

REA Rebuild Studio is the offline-first companion to Reverse Engineer Anything Workbench. Search findings by category, symbol, source path or value; compare analysis reports or browser captures; inspect visual changes; and generate a Markdown handoff that preserves evidence IDs, source references and unknowns.

> Independent community project. It is not affiliated with or endorsed by the authors of the original REA repository.

![Local-first](https://img.shields.io/badge/data-local%20only-17834f) ![Reports](https://img.shields.io/badge/reports-JSON%20%2B%20Markdown-3158d5) ![License](https://img.shields.io/badge/license-MIT-4c8bf5)

## Use it

1. Run [REA Workbench](https://github.com/dirichiakujuobi-ctrl/rea-workbench) on a project you are authorized to inspect, or capture a page with its Chrome extension.
2. Open `index.html` in a modern browser, or serve this folder with a static file server.
3. Import `.json` evidence files. This tab accepts up to 12 files and 100 MB total. Reports stay in the current browser tab; there is no account, backend, analytics, or automatic network request.
4. Search findings, compare before and after, inspect coverage limits, and generate a Markdown implementation brief.

**Load sample case** shows the interface with fictional sample data. It contains no screenshots or real project evidence.

## Supported inputs

- `rea-workbench.report/v1`: source-linked findings for JavaScript/TypeScript/React/Node.js, Python and Android projects, including framework dependency clues.
- `rea-workbench.web-capture/v1`: rendered structure, selected styles, visible labels, browser resource metadata and an optional viewport screenshot.

The comparison view lists additions and removals in the recorded evidence. If both captures contain equal-size screenshots, it builds a pixel overlay locally. Large images are downsampled to bound memory. Pixel differences flag changed colors; they do not explain the cause. Different viewport sizes are shown side by side without a pixel score. The current tab limits imports to 12 files, 40 MB per file and 100 MB total.

## What it does not claim

Rebuild Studio only reads imported data. It does not revisit the target, execute source code, authenticate, bypass admin controls, reveal private prompts or infer server behavior. A missing finding may reflect capture limits or static-analysis gaps. Read each report's limitations before drawing conclusions.

## GitHub topics

`reverse-engineering` · `evidence` · `static-analysis` · `react` · `nodejs` · `javascript` · `python` · `android` · `developer-tools`

## License

MIT. See [LICENSE](LICENSE).
