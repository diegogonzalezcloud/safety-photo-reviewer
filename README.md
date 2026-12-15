# Safety Photo Reviewer

A client-side web application that finds people **without a hard hat or a hi-vis vest** in construction site photos and videos, lets you review each finding, and creates a **PDF report**.

Photos, videos and reports are processed in the browser and are not uploaded anywhere.

**[Open Safety Photo Reviewer →](https://diegogonzalezcloud.github.io/safety-photo-reviewer/)**

![Safety Photo Reviewer](docs/images/app.jpg)

## How it works

1. Choose photos or videos, or drop them on the page. The sample photos let you try it straight away.
2. Review each file and tick only the real violations. Nothing is ticked by default.
3. Fill in the report details and click **Create PDF**.

The first visit downloads about 80 MB of models, which are then kept in the browser.

## The PDF report

![Issue page and summary page of the PDF report](docs/images/report.jpg)

- **One page per issue**: status, assignee, due date, confirmed violations, how each one was checked, notes and marked captures.
- **A final summary**: overall result, one row per file, the list of issues and a closing section to sign.
- One issue per file by default, or one per person.
- Only violations confirmed by a person count.

## Features

- Detects people, hard hats and hi-vis vests in photos and videos.
- Marks what it cannot see clearly as **not verifiable** instead of guessing.
- Video timeline with the moments of each violation.
- English, Spanish and Italian, with a built-in **User guide** and **About**.
- Runs on the GPU (WebGPU) or the CPU (WebAssembly).
- No account, no backend, no build step. The page's security policy blocks connections to other websites.

## Limitations

- It is a demo project. **It makes mistakes and does not replace a review by a safety professional.**
- It only checks hard hats and hi-vis vests.
- Vests are detected better than hard hats. Many bare heads end up as not verifiable.
- In videos, people less than 150 pixels tall are not verifiable.
- Results are not saved: create the PDF before closing the page.
- The PDF only supports the Latin alphabet. Other characters appear as `?`.
- Videos must be in a format the browser can play. MP4 with H.264 is the safest choice.

If people can be recognised in your photos, handle them according to the privacy rules that apply to you.

## Run it locally

You need [Node.js](https://nodejs.org). There is nothing to install.

```text
node tools/serve.mjs
```

Then open `http://localhost:8805`. On Windows you can double-click `Open Safety Photo Reviewer.cmd` instead. Opening `index.html` directly does not work.

`npm run check` verifies the translations, the checksums of the models and libraries, and the local server.

## Repository layout

```text
safety-photo-reviewer/
├── index.html            # Application page
├── css/                  # Styles
├── js/
│   ├── core/             # Detection, PPE rules, tracking and marked captures
│   ├── help/             # User guide and About
│   ├── i18n/             # English and Italian texts (Spanish is in the code)
│   ├── app.js            # Photos and page logic
│   ├── video-ui.js       # Videos
│   ├── review-ui.js      # Review of each file
│   ├── report-ui.js      # Report details
│   ├── report.js         # Report totals
│   └── pdf.js            # PDF report
├── models/               # ONNX models
├── photos/               # Sample photos
├── tools/                # Local server and checks
├── vendor/               # ONNX Runtime Web and jsPDF
└── docs/images/          # Screenshots
```

## Licence

Released under the [GNU AGPL-3.0](LICENSE), as required by the models it uses. It is provided as is, without warranties.

| Component | Licence |
|---|---|
| [YOLO11s](https://github.com/ultralytics/ultralytics) (Ultralytics, COCO) | AGPL-3.0 |
| [SafetyVision YOLOv8s v2](https://github.com/ayushgupta07xx/SafetyVision) ([model card](models/MODEL_CARD.md)) | AGPL-3.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT |
| [jsPDF](https://github.com/parallax/jsPDF) | MIT |
| Sample photos from [Pexels](https://www.pexels.com) | [Pexels License](https://www.pexels.com/license/) |

## Author

**Diego González Pascual** · [LinkedIn](https://www.linkedin.com/in/diegogonzalezpascual/)
