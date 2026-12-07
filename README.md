# Tracebook

Tracebook is a private, local-first field notebook for software teardowns. It helps a developer turn a feature investigation into a readable report with a clear trail from each claim to its source.

## Why it exists

The two reference projects solve different layers of reverse engineering:

| Project | Strength | Tracebook's distinct job |
| --- | --- | --- |
| [REA](https://github.com/morluto/rea) | A broad analysis toolkit for inspecting software across web, native, and binary targets. | Turn findings from tools such as REA into a structured, reviewable case file. |
| [REA Prompts](https://github.com/JoasASantos/REA-Prompts) | A large set of guided investigation prompts and agent skill packs. | Keep the resulting observations, inferences, unknowns, steps, and citations together. |
| Tracebook | Local-first evidence notebook and report exporter. | Make a focused investigation easy to audit, continue, back up, and share. |

It is designed for a focused web or app feature investigation. It does not replace REA, a debugger, or a reverse-engineering engine, and it does not claim to inspect software automatically.

## What it does

- Record a feature flow as ordered actions and observed outcomes.
- Keep observations, inferences, and unknowns visibly distinct.
- Link each finding to a source such as a file, function, URL, screenshot, or captured excerpt.
- Attach a compressed screenshot to an evidence item.
- Search and filter findings by evidence type.
- Export a portable case file as JSON, a readable Markdown report, or a self-contained HTML report.
- Print the report or save it as PDF from the browser.
- Save work in browser storage on the current device. There is no account, server, analytics, or third-party script.

## Run it

Open index.html in a modern browser. No build step, install, or network connection is required.

The starter case is fictional sample content. Replace it with evidence from software you own or are authorized to inspect. Tracebook stores notes in local browser storage; use the JSON export to make a backup or move a case to another device.

## Evidence discipline

Tracebook uses three evidence labels:

- Observed: directly seen in a permitted run, capture, source file, or artifact.
- Inference: a reasoned interpretation that still needs to be described as an inference.
- Unknown: a question that the available evidence did not answer.

The tool organizes your notes; it cannot verify that a claim or source is true. Keep sensitive captures out of shared reports, and inspect exports before publishing them.

## Project status

This is an original, dependency-free prototype. Its differentiator is a portable evidence-to-report workflow for focused investigations. It is a complement to analysis engines, not a claim to outperform their technical coverage.

## License

MIT. See LICENSE.
