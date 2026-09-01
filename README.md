# Map-It

> **A Dynamic Mapping Engine for Transforming Unstructured Text into Spatial Insights**

[![Python](https://img.shields.io/badge/Python-3.11+-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Local%20demo%20feature--complete-brightgreen.svg)](https://github.com/recogin/Map-It)

> 📸 *Local demo is feature-complete (map, search, marker detail, TTL) — Day 10 polish and semester handoff docs are done, plus a pytest regression suite and Building Dictionary coverage pass added before fall semester started.*

---

## 1. Project Overview

**Map-It** is a **Spatial-Textual Mapping Engine** that bridges the gap between scattered textual information and its physical geographical context. Given any unstructured data source—social media posts, official institutional announcements, or arbitrary web links—Map-It automatically extracts spatial and temporal entities and renders them as real-time, interactive layers on a digital map.

Map-It is built as a **domain-agnostic engine**. Any complex physical environment that suffers from information fragmentation—university campuses, corporate parks, festival grounds, urban districts—can be plugged in without modifying the core pipeline. The engine is initially validated on a **KAIST campus deployment** as the first concrete proof-of-concept, with campus mapping serving as the primary MVP target.

### Target Users

* **MVP (Campus):** Students and staff navigating complex campus environments who find existing map services insufficient for real-time event and facility information.
* **Long-term:** Operators and developers of any location-dense environment needing to surface textual information spatially.

---

## 2. Problem Statement

In hyper-local environments like university campuses, essential information remains trapped in a state of **spatial-textual fragmentation**:

* **Information Disconnection:**
  > *Validated through a survey of 41 KAIST students and staff: 97.5% reported they would use a location-aware campus map, and the top pain points were ambiguous building-level location data and the need to switch between announcement platforms and map applications.*

  Crucial updates (e.g., club events, academic seminars, facility maintenance) are distributed as raw text on platforms like Instagram or community notice boards. Users must manually parse this text and cross-reference a separate map application to find the physical location.

* **Static Map Limitations:** Commercial map services (Google, Kakao, Naver) excel at displaying permanent structures but cannot reflect the "living" pulse of a location—temporary events, pop-up booths, or sudden construction zones.

* **High Cognitive Load:** A single piece of location-aware information requires a multi-step user journey:

  ```text
  Read post → Identify location → Search on map → Navigate
  ```

  This leads to significant inefficiency in movement and time management.

* **Generalization Gap:** No existing tool treats this as a *pipeline problem* solvable across domains. Solutions are either too manual or too environment-specific.

---

## 3. Core Solution & Innovation

Map-It transforms "textual noise" into actionable "spatial signals" through the following core innovations:

* **Unstructured-to-Spatial Pipeline:** Users submit raw text (or, where the source supports it, a URL). The engine automatically extracts temporal and spatial entities (date, time, building, room) and generates dynamic map markers.

* **Building Dictionary + Geocoding:** Building codes/names resolve to GPS coordinates via a maintained KAIST building reference (OSM-derived, with a manual alias override table for names the automated fetch misses).

* **Time-To-Live (TTL) Markers:** Markers automatically expire once an event's scheduled time has passed, keeping the map current without manual moderation. Multi-day events stay active for their full date range.

* **Generalized Framework:** The campus deployment is the first instantiation, not the product boundary. The engine is designed so that a new environment (a different university, a corporate campus, a festival site) can be onboarded by swapping the geocoding reference layer and crawler targets—core pipeline logic remains untouched.

### 3.1 System Architecture (current)

```text
Input (pasted text, or URL for sources that support it)
        │
        ▼
  Crawler                    ← core/crawler.py
        │                      - crawl_public_boards(): KAIST public API, no login
        │                      - login_and_get_driver() + crawl_portal_seminars():
        │                        SSO + Selenium, for the seminar/event calendar
        │                      - fetch_notice_text(url): single-page fetch for POST /analyze
        ▼
  Entity Extractor            ← core/extractor.py (mode switch)
        │                      - extractor_regex.py: regex-based, in use this sprint
        │                      - extractor_claude.py: Claude structured output,
        │                        wired but disabled until ANTHROPIC_API_KEY is available
        ▼
  Building Dictionary          ← maps/kaist/buildings.json + building_aliases.json
        │
        ▼
  Geocoder                     ← core/geocoder.py (entrance node priority, centroid fallback)
        │
        ▼
  TTL Marker Store             ← core/db.py + core/ttl_manager.py (SQLAlchemy/SQLite)
        │
        ▼
  Backend API                  ← api/main.py (FastAPI)
        │
        ▼
  Frontend                     ← frontend/ (React + Vite), Kakao Maps SDK
                                  - map with prefetched markers, search, marker
                                    detail sheet, "add notice" text/URL input
```

> Note on the LLM extractor: a billing/payment setup issue is still blocking the Anthropic API key, so `EXTRACTOR_MODE=regex` is fixed for this sprint. `extractor_claude.py` exists and matches the same interface so it's a one-line `.env` switch once the API key is available. See `CLAUDE.md` for details.
>
> **Known regex ceiling — event titles:** the regex extractor takes the title verbatim from the source text (first substantive line, or an explicit "Event Title:" label if present), so it can't rewrite, summarize, or clean up a title the way an LLM would. It's been hardened against concrete failure cases found in testing (arbitrary line length, English date formats, notices that lead with a "◎ WEBSITE:" line instead of the title), but titles from genuinely irregular formats can still come through awkwardly. This is expected to need the Claude extractor to actually solve well — see `docs/PROJECT_LOG.md` Day 9 and the "다음 학기 할 일" list.

---

## 4. Tech Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Core Language | Python 3.11+ | Backend logic, pipeline |
| Backend API | FastAPI + Uvicorn | `GET /markers`, `GET /markers/search`, `POST /analyze` |
| Entity Extraction | Regex (`core/extractor_regex.py`), Claude API (interface-ready, disabled) | Date/time/building/room extraction |
| Web Crawling | Requests, BeautifulSoup, Selenium | Public board API + SSO-gated seminar calendar |
| Data / Storage | SQLAlchemy + SQLite (swappable via `DATABASE_URL`) | Marker store with TTL expiry |
| Mapping | Kakao Map API | Spatial rendering, custom markers |
| Frontend | React + Vite | Map screen, marker detail sheet, search, text/URL input |
| Version Control | Git / GitHub | Source management |

---

## 5. Requirements

### 5.1 Functional Requirements

* **Text-to-Spatial Conversion:** Accurately extract geographical entities from unstructured input and resolve them to GPS coordinates within the target environment.
* **Layer Management:** Users can filter information by category via an On/Off toggle interface.
* **Source Validation:** Prioritize data from official domains (`.ac.kr`, `.gov`) to ensure reliability. Flag or downrank unverified sources.
* **Dynamic Update (TTL):** Automatically archive markers once the event's Time-to-Live has expired.
* **Multi-Environment Support:** Switching the target environment (e.g., KAIST → another campus) requires only configuration changes, not code changes.
* **Room-Level Detail in Markers:** Building-level GPS coordinates are
  supplemented with room and floor information (e.g., "#1501", "4층 1433호")
  rendered as structured text in the marker popup.
* **Multi-day Event Handling:** Events spanning multiple days are captured
  with explicit date_start and date_end fields; markers remain active
  throughout the entire event period.
* **Building Name Resolution:** When building codes are absent from source
  text, a maintained name-to-code dictionary (e.g., "KI빌딩" → "E4")
  resolves aliases before geocoding.

### 5.2 Non-functional Requirements

* **Latency:** End-to-end pipeline (input → marker rendered) completes within 2 seconds.
* **Scalability:** Core engine supports addition of new environments without architectural changes.
* **Usability:** One-click experience from text/link input to map visualization—zero GIS knowledge required from the user.

### 5.3 Success Metrics (MVP)

| Metric | Target |
| --- | --- |
| Building code extraction accuracy | ≥ 90% |
| Room / floor detail extraction accuracy | ≥ 85% |
| Multi-day event date range accuracy | ≥ 95% |
| End-to-end latency (input → marker render) | < 2s |
| Supported layer categories at MVP launch | ≥ 3 (Events, Construction, Notices) |
| Environments supported at MVP launch | 1 (KAIST campus) |

---

## 6. Project Roadmap & Milestones

This is a year-long school project course, not a two-week build. The current sprint (Aug 2026, 10 weekdays × 4h) targets a **complete local demo**, not a live deployment — real deployment is planned for after fall-semester midterms. See `docs/PROJECT_LOG.md` for the day-by-day log.

| Phase | Period | Deliverables | Status |
| --- | --- | --- | --- |
| **Phase 1: Foundation** | Apr – Aug 2026 | Repo setup, regex extraction pipeline, building dictionary, geocoder, TTL marker store, FastAPI backend | 🟢 Complete (Day 1–5) |
| **Phase 2: Integration** | Aug 2026 | Frontend (React + Vite + Kakao Maps), marker detail/search UI, E2E test with real KAIST notices, TTL/multi-day validation | 🟢 Complete (Day 6–9) — Day 10 docs/handoff + pre-semester pytest suite/Building Dictionary coverage all done |
| **Phase 3: Validation** | Sep – Oct 2026 | Live deployment after fall midterms; user feedback on event accuracy & congestion mapping | ⚪ Planned |
| **Phase 4: Generalization** | Nov – Dec 2026 | Refine NLP for edge cases (incl. Claude API extractor once available); publish generalized engine documentation | ⚪ Planned |

---

## 7. Getting Started

```bash
git clone https://github.com/recogin/Map-It.git
cd Map-It
python -m venv venv
venv\Scripts\activate          # Windows; use `source venv/bin/activate` on macOS/Linux
pip install -r requirements.txt
cp .env.example .env           # fill in Kakao keys; leave EXTRACTOR_MODE=regex
```

### 7.1 Development Environment

| Item | Version / Spec |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.11+ |
| Node.js | 18+ (frontend build) |
| Required API Keys | Kakao Map API (JS + REST). Anthropic API is deferred — see `CLAUDE.md`. |

### 7.2 Running it

```bash
uvicorn api.main:app --reload        # backend — http://127.0.0.1:8000/docs
cd frontend && npm install && npm run dev   # frontend — http://localhost:5173
python -m scripts.ingest_seminars    # seminar prefetch (needs manual SSO 2FA approval)
python -m scripts.ingest_public_boards  # notices/announcements prefetch (no login needed)
python -m scripts.debug_db           # inspect markers.db before TTL filtering
```

### 7.3 Project Structure

```text
Map-It/
├── core/
│   ├── crawler.py          # public board API + SSO seminar crawler + single-URL fetch
│   ├── extractor.py         # EXTRACTOR_MODE switch (regex | claude)
│   ├── extractor_regex.py   # regex-based entity extraction (in use)
│   ├── extractor_claude.py  # Claude structured-output extraction (interface-ready, disabled)
│   ├── regex_utils.py       # date/time/building-code/room regex helpers
│   ├── geocoder.py          # building_code → GPS (entrance priority, centroid fallback)
│   ├── db.py                # SQLAlchemy models
│   ├── ttl_manager.py       # save_event() upsert, get_active_markers() TTL filter
│   └── schema.py            # Event / EventList Pydantic models
├── api/
│   └── main.py               # FastAPI: GET /markers, GET /markers/search, POST /analyze
├── scripts/
│   ├── ingest_seminars.py     # SSO login → crawl (optional target-week) → synthesize text → extract → save
│   ├── ingest_public_boards.py # public board crawl (no login) → extract → save
│   └── debug_db.py            # raw markers.db inspection (pre-TTL-filter)
├── maps/kaist/
│   ├── buildings.json        # generated building reference (OSM Overpass) — don't hand-edit
│   ├── building_aliases.json # manual alias overrides — the actual source of truth for aliases
│   └── config.yaml
├── frontend/                 # React + Vite app (Kakao Maps SDK)
│   └── src/
│       ├── components/
│       │   ├── MapView.jsx          # S3 — map, prefetched markers, empty/error states
│       │   ├── MarkerDetailSheet.jsx # S5 — marker detail bottom sheet
│       │   ├── SearchPanel.jsx       # S4 — search bar + results
│       │   └── InputScreen.jsx       # S1 — text/URL notice input, manual location fix
│       ├── api.js            # backend client
│       └── eventFormat.js    # shared date/location/directions-link formatting
├── archive/legacy/           # pre-Day-1 experiments, superseded by core/ — reference only
├── docs/PROJECT_LOG.md        # day-by-day history and design decisions
├── requirements.txt
└── README.md
```

---

## 8. Developer

| | |
| --- | --- |
| **Developer** | Inji Jung |
| **Affiliation** | KAIST |
| **GitHub** | [@recogin](https://github.com/recogin) |
| **Email** | <dlszing13@kaist.ac.kr> |

---

## 9. Bug Reports

If you encounter a bug, please open an [Issue](../../issues) with the following details:

* Input used (URL or raw text)
* Expected behavior vs. actual behavior
* Error message or screenshot
* Environment (OS, Python version)

---

## 10. References

* [Kakao Map API Documentation](https://apis.map.kakao.com)
* [Anthropic Claude API Documentation](https://docs.anthropic.com)
* [BeautifulSoup Documentation](https://www.crummy.com/software/BeautifulSoup/bs4/doc)

---

## 11. Version History

| Version | Date | Notes |
| --- | --- | --- |
| v0.1.0 | Aug 2026 | Regex-based pipeline: crawler + extractor + geocoder + TTL store + FastAPI backend (Day 1–5, KAIST) |
| v0.2.0 | Aug 2026 | React + Kakao Maps frontend, marker detail/search UI, E2E validation with real notices, TTL/multi-day verification (Day 6–9) |
| v0.2.1 | Aug 2026 | Local demo polish + semester handoff docs (Day 10) + pytest suite/Building Dictionary coverage (pre-semester) |
| v1.0.0 (planned) | after Fall 2026 midterms | Live deployment |

---

## 12. Contributing

Solo project — contributions and feedback welcome via [Issues](../../issues).
If you're interested in adapting Map-It for a different campus or environment, feel free to open a discussion.

---

## 13. License

[MIT License](./LICENSE)
