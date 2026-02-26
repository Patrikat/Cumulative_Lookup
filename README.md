# PlanSearch — EIA Cumulative Impact Tool

> A browser-based tool for EIA consultants to identify and assess cumulative planning applications around a proposed development site.

**Live demo:** `https://YOUR-GITHUB-USERNAME.github.io/plansearch`

---

## Architecture

```
GitHub Pages (docs/index.html)
        ↕  fetch()
Cloudflare Worker (worker/index.js)
        ↕  server-side HTTP (no CORS restriction)
   ├── planit.org.uk          — 400k+ planning applications, England-wide
   └── planning.data.gov.uk   — Constraint layers (conservation areas, flood zones, etc.)
```

**Why a Worker?** Every UK planning API blocks cross-origin browser requests (no CORS headers). A Cloudflare Worker runs your fetch server-side, adds CORS headers to the response, and passes data back to the browser. It's free up to 100,000 requests/day.

---

## Setup — 15 minutes total

### Step 1 — Fork & clone this repo

```bash
git clone https://github.com/YOUR-USERNAME/plansearch.git
cd plansearch
```

### Step 2 — Deploy the Cloudflare Worker

1. Create a free account at [cloudflare.com](https://cloudflare.com)
2. Install Wrangler (Cloudflare's CLI):
   ```bash
   npm install
   npx wrangler login
   ```
3. Deploy:
   ```bash
   npm run deploy:worker
   ```
4. Note your Worker URL — it will look like:
   `https://plansearch-worker.YOUR-SUBDOMAIN.workers.dev`

### Step 3 — Update the frontend with your Worker URL

Open `docs/index.html` and find this line near the top of the `<script>` block:

```javascript
const WORKER_URL = 'https://plansearch-worker.YOUR-SUBDOMAIN.workers.dev';
```

Replace with your actual Worker URL. Commit and push.

### Step 4 — Enable GitHub Pages

1. Go to your repo → **Settings** → **Pages**
2. Set Source to **Deploy from a branch**
3. Set Branch to **main**, folder to **/docs**
4. Click Save

Your app will be live at `https://YOUR-USERNAME.github.io/plansearch` within ~60 seconds.

---

## Local Development

To run the Worker locally:
```bash
npm run dev:worker
# Worker available at http://localhost:8787
```

Then set in `docs/index.html`:
```javascript
const WORKER_URL = 'http://localhost:8787';
```

Open `docs/index.html` directly in your browser (or serve with `npx serve docs`).

---

## How to Use

1. **Draw** your proposed site boundary polygon on the map, or **upload** a GeoJSON/KML file
2. Set a **buffer radius** (default 500m — adjust for your study area)
3. Click **Search Applications**
4. Results appear in the sidebar, colour-coded by EIA classification:
   - 🔴 **EIA** — confirmed (explicit in application type or description)
   - 🟡 **EIA Likely** — major/outline application or large-scale development
   - 🔵 **EIA Possible** — description contains Schedule 1/2 development keywords
   - ⚫ **Non-EIA** — minor/householder applications
5. Use **filter chips** to isolate EIA applications, and **text search** by reference, description, or postcode
6. Toggle **constraint layers** to overlay conservation areas, flood zones, ancient woodland etc.
7. Click any application card or map marker to see full details

---

## Data Sources

| Source | Coverage | Notes |
|--------|----------|-------|
| [planit.org.uk](https://www.planit.org.uk) | England (400k+ apps) | Scraped from LPA portals. Free API, rate-limited. |
| [planning.data.gov.uk](https://www.planning.data.gov.uk) | England | Constraint layers only (DLUHC). Real polygon geometry. |

### EIA Classification Logic

The tool classifies applications into four tiers based on available data fields:

| Tier | Criteria |
|------|----------|
| **EIA (confirmed)** | `app_type` contains 'eia', 'screening', 'scoping', 'development-consent'; OR description contains 'environmental statement', 'non-technical summary', 'screening opinion' |
| **EIA Likely** | `app_type` is 'major' or 'outline'; OR `app_size` is 'Large' or 'Major' |
| **EIA Possible** | Description contains Schedule 1/2 keywords: wind/solar farm, quarry, waste management, logistics hub, motorway, marina, 50+ dwellings, etc. |
| **Non-EIA** | None of the above |

> **Limitation:** planit.org.uk does not carry a formal EIA flag. Classification relies on description text and application type, which may miss some EIA applications and flag false positives. Always verify against the LPA portal.

### Coverage Gaps

- planit.org.uk scrapes LPA portals but some LPAs are scraped less frequently or not at all
- Nationally Significant Infrastructure Projects (NSIPs) determined by the Planning Inspectorate are not included — check [PINS](https://infrastructure.planninginspectorate.gov.uk/) separately
- The constraint layers cover England only

---

## Roadmap

- [ ] Export results to CSV / PDF EIA screening report
- [ ] Date range filter
- [ ] NSIP / Development Consent Order layer
- [ ] Local plan policy area overlay
- [ ] Cumulative significance matrix
- [ ] London Planning Datahub integration (if CORS becomes available)
- [ ] Share search as URL with embedded polygon

---

## Contributing

PRs welcome. Key files:

- `worker/index.js` — Cloudflare Worker (API proxy + caching)
- `docs/index.html` — Single-file frontend (Leaflet + Turf.js)
- `wrangler.toml` — Worker deployment config
