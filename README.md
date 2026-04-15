# Map-It
> **A Dynamic Mapping Engine for Transforming Unstructured Text into Spatial Insights**

## 1. Project Overview
**Map-It** is a specialized **Spatial-Textual Mapping Engine** designed to bridge the gap between scattered textual information and its physical geographical context. Rather than simply building a static map for a specific location, Map-It provides a generalized framework that parses unstructured data—such as social media posts, official institutional announcements, and web links—and projects them as real-time, interactive layers on a digital map.

## 2. Problem Statement (Pain Points)
In most hyper-local environments like university campuses, essential information remains trapped in a state of **spatial-textual fragmentation**:

* **Information Disconnection:** Crucial updates (e.g., club events, academic seminars, facility maintenance) are primarily shared as raw text on platforms like Instagram or community notice boards. Users must manually parse this text and switch to a separate map app to find the location.
* **Static Map Limitations:** Commercial map services (Google, Kakao, Naver) excel at displaying permanent structures but fail to reflect the "living" pulse of a location, such as temporary events, pop-up booths, or sudden construction zones.
* **High Cognitive Load:** Students and residents face a tedious multi-step process: reading a post $\rightarrow$ identifying a building/location $\rightarrow$ searching for it on a map $\rightarrow$ navigating. This leads to significant inefficiency in movement and time management.

## 3. Core Solution & Innovation
Map-It transforms "textual noise" into actionable "spatial signals" through the following core innovations:

* **Unstructured-to-Spatial Pipeline:** Users can input a URL or a block of text, and the engine automatically extracts temporal and spatial entities (date, time, building number) to generate dynamic map markers.
* **Context-Aware Geocoding:** The system intelligently identifies the relevant geographical boundaries and base maps by analyzing the source domain or metadata of the provided information.
* **Customizable Dynamic Layers:** Users can toggle specific categories (e.g., Club Activities, Academic Notices, Construction & Road Closures) on and off, creating a personalized, clutter-free navigation experience similar to managing multiple Google Calendars.
* **Generalized Framework:** While initially validated through a KAIST-specific implementation, Map-It is architected as a universal engine applicable to any complex ecosystem requiring real-time spatial visualization of textual data.

## 4. Tech Stack (Core Technologies)
To ensure scalability and robust data processing, Map-It utilizes the following technologies:

* **Language:** Python (for core data processing and backend logic)
* **Data Extraction & NLP:** * **LLM (GPT-4o/Claude):** For entity extraction (Date, Time, Location) from unstructured texts.
    * **BeautifulSoup/Selenium:** For automated crawling of official institutional portals and SNS.
* **GIS & Frontend:** * **Kakao Map / Mapbox API:** For rendering dynamic spatial layers and custom markers.
    * **JavaScript (React/Vue):** To manage real-time UI updates and layer toggling.
* **DevOps & Infrastructure:**
    * **GitHub Actions:** For CI/CD and automated data update pipelines.
    * **Git:** For version control and collaborative development.

## 5. Functional & Non-functional Requirements
Map-It is built upon rigorous system requirements to bridge the textual-spatial gap:

### 5.1 Functional Requirements
* **Text-to-Spatial Conversion:** The system must accurately extract geographical entities from unstructured input and map them to precise GPS coordinates.
* **Layer Management:** Users must be able to filter information by categories (e.g., Construction, Club Events) via an On/Off toggle interface.
* **Source Validation:** The engine should prioritize data from official domains (.ac.kr, .gov) to ensure information reliability.
* **Dynamic Update:** Automatically archive or remove markers once the event's "Time-to-Live" (TTL) has expired.

### 5.2 Non-functional Requirements
* **Latency:** Data parsing and map rendering should be completed within 2 seconds of user input.
* **Scalability:** The architecture must support the addition of new campus or local community maps without core logic modification.
* **Usability:** The interface should provide a seamless "one-click" experience from link input to map visualization.

## 6. Project Roadmap & Milestones
The project is scheduled for a 9-month development cycle, focused on real-world validation:

* **Phase 1: Foundation (April - May)**
    * Establish GitHub repository and project architecture.
    * Define core Functional/Non-functional requirements.
    * Develop the initial MVP for basic text-to-marker parsing.
* **Phase 2: Integration (June - August)**
    * Implement automated crawlers for official university portals and SNS.
    * Build the layer toggling system and enhance UI/UX.
* **Phase 3: Real-world Validation (September - October)**
    * **Field Test:** Launch a working prototype during the KAIST Fall Festival.
    * Collect user feedback on parking/traffic congestion and event mapping accuracy.
* **Phase 4: Optimization (November - December)**
    * Refine NLP algorithms based on edge-case data.
    * Finalize the "Generalized Engine" documentation and portfolio.