# Map-It

> **Scattered notices, on one map.**
> Map-It reads the place and time out of event notices and shows only what's still happening — as pins on a live map.

[![Python](https://img.shields.io/badge/Python-3.11+-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Local%20demo%20feature--complete%20%E2%86%92%20preparing%20deployment-brightgreen.svg)](https://github.com/recogin/Map-It)

한국어 문서: [README.ko.md](./README.ko.md)

---

## 1. The problem

Everywhere people share a place, they share it as text, somewhere other than a map.

A club posts its event on Instagram. The department emails a seminar room number. Facilities announces a construction closure on the portal. A festival drops its booth layout in a group chat. In every case the reader has to do the same chore by hand:

```text
read the post → work out where that is → open a map app → search → go
```

Commercial maps (Google, Kakao, Naver) are excellent at permanent buildings and useless for the *temporary* layer — today's event, this week's closure, the pop-up that only exists on Saturday. That layer never makes it onto the map, so it stays trapped in text and every reader re-does the lookup.

This is not a one-campus problem. Any place dense enough to get lost in — a university, a corporate park, a festival ground, a city district — has the same gap between "what's written" and "where it is."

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

1. **Collect** — pull notices from the sources that matter (public board API, seminar calendar) or accept text/a link pasted by a user.
2. **Read** — extract the date, time, building, and room from the raw text.
3. **Place** — resolve the building to real coordinates via a maintained KAIST building reference (entrance-level where available), correcting missing codes from a name/alias dictionary ("KI빌딩" → "E4").
4. **Show** — render a marker on the map, with room/floor in the popup. Markers expire automatically once the event's end time passes; multi-day events stay up for their whole run.

The user opens one map instead of running the four-step lookup.

**Built to generalize.** The campus deployment is the first instance, not the boundary. A new environment is onboarded by swapping the building/geocoding reference and the crawler targets — the extraction and TTL pipeline is unchanged. See [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

**Community layer (planned, added 2026-09-18).** Beyond automated crawling, users will be able to confirm, flag, or retract existing markers ("still here," "gone," "location wrong"), with accumulated reports surfacing a trust badge — a location- and time-scoped alternative to an anonymous discussion board, one that self-cleans via the same TTL mechanism instead of accumulating stale posts. A self-report congestion signal ("busy / quiet" at a dining hall or library) and a location-anchored lost-and-found pin follow the same pattern. As with the geocoding layer, the report schema and TTL linkage are domain-agnostic engine logic, while identity verification and moderation policy are deployment-specific configuration (`IDENTITY_MODE`, mirroring `EXTRACTOR_MODE`) — see [docs/Map-It_PRD.md §4.1](./Map-It_PRD.md).

---

## 4. Results so far

The full pipeline runs end-to-end locally today: crawl → extract → geocode → TTL store → map UI.

| What | Status |
| --- | --- |
| Ingest KAIST public notices (no login) | ✅ `scripts/ingest_public_boards.py` |
| Ingest SSO seminar/event calendar | ✅ `scripts/ingest_seminars.py` (default: manual phone 2FA approval; trialing fully unattended email-OTP login since 2026-10-16) |
| Paste text / a link → markers | ✅ `POST /analyze` |
| Map with prefetched markers, search, marker detail sheet | ✅ React + Kakao Maps frontend |
| TTL auto-expiry + multi-day handling | ✅ verified across 7 boundary cases |
| Manual location fix when a building can't be resolved | ✅ `PATCH /markers/{id}` + input UI |
| Building reference coverage | 102 KAIST buildings (OSM-derived + manual aliases) |
| Regression tests | 122 passing (`pytest tests/ -v`, DB-isolated) |
| Measured latency (local) | `GET /markers` ~240 ms · search ~223 ms · extract+geocode ~120 ms — well under the 2 s target |

### Screenshots

<!-- Drop the captured PNGs into docs/images/ with these names. -->

| Map with live markers | Marker detail |
| --- | --- |
| ![Map view](./docs/images/map-view.png) | ![Marker detail sheet](./docs/images/marker-detail.png) |

| Search | Notice input |
| --- | --- |
| ![Search panel](./docs/images/search.png) | ![Input screen](./docs/images/input-screen.png) |

### Known limitations (being worked on this semester)

- **Regex title extraction has a ceiling.** The regex extractor takes the title verbatim from the source; it can't summarize or clean up an irregular one. This needs the Claude extractor (blocked on API billing — see [§7](#7-the-llm-extractor-deferred)).
- **Pure administrative notices can land on the map.** If an admin notice happens to mention a building (e.g. an inquiry-desk address), the current rule maps it anyway.
- **Multiple events in the same building collapse to one pin.** No marker clustering/offset yet.
- **Accuracy is not yet rigorously measured.** The 122 tests are regression checks, not an accuracy score. A labeled evaluation set and scoring harness are being built — see [docs/EVALUATION.md](./docs/EVALUATION.md).

---

## 5. Architecture

```text
Input: pasted text · a link · a scheduled crawl
        │
        ▼
  Crawler                 core/crawler.py
        │                   crawl_public_boards()  — KAIST public API, no login
        │                   crawl_portal_seminars() — SSO + Selenium, seminar calendar
        │                   fetch_notice_text(url)  — single-page fetch for POST /analyze
        ▼
  Entity extractor        core/extractor.py  (EXTRACTOR_MODE switch)
        │                   extractor_regex.py  — regex, in use now
        │                   extractor_claude.py — Claude structured output, wired, disabled
        ▼
  Building Dictionary     maps/kaist/buildings.json + building_aliases.json
        ▼
  Geocoder               core/geocoder.py  (entrance-node priority, centroid fallback)
        ▼
  TTL marker store       core/db.py + core/ttl_manager.py  (SQLAlchemy; SQLite → Postgres via DATABASE_URL)
        ▼
  Backend API            api/main.py  (FastAPI)
        ▼
  Frontend               frontend/  (React + Vite + Kakao Maps SDK)
```

The `Event` model in `core/schema.py` is the contract between every stage — both extractors return it, the geocoder fills its coordinate fields, the store persists it, the API serializes it. Implementation detail for each stage is in [docs/IMPLEMENTATION.md](./docs/IMPLEMENTATION.md).

### Tech stack

| Layer | Technology |
| --- | --- |
| Core | Python 3.11+ |
| Backend | FastAPI + Uvicorn — `GET /markers`, `GET /markers/search`, `POST /analyze`, `PATCH /markers/{id}` |
| Extraction | Regex (`core/extractor_regex.py`); Claude API (interface-ready, disabled) |
| Crawling | Requests, BeautifulSoup, Selenium |
| Storage | SQLAlchemy + SQLite, swappable to PostgreSQL via `DATABASE_URL` |
| Map | Kakao Maps API |
| Frontend | React + Vite |

---

## 6. Getting started

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv venv
venv\Scripts\activate            # Windows; source venv/bin/activate on macOS/Linux
pip install -r requirements.txt
cp .env.example .env             # fill in Kakao keys; leave EXTRACTOR_MODE=regex
```

| Item | Requirement |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.11+ |
| Node.js | 18+ |
| API keys | Kakao Maps (JS + REST). Anthropic is deferred — see [§7](#7-the-llm-extractor-deferred). |

```bash
uvicorn api.main:app --reload                # backend — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev    # frontend — http://localhost:5173
python -m scripts.ingest_public_boards       # notices prefetch (no login)
python -m scripts.ingest_seminars            # seminar prefetch (manual SSO 2FA)
python -m scripts.debug_db                   # inspect markers.db before TTL filtering
pytest tests/ -v                             # 122 regression tests (DB-isolated)
```

A fresh clone starts with an empty marker store — that's expected. Run one of the `ingest_*` scripts (or `POST /analyze`) to populate it.

The frontend needs `VITE_KAKAO_JS_KEY` in `frontend/.env`, and in the Kakao Developers console you must (1) issue a JS key, (2) enable the Kakao Map product, and (3) register `http://localhost:5173` as a Web platform origin. Missing any one of these blocks the map from rendering.

Project layout: see [docs/IMPLEMENTATION.md §2](./docs/IMPLEMENTATION.md).

---

## 7. The LLM extractor (deferred)

`EXTRACTOR_MODE=regex` is fixed for now. A billing/payment setup issue is still blocking the Anthropic API key; it is expected to resolve soon. `core/extractor_claude.py` already implements the same `extract_events(text) -> list[Event]` contract, so the switch is one line in `.env` once the key is available. The regex path is a deliberate stand-in, not the design target — the extraction-accuracy work (§8) assumes the Claude path will do better on titles and on telling a real venue from an incidental address.

---

## 8. Roadmap

Year-long course project. The Aug 2026 sprint delivered a complete local demo; fall semester is field validation and generalization.

| Phase | Period | Deliverables | Status |
| --- | --- | --- | --- |
| **1 · Foundation** | Apr – Aug 2026 | Regex pipeline, building dictionary, geocoder, TTL store, FastAPI backend | 🟢 Complete |
| **2 · Integration** | Aug 2026 | React + Kakao Maps frontend, marker detail/search, E2E validation, pytest suite | 🟢 Complete |
| **3 · Field validation** | Sep – Oct 2026 | First deployment; real-use validation at two campus events with a qualitative survey; extraction-accuracy measurement + revised targets ([docs/EVALUATION.md](./docs/EVALUATION.md)); Claude extractor once unblocked; pin-overlap handling; crowd verification (confirm/flag), congestion self-report, and lost-and-found pilot | 🟡 In progress |
| **4 · Generalization** | Nov – Dec 2026 | Fixed-vs-dynamic layer model, personalization, second environment experiment, generalized-engine docs, community-layer config abstraction (`IDENTITY_MODE`) | ⚪ Planned |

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
| v0.3.0 (in progress) | Fall 2026 | First deployment, field validation, extraction-accuracy measurement |
