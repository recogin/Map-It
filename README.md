# Map-It

> **Scattered notices, on one map.**
> Map-It reads the place and time out of event notices and shows only what's still happening — as pins on a live map.

[![Python](https://img.shields.io/badge/Python-3.14-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Live%20on%20Cloudflare%20Workers%20%2B%20D1-brightgreen.svg)](https://mapit.recogin.workers.dev)

한국어 문서: [README.ko.md](./README.ko.md)

---

## 1. What is Map-It?

Map-It reads event notices scattered across text channels, pulls out **when and where**,
and shows each event as a marker on a campus map.

- **Collects automatically** — school notice boards, mail, and text or links that users paste in.
- **Extracts** — date, time, building, and room from the raw text, then resolves the building to real coordinates (entrance-level where available).
- **Shows only what's current** — markers disappear when an event ends; multi-day events stay up for their whole run.
- **Live on the KAIST campus** — running on Cloudflare Workers + D1 since September 2026.

**▶ Try it: [mapit.recogin.workers.dev](https://mapit.recogin.workers.dev)** (mobile or desktop browser, no sign-in)

| Map with live markers | Marker detail |
| --- | --- |
| ![Map view](./docs/images/map-view.png) | ![Marker detail sheet](./docs/images/marker-detail.png) |

| Search | Report options |
| --- | --- |
| ![Search results](./docs/images/search.png) | ![Report options](./docs/images/report-options.png) |

_Captured from the live service on 2026-12-02. The UI is in Korean._

---

## 2. The problem and the KAIST case

People almost always share places as text, not on a map. A club posts its event on
Instagram, a department emails a seminar room number, facilities announces a closure on
the portal. Every reader repeats the same chore:

```text
read the post → work out where that is → open a map app → search → go
```

Commercial maps handle permanent buildings well but not the *temporary* layer — today's
event, this week's closure. Map-It puts that layer on the map.

The first testbed is the KAIST campus, because the problem is sharp there and measurable.

> Survey of 41 KAIST students:
>
> - **97.5%** said they would use a location-aware campus map.
> - **Top frustration:** announcements give a building number but not the room or floor, so you still arrive and wander.
> - **Also cited:** switching back and forth between the announcement platform and a separate map app.

KAIST announces events through a public notice API, an SSO-gated seminar calendar, campus
mail, and club Instagram accounts — none of which put anything on a map.

---

## 3. Architecture

```text
Notice sources (public boards · portal · mail · user submissions)
        │
        ▼
  Collection + extraction    local / GitHub Actions (Python)
        │                     regex: date, time, building, room
        │                     Tesseract OCR: poster images attached to mail
        │                     LLM (Gemini): title/category/summary
        ▼
  Building dictionary + geocoder    maps/<campus>/buildings.json, OSM entrances
        ▼
  Cloudflare D1             event and zone data
        ▼
  Cloudflare Worker         read/write API + static frontend + scheduled triggers
        ▼
  Campus map (React)        map · schedule · search · reports
```

The Python collection pipeline and the deployed Worker have separate jobs. The Worker
triggers mail and submission processing hourly, and public-board and portal collection daily
at 10:00 KST, through GitHub Actions. See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) and
[docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md) (Korean).

### Component status

| Component | Status |
| --- | --- |
| Public-board and portal seminar collection → markers | ✅ Daily, unattended. Portal uses email-OTP sign-in; occasional failures are monitored |
| Campus mail collection + poster OCR | ✅ Hourly. Tesseract (tuned preprocessing) fills date/time/place missing from the text |
| Automated user submissions (text, links, Instagram posts) | ✅ Cloudflare Worker + D1 queue |
| Duplicate detection across sources | ✅ Title/date rules + LLM second check |
| Map, schedule, search, marker details | ✅ React + Kakao Maps |
| Category and food filters, category pins, interests, Google Calendar links | ✅ |
| Construction/control zones | ✅ Drawn as lines and pins for their active period |
| TTL auto-expiry + multi-day events | ✅ Regression-tested |
| Building dictionary | 114 KAIST buildings (OSM-derived + manual aliases) |
| Automated checks | ✅ pytest suite in GitHub Actions |
| Extraction-accuracy evaluation | 🟡 32-notice gold set — recall 100% (23/23), precision 88%, date/time/building all correct 78% (90% for Daejeon-campus events) — see 3-1 below and [docs/EVALUATION.md](./docs/EVALUATION.md) |

### Tech stack

| Layer | Technology |
| --- | --- |
| Collection + extraction | Python 3.14, regex, Requests, BeautifulSoup, Selenium |
| OCR | Tesseract (`kor+eng`) |
| Enrichment | Gemini API |
| Production API + data | Cloudflare Workers + D1 (+ R2 for images) |
| Local development API | FastAPI + SQLAlchemy + SQLite |
| Frontend | React + Vite + Kakao Maps API |

### 3-1. Results so far (as of December 2026)

Results from running the service since September 2026. Each number comes with its scope and
period; where logging started partway through, the figure is a lower bound.

| Metric | What was measured | Value |
| --- | --- | --- |
| Users | Visitors who arrived through a tracked share link (Nov 11 – Dec 2, lower bound) | 107 |
| Returning users | Of those, visited on 2+ days | 8 |
| Events mapped | Events put on the map since September (lower bound) | 223+ |
| Hourly job success | Mail and submission jobs, 1,281 / 1,284 runs (since Sep 30) | 99.8% |
| Daily job success | Portal and board jobs, 34 / 37 runs (since November) | 92% |

Automatic collection adds 3.65 new events per weekday on average (Nov 9 – Dec 9, after
de-duplication). Users came from the freshman group chat (58), friends (21), Instagram (14), and clubs (14).

Extraction accuracy (32 real KAIST notices, human-written answers, regex only):

| Metric | What was measured | Value |
| --- | --- | --- |
| Recall | Share of the 23 map-worthy notices that were found | 100% |
| Precision | Share of the 26 notices judged as events that really were events | 88% |
| Exact match on key fields | Date, time, and building all correct (Daejeon 18/20; 78% overall) | 90% |
| OCR start-date accuracy | 27 posters, 9 before tuning → 17 after | 33→63% |

Three extraction bugs found during evaluation (time notation, building-vs-room confusion, a missing event type) were fixed.

Festival use: during a two-school festival in September 2026, 15 event markers (venues, booths)
were posted and early closures and venue changes were applied on site. The other school's
venues were shown on the same map by entering their coordinates. A pilot survey (5 responses,
indicative only) gave a SUS of 82.0 and a Raw NASA-TLX workload of 36.3.

### Known limitations

- **The accuracy sample is small.** The gold set has 32 notices, the low end of the 30–50 target, and leans toward mail notices.
- **One notice listing many events is not split automatically.** These are split by hand in the admin page.
- **Automatic collection on another campus is untested.** The festival map used hand-entered coordinates for the other school; no collector has been ported yet.
- **Portal collection can fail intermittently.** Portal/Selenium errors are monitored and rerun when needed.
- **Some building coordinates are centroids.** OSM does not have entrances for every building.

---

## 4. Getting started (for developers)

You do not need a KAIST account to run the core step — **notice text → date, place, and
coordinates**. Only the campus-only sources (portal, campus mail)
need a KAIST account.

| To do this | You need |
| --- | --- |
| Extract date/place from notice text; run the local API | Python 3.14 only (no keys) |
| See the map UI locally | Node.js 22.12+, a Kakao Maps JS key |
| Collect KAIST public boards | No key (KAIST public Open API) |
| LLM title/category/summary enrichment | `GOOGLE_API_KEY` (Gemini), optional |
| Collect portal seminars or campus mail | A KAIST account — not available to outside users |

### 4-1. Install

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cp .env.example .env               # defaults are fine (EXTRACTOR_MODE=regex)
```

### 4-2. Analyze one notice

```bash
uvicorn api.main:app --reload      # or try it at http://127.0.0.1:8000/docs
```

```bash
curl -X POST http://127.0.0.1:8000/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "[세미나] 대규모 언어모델의 추론\n일시: 2026년 12월 15일(화) 16:00-17:30\n장소: KI빌딩(E4) 1층 퓨전홀"}'
```

Result (excerpt):

```json
{
  "date_start": "2026-12-15", "time_start": "16:00", "time_end": "17:30",
  "building_code": "E4", "building_name": "홍&박 KI빌딩 (E4)", "room": "1층 퓨전홀",
  "lat": 36.3683186, "lng": 127.363418, "geocode_source": "osm_entrance"
}
```

The alias "KI빌딩" resolves to building `E4` through the building dictionary, and the OSM
entrance coordinate is attached. You can also send `{"url": "..."}` with a notice page link.
Results are stored in the local `maps/kaist/markers.db`.

The extractor targets Korean notice formats (`일시`, `장소`, `2026년 12월 15일`, …).

### 4-3. Run the map UI

```bash
cd frontend && npm install && npm run dev    # http://localhost:5173
```

Put `VITE_KAKAO_JS_KEY` in `frontend/.env`. In [Kakao Developers](https://developers.kakao.com/),
(1) issue a JS key, (2) enable the Kakao Map product, and (3) register `http://localhost:5173`
as a Web platform. If any one is missing, the map will not render.

### 4-4. Other commands

```bash
python -m scripts.ingest_public_boards       # collect KAIST public boards (no sign-in)
python -m scripts.debug_db                   # inspect the local marker store
pytest tests/ -v                             # regression tests (never touch the real DB)
```

Project layout: [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 5. Extraction pipeline

Each notice becomes a marker in these steps. Each step is its own module and can be swapped.

| Step | Module | What it does |
| --- | --- | --- |
| 1. Get the text | `core/crawler.py`, `core/ocr.py` | Fetch the notice page or mail body; OCR poster images into text |
| 2. Structured extraction | `core/extractor_regex.py` | Regex for date, time, multi-day range, building, room |
| 3. Building → coordinates | `core/geocoder.py` + `maps/<campus>/` | Resolve the building code through the alias dictionary; attach the OSM entrance (or centroid) |
| 4. Store + expire | `core/ttl_manager.py`, `core/dedup.py` | Merge duplicates and store; drop finished events at query time |
| 5. Enrich (optional) | `core/llm_ts.py` | Clean titles, classify, summarize. Does not replace structured extraction |

**Why regex.** Date, time, building, and room follow fixed formats, so regex is fast, free,
and explainable. The LLM is used only for unstructured work (titles, categories, summaries).
There are two exceptions: when regex finds no time at all, an LLM fills it from the
original text; when the place is empty, poster images are OCR'd and the regexes run again.
`core/llm_ts.py` uses Gemini when `GOOGLE_API_KEY` is set, otherwise a self-hosted server (production currently uses Gemini only).

**Using it on another campus.** Change data, not code: create `maps/<campus>/buildings.json`
(building coordinates) and `building_aliases.json` (aliases), then set `MAPIT_ENV` in `.env`
to that name. Collectors must be written per school. Steps and the parts that still need
patches: [docs/OPERATOR_ONBOARDING.md](./docs/OPERATOR_ONBOARDING.md) (Korean).

Evaluation method: [docs/EVALUATION.md](./docs/EVALUATION.md).

---

## 6. Version history and future work

### Version history

| Version | Date | Notes |
| --- | --- | --- |
| v0.1.0 | Aug 2026 | Regex pipeline: crawler + extractor + geocoder + TTL store + FastAPI backend |
| v0.2.0 | Aug 2026 | React + Kakao Maps frontend, marker detail/search, E2E + TTL/multi-day validation |
| v0.2.1 | Aug 2026 | Local-demo polish, pytest suite, building-dictionary coverage |
| v0.3.0 | Sep – Dec 2026 | Live on Cloudflare Workers + D1; mail, submission, and Instagram sources; poster OCR; LLM enrichment; duplicate detection; evaluation harness |
| — | Dec 9, 2026 | Demo-day poster; operating and accuracy numbers compiled (3-1 above) |

### Future work

- **Portability test** — check whether the collection and mapping engine works on another
  campus's notices and building data, and use the evidence to decide what should
  generalize beyond KAIST. Candidate survey: [docs/FIELD_SITES.md](./docs/FIELD_SITES.md) (Korean).
- **Settle extraction accuracy** — grow the gold set to 30–50 notices with a balanced source mix and fix per-field targets.
- **Many events in one notice** — split schedule-style notices and posters into separate events automatically.
- **Weak entrance data** — evaluate other sources to improve coordinates where OSM has no entrances.

Detailed plan and open questions: [docs/IMPLEMENTATION.md §4 and §6](./docs/IMPLEMENTATION.md) (Korean).

---

## 7. Project info

| | |
| --- | --- |
| **Developer** | Inji Jung ([@recogin](https://github.com/recogin)) |
| **Affiliation** | KAIST |
| **Email** | <dlszing13@kaist.ac.kr> |
| **License** | [MIT](./LICENSE) |

Bug reports and adaptation questions welcome via [Issues](../../issues) — include the input used, expected vs. actual behavior, and your environment.
