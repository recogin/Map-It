# Map-It

> **Scattered notices, on one map.**
> Map-It reads the place and time out of event notices and shows only what's still happening — as pins on a live map.

[![Python](https://img.shields.io/badge/Python-3.14-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Live%20on%20Cloudflare%20Workers%20%2B%20D1-brightgreen.svg)](https://mapit.recogin.workers.dev)

한국어 문서: [README.ko.md](./README.ko.md)

[Open the live KAIST map →](https://mapit.recogin.workers.dev)

---

## 1. The problem

Everywhere people share a place, they share it as text, somewhere other than a map.

A club posts its event on Instagram. The department emails a seminar room number. Facilities announces a construction closure on the portal. A festival drops its booth layout in a group chat. In every case the reader has to do the same chore by hand:

```text
read the post → work out where that is → open a map app → search → go
```

Commercial maps (Google, Kakao, Naver) are excellent at permanent buildings and useless for the *temporary* layer — today's event, this week's closure, the pop-up that only exists on Saturday. That layer never makes it onto the map, so it stays trapped in text and every reader re-does the lookup.

Map-It is deliberately focused on KAIST first: help campus members decide where and when to go without stitching together notices and a separate map. The ingestion and mapping engine may be portable, but applying it elsewhere is a validation experiment — not an assumption that every place needs the same product.

## 2. The KAIST case

We use the KAIST campus as the first concrete testbed, because the problem is sharp there and measurable.

> Survey of 41 KAIST students:
>
> - **97.5%** said they would use a location-aware campus map.
> - **Top frustration:** announcements give a building number but not the room or floor, so you still arrive and wander.
> - **Also cited:** having to switch back and forth between the announcement platform and a separate map app.

KAIST publishes events across at least three channels — the public notice API, an SSO-gated seminar/event calendar, and club Instagram accounts — none of which put anything on a map.

## 3. The solution

Map-It turns those text notices into map markers automatically:

1. **Collect** — pull KAIST notices or accept user submissions for automated processing before they appear on the map.
2. **Read** — extract the date, time, building, and room from the raw text.
3. **Place** — resolve the building to real coordinates via a maintained KAIST building reference (entrance-level where available), correcting missing codes from a name/alias dictionary ("KI빌딩" → "E4").
4. **Show** — render a marker on the map, with room/floor in the popup. Markers expire automatically once the event's end time passes; multi-day events stay up for their whole run.

The user opens one map instead of running the four-step lookup.

**KAIST-first; portability is a hypothesis.** The live product is tailored to the KAIST campus. We will test whether the ingestion and mapping engine transfers to another campus before making broader product claims. See [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

---

## 4. Results so far

The service is live at [mapit.recogin.workers.dev](https://mapit.recogin.workers.dev) on Cloudflare Workers + D1. Collection and enrichment run through local/GitHub Actions jobs; the deployed app serves current campus events and construction/control zones.

| What | Status |
| --- | --- |
| KAIST notice collection and marker publishing | ✅ Local/GitHub Actions pipeline → Cloudflare D1 |
| SSO seminar/event calendar collection | ✅ Daily unattended email-OTP workflow; occasional portal/Selenium failures still need monitoring |
| Live campus map, event schedule, search, marker details | ✅ React + Kakao Maps frontend |
| Category and food filters, category-specific pins, interest preferences | ✅ Available on the map and schedule |
| Google Calendar links and multi-location event grouping | ✅ Available |
| Construction/control zones | ✅ Displayed on the map for their active period |
| Marker reports and automated user-submission queue (text, links, Instagram posts) | ✅ Cloudflare Worker + D1 |
| Poster OCR for Dooray mail images | ✅ Tesseract (tuned preprocessing); fills missing date/time/place text |
| Duplicate detection across sources | ✅ Title/date rules + LLM second check |
| TTL auto-expiry + multi-day handling | ✅ Regression-tested |
| Building reference coverage | 114 KAIST buildings (OSM-derived + manual aliases) |
| Automated checks | ✅ pytest suite runs in GitHub Actions |
| Extraction-accuracy evaluation | 🟡 Scoring harness + 16-notice gold set (preliminary baseline) |

The Worker dispatches Dooray mail and user-submission processing hourly, and public-board
and portal collection daily at 10:00 KST. Food tags are filled after daily collection.
Category enrichment and post-hoc checks still run from a local scheduled task; Gemini can
run without KVPN, while the department LLM requires it. See
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for the full schedule.

### Screenshots

These are 2026-12-02 snapshots of the live service.

| Map with live markers | Marker detail |
| --- | --- |
| ![Map view](./docs/images/map-view.png) | ![Marker detail sheet](./docs/images/marker-detail.png) |

| Search | Report options |
| --- | --- |
| ![Search results](./docs/images/search.png) | ![Report options](./docs/images/report-options.png) |

### Known limitations

- **Extraction accuracy is only preliminarily measured.** The scoring harness runs on a 16-notice gold set that is smaller than the 30–50 target and skewed toward Dooray mail — see [docs/EVALUATION.md](./docs/EVALUATION.md).
- **One notice listing many events is not split automatically.** The regex extractor treats it as one event; such cases are split by hand in the admin page.
- **Portal collection can fail intermittently.** Unattended email-OTP is active, but portal/Selenium errors still require monitoring and occasional reruns.
- **Some building coordinates use centroids.** Entrance-level coordinates are not available for every building.

---

## 5. Architecture

```text
KAIST sources · automatically processed user submissions
        │
        ▼
  Collection + extraction    local / GitHub Actions
        │                     regex: date, time, building, room
        │                     Tesseract OCR: poster images in Dooray mail
        │                     Gemini or department LLM: title/category/summary enrichment
        ▼
  KAIST building reference + geocoder
        │
        ▼
  Cloudflare D1             active event and zone data
        │
        ▼
  Cloudflare Worker         read/write API + static frontend
        │
        ▼
  KAIST campus map          map · schedule · search · reports
```

The local collection pipeline and deployed Worker have separate responsibilities. See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) and [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

### Tech stack

| Layer | Technology |
| --- | --- |
| Core | Python 3.14 (CI) |
| Production API + data | Cloudflare Workers + D1 |
| Collection pipeline | Python; regex extraction for date/time/place |
| Enrichment | Gemini API or department LLM batch job for title/category/summary |
| Crawling | Requests, BeautifulSoup, Selenium |
| OCR | Tesseract (`kor+eng`) |
| Local pipeline storage | SQLAlchemy + SQLite |
| Map | Kakao Maps API |
| Frontend | React + Vite |

---

## 6. Getting started

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv .venv
# Codespaces/macOS/Linux:
source .venv/bin/activate
# Windows PowerShell instead:
# .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cp .env.example .env              # configure local keys; keep EXTRACTOR_MODE=regex
```

| Item | Requirement |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.14 (the version CI tests) |
| Node.js | 22.12+ |
| API keys | Kakao Maps JS key for the map. Gemini is optional for local enrichment; never commit keys. |

A fresh clone starts with an empty local marker store — that's expected. Run one of the `ingest_*` scripts to populate it. The commands below are for local collection/development; the public production service runs on Cloudflare Workers + D1.

```bash
uvicorn api.main:app --reload                # backend — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev    # frontend — http://localhost:5173
python -m scripts.ingest_public_boards       # notices prefetch (no login)
python -m scripts.ingest_seminars            # seminar prefetch (requires KAIST login/OTP setup)
python -m scripts.debug_db                   # inspect markers.db before TTL filtering
pytest tests/ -v                             # regression tests (DB-isolated)
```

The local frontend needs `VITE_KAKAO_JS_KEY` in `frontend/.env`, and in the Kakao Developers console you must (1) issue a JS key, (2) enable the Kakao Map product, and (3) register `http://localhost:5173` as a Web platform origin. Missing any one of these blocks the local map from rendering.

Project layout: see [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 7. Extraction and enrichment

The core extractor remains regex-based for dates, times, buildings, and rooms
(`EXTRACTOR_MODE=regex`). A separate LLM job enriches titles, categories, and summaries
and checks extracted details; it does not replace structured entity extraction.
`core/llm_ts.py` uses Gemini when `GOOGLE_API_KEY` is set and otherwise uses the
department-hosted TS server. This is environment-based provider selection, not automatic
failover after a request fails. Gap-filling is limited to two cases: when regex finds no
time at all, an LLM fills it from the original text (each fill is reported to Slack), and
when the place is empty, poster images are OCR'd and the place regexes run again. There is
no fallback that re-extracts every regex failure with an LLM. See [docs/EVALUATION.md](./docs/EVALUATION.md) for the evaluation plan.

---

## 8. Roadmap

Year-long course project. The service has been live since September 2026; the current focus is information quality on KAIST data.

| Phase | Period | Deliverables | Status |
| --- | --- | --- | --- |
| **1 · Foundation** | Apr – Aug 2026 | Regex pipeline, building dictionary, geocoder, TTL store, local FastAPI tooling | 🟢 Complete |
| **2 · Integration** | Aug 2026 | React + Kakao Maps frontend, marker detail/search, E2E validation, pytest suite | 🟢 Complete |
| **3 · KAIST validation** | Sep – Dec 2026 | Live operation, more sources (Dooray mail, submissions, Instagram links), poster OCR, LLM enrichment, evaluation harness ([docs/EVALUATION.md](./docs/EVALUATION.md)) | 🟡 In progress |
| **4 · Portability test** | To be rescheduled | Test whether the collection/mapping engine transfers to another campus; use evidence to decide what, if anything, should generalize beyond KAIST | ⚪ Not started |

Detailed plan: [docs/IMPLEMENTATION.md §4](./docs/IMPLEMENTATION.md).

---

## 9. Project info

| | |
| --- | --- |
| **Developer** | Inji Jung ([@recogin](https://github.com/recogin)) |
| **Affiliation** | KAIST |
| **Email** | <dlszing13@kaist.ac.kr> |
| **License** | [MIT](./LICENSE) |

Bug reports and adaptation questions welcome via [Issues](../../issues) — include the input used, expected vs. actual behavior, and your environment.

### Version history

| Version | Date | Notes |
| --- | --- | --- |
| v0.1.0 | Aug 2026 | Regex pipeline: crawler + extractor + geocoder + TTL store + FastAPI backend |
| v0.2.0 | Aug 2026 | React + Kakao Maps frontend, marker detail/search, E2E + TTL/multi-day validation |
| v0.2.1 | Aug 2026 | Local-demo polish, semester handoff docs, pytest suite, building-dictionary coverage |
| v0.3.0 (in progress) | Fall 2026 | Cloudflare Workers + D1 deployment, Dooray/submission/Instagram sources, poster OCR, LLM enrichment, evaluation harness |
