# Map-It

> **A Dynamic Mapping Engine for Transforming Unstructured Text into Spatial Insights**

[![Python](https://img.shields.io/badge/Python-3.11+-blue.svg)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-MVP%20In%20Progress-orange.svg)](https://github.com/Cogy-flow/Map-It)

> 📸 *Demo coming soon — MVP under active development.*

---

## 1. Project Overview

**Map-It** is a **Spatial-Textual Mapping Engine** that bridges the gap between scattered textual information and its physical geographical context. Given any unstructured data source-social media posts, official institutional announcements, or arbitrary web links- Map-It automatically extracts spatial and temporal entiites and renders them as real-time, interactive layers on a digital map.

Map-It is built as a **domain-agnostic engine**. Any complex physical environment that suffers from information fragmentation—university campuses, corporate parks, festival grounds, urban districts—can be plugged in without modifying the core pipeline. The engine is initially validated on a **KAIST campus deployment** as the first concrete proof-of-concept, with campus mapping serving as the primary MVP target.

### Target Users

* **MVP (Campus):** Students and staff navigating complex campus environments who find existing map services insufficient for real-time event and facility information.
* **Long-term:** Operators and developers of any location-dense environment needing to surface textual information spatially.

---

## 2. Problem Statement

In hyper-local environments like university campuses, essential information remains trapped in a state of **spatial-textual fragmentation**:

* **Information Disconnection:**  
  > *"Validated through a survey of 41 KAIST students and staff: 97.5% reported they would use a location-aware campus map, and the top pain points were ambiguous building-level location data and the need to switch between announcement platforms and map applications."*

  Crucial updates (e.g., club events, academic seminars, facility maintenance) are distributed as raw text on platforms like Instagram or community notice boards. Users must manually parse this text and cross-reference a separate map application to find the physical location.

* **Static Map Limitations:** Commercial map services (Google, Kakao, Naver) excel at displaying permanent structures but cannot reflect the "living" pulse of a location-temporary events, pop-up booths, or sudden construction zones.

* **High Cognitive Load:** A single piece of location-aware information requires a multi-step user journey:

  ```text
  Read post → Identify location → Search on map → Navigate
  ```

  This leads to significant inefficiency in movement and time management.

* **Generalization Gap:** No existing tool treats this as a *pipeline problem* solvable across domains. Solutions are either too manual or too environment-specific.

---

## 3. Core Solution & Innovation

Map-It transforms "textual noise" into actionable "spatial signals" through the following core innovations:

* **Unstructured-to-Spatial Pipeline:** Users submit a URL or raw text block. The engine automatically extracts temporal and spatial entities (date, time, building number) and generates dynamic map markers.

* **Context-Aware Geocoding:** The system identifies the relevant geographical boundaries and base map by analyzing the source domain or metadata of the provided input-no manual configuration required per query.

* **Customizable Dynamic Layers:** Information is organized into toggleable categories (e.g., Club Activities, Academic Notices, Construction & Road Closures), letting users build a personalized, clutter-free spatial view—analogous to managing multiple Google Calendars.

* **Time-To-Live (TTL) Markers:** Markers automatically expire and are archived once an event's scheduled time has passed, keeping the map current without manual moderation.

* **Generalized Framework:** The campus deployment is the first instantiation, not the product boundary. The engine is designed so that a new environment (a different university, a corporate campus, a festival site) can be onboarded by swapping the geocoding reference layer and crawler targets—core NLP and rendering logic remain untouched.

### 3.1 System Architecture

```text
Input (URL / Raw Text)
        │
        ▼
  Crawler / Parser          ← BeautifulSoup / Selenium
        │
        ▼
  LLM Entity Extractor      ← Claude (Date, Time, Location, Room)
        │
        ▼
  Building Dictionary       ← Name/alias → building code fallback
        │
        ▼
  Context-Aware Geocoder    ← Kakao Map API + KAIST building DB
        │
        ▼
  Map Layer Renderer        ← Kakao Map API
        │
        ▼
  Interactive Frontend      ← React / Vue (layer toggles, TTL management)
```

> 🗺️ *Architecture diagram (visual) will be added post-MVP.*

---

## 4. Tech Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Core Language | Python 3.11+ | Backend logic, NLP pipeline |
| LLM | GPT-4o / Claude | Entity extraction (Date, Time, Location) |
| Web Crawling | BeautifulSoup, Selenium | Scraping institutional portals & SNS |
| Mapping | Kakao Map API | Spatial rendering, custom markers |
| Frontend | React / Vue (JavaScript) | Layer toggling, real-time UI |
| CI/CD | GitHub Actions | Automated data refresh pipeline |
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
* **Usability:** One-click experience from link input to map visualization—zero GIS knowledge required from the user.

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

9-month development cycle targeting real-world campus validation, with generalization as the exit milestone.

| Phase | Period | Deliverables | Status |
| --- | --- | --- | --- |
| **Phase 1: Foundation** | Apr – May | Repo setup, architecture spec, MVP parsing module (text → marker) | 🟡 In Progress |
| **Phase 2: Integration** | Jun – Aug | Automated crawlers (portal + SNS), layer toggle UI, UX polish | ⚪ Planned |
| **Phase 3: Validation** | Sep – Oct | Live prototype at KAIST Fall Festival; user feedback on event accuracy & congestion mapping | ⚪ Planned |
| **Phase 4: Generalization** | Nov – Dec | Refine NLP for edge cases; publish generalized engine documentation; portfolio release | ⚪ Planned |

---

## 7. Getting Started

> ⚠️ MVP under active development. Installation guide will be available after Phase 1.

```bash
# Planned setup (post-Phase 1)
git clone https://github.com/your-handle/map-it.git
cd map-it
pip install -r requirements.txt
```

### 7.1 Development Environment

| Item | Version / Spec |
| --- | --- |
| OS | Windows 10+ / macOS / Linux (Ubuntu 22.04+) |
| Python | 3.11+ |
| Node.js | 18+ (frontend build) |
| Required API Keys | Kakao Map API, Anthropic API (Claude) |

### 7.2 Usage

> ⚠️ To be updated after MVP completion. The flow below reflects the intended design.

#### Basic usage — URL input

```bash
python main.py --input "https://kaist.ac.kr/notice/12345"
```

#### Direct text input

```bash
python main.py --text "Club fair on October 5th at 2PM, E11 1st floor lobby."
```

#### Expected output

* Extracted entities: `{ date: "2025-10-05", time: "14:00", location: "E11" }`
* A map marker is automatically generated at the resolved coordinates and rendered in the browser.

### 7.3 Project Structure

> Directory structure below reflects the expected state after Phase 1.

```text
map-it/
├── core/
│   ├── crawler.py          # URL crawling and text extraction
│   ├── extractor.py        # LLM-based entity extraction
│   ├── geocoder.py         # Entity → GPS coordinate resolution
│   └── ttl_manager.py      # Marker expiration management
├── maps/
│   └── kaist/
│       ├── buildings.json  # KAIST building coordinate reference data
│       └── config.yaml     # Environment-specific configuration
├── frontend/               # Map rendering UI (React/Vue)
├── tests/
├── .github/workflows/      # GitHub Actions CI/CD
├── requirements.txt
└── README.md
```

---

## 8. Developer

| | |
| --- | --- |
| **Developer** | Inji Jung |
| **Affiliation** | KAIST |
| **GitHub** | [@cogy-flow](https://github.com/cogy-flow) |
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
* [OpenAI API Documentation](https://platform.openai.com/docs)
* [Anthropic Claude API Documentation](https://docs.anthropic.com)
* [BeautifulSoup Documentation](https://www.crummy.com/software/BeautifulSoup/bs4/doc)

---

## 11. Version History

| Version | Date | Notes |
| --- | --- | --- |
| v0.1.0 | May 2026 (planned) | MVP — portal crawler + LLM parsing + single marker generation (KAIST) |
| v0.2.0 | Aug 2026 (planned) | Auto crawler (SNS), layer toggle UI |
| v1.0.0 | Oct 2026 (planned) | Live deployment at KAIST Fall Festival |

---

## 12. Contributing

Solo project — contributions and feedback welcome via [Issues](../../issues).  
If you're interested in adapting Map-It for a different campus or environment, feel free to open a discussion.

---

## 13. License

[MIT License](./LICENSE)
