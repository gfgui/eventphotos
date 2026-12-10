# Load test results

Runs of `load-tests/guests.js`, newest first. How to run it is in "Load test", in the README. The raw reports of each run stay in `load-tests/.data/`, which git ignores, so the numbers worth keeping are copied here.

## 2026-11-23: the RNF03 load, one process or several

**Where:** the notebook of the runs below (Intel Core i5-12450HX, 12 threads, 16 GB of RAM, Windows 11), now with the app in its Docker image (Docker Desktop 28.3.2, a VM with 12 CPUs and 7.6 GiB). Postgres and Garage in Docker, k6 2.4.0 in Docker, everything on the same machine, without Wi-Fi.

**Version:** `v0.1.0` (commit `2197edc`). The runs with 2 and 4 processes added to it the multi-process server, committed later in `v0.2.0` (`3c2c00c`).

**Scenario:** the full RNF03 load: `GUESTS=150 UPLOADERS=30 PHOTOS=3 DURATION=5m`. 150 guests browse for 5 minutes, and 15 s in, 30 of them send 3 photos each, all at once: 90 JPEGs of 12 MP and 3.3 MB. Each run starts from a new seed, and each configuration ran 3 times. `docker stats` recorded the containers every 5 s.

### One process: the gallery missed its threshold

| Metric | Threshold | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- | --- |
| Gallery page, p95 | Under 2 s | 3.31 s | 2.59 s | 1.99 s |
| Thumbnail, p95 | Under 1 s | 3.23 s | 2.58 s | 1.88 s |
| `upload_duration`, p95 | Under 20 s | 10.4 s | 9.0 s | 7.2 s |
| Upload confirmed to published, p95 | — | 37.6 s | 27.2 s | 25.6 s |
| Photos published per minute | — | 101.9 | 107.2 | 115.4 |
| Failed requests | Under 1% | 0.31% | 0.38% | 0.54% |

The uploads passed, the browsing didn't. The app's container averaged 1.06 cores and the notebook peaked at 25% of its CPU: during the browsing, the app sat just above one core, the most one Node.js process can use for JavaScript.

With the same 90 uploads and 2 minutes of browsing, 50 guests got a gallery p95 of 155 ms and 100 guests of 361 ms. The limit of one process is between 100 and 150 guests browsing nonstop.

### Where the time went

- **One request at a time, server idle:** gallery 29 ms (48 photos, 126 KB of HTML), thumbnail 6.5 ms, `/api/health` 5.8 ms. No single request is slow.
- **Each kind alone, at the rates of 150 guests** (`load-tests/.data/split.js`, 138 photos in the gallery): 150 thumbnails per second took 70% of a core, with a p95 of 39 ms; 12 gallery pages per second took 45%, with a p95 of 52 ms. Together, more than 100%, and the p95 jumped to 623 ms.
- **CPU profile** (`--cpu-prof`, one minute of the same load): the time is spread over the database driver and Prisma (13%), the S3 client (13%) and request handling, with no hot spot to optimize.

So neither request is the problem: their sum is more than one process can serve.

### Several processes

`docker/cluster.cjs` now starts `APP_PROCESSES` copies of the server on the same port, each with its own photo worker. The same load:

| Metric | 1 process (median) | 2 processes (median) | 4 processes (median) |
| --- | --- | --- | --- |
| Gallery page, p95 | 2.59 s | 0.55 s | 0.58 s |
| Gallery page, p95, worst run | 3.31 s | 2.55 s | 0.82 s |
| Thumbnail, p95 | 2.58 s | 0.36 s | 0.32 s |
| `upload_duration`, p95 | 9.0 s | 4.8 s | 4.7 s |
| Upload confirmed to published, p95 | 27.2 s | 13.0 s | 12.2 s |
| Photos published per minute | 107.2 | 189.5 | 171.2 |
| Requests per second | 163 | 201 | 205 |
| Failed requests | 0.38% | 0.34% | 0.39% |

Every threshold passed in the 3 runs with 4 processes. With 2, the second run missed the gallery and thumbnail thresholds: another project's containers started on the notebook during it, one of them taking up to 2.1 cores. Two processes already averaged about 1.7 of the 2.2 cores they can use, so any competition pushes them over; 4 averaged 2.7 to 2.9 cores of the 4.4 they can use, leaving room. That's why `APP_PROCESSES` defaults to `auto`: half the logical cores, up to 4.

| With 4 processes | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| App, Postgres and Garage, CPU average | 3.7 cores | 3.7 cores | 3.4 cores |
| App, Postgres and Garage, CPU peak | 8.0 cores (67%) | 7.9 cores | 8.0 cores |
| App, Postgres and Garage, memory peak | 3.1 GiB | 3.2 GiB | 3.2 GiB |

The peaks are the burst of uploads, with 4 photos processed at once; each one takes longer (1.1 s at the median instead of 0.5 s), but the queue empties faster. The app's memory stays at about 1.7 GiB at rest after the first load, since each process keeps what it reserved.

The failed requests are still all `dial: i/o timeout` from k6 in Docker Desktop, which also fails k6's own `checks` threshold (over 99%) in every run: up to 3 of the 90 uploads per run never started.

### Not measured yet

- A notebook with fewer cores, where `auto` starts 2 processes, and a Raspberry Pi.
- k6 installed on another computer, through the party's Wi-Fi.

## 2026-11-16: simultaneous likes

**Where:** the same notebook and setup as the run below. App with `npm start`, k6 2.4.0 in Docker, `npm run load:likes` with its defaults.

**Scenario:** 100 guests on the same photo at the same time, the worst case for its total. Each one likes it, taps again, takes the like back and likes it again, 5 rounds: 2,000 like requests.

| Metric | Result |
| --- | --- |
| Like requests | 2,000 in 13.5 s (147 per second) |
| Failed requests | 0 |
| Like, median | 643 ms |
| Like, p95 | 849 ms |
| Like, max | 1.17 s |
| The photo's total (`npm run load:likes-report`) | 100, the same as its rows in `likes` |

Every threshold passed, and the total stayed right: no like was counted twice or lost. The times are high because every request updates the same row, so the database serializes them; likes spread over many photos wait less. The p95 is close to the 1 s threshold, so it is worth measuring again on the target hardware (RNF05).

## 2026-11-13: the worker's polling interval

**Where:** development notebook, Intel Core i5-12450HX (8 cores, 12 threads), 16 GB of RAM, Windows 11. App with `npm start`, Postgres and Garage in Docker Desktop 28.3.2, k6 2.4.0 in Docker. Everything on the same machine, without Wi-Fi.

**What changed:** after each job, pg-boss waits for its next poll before fetching another photo. At the default interval, 2 s, the queue could never pass 30 photos a minute, whatever the CPU. The worker now polls every 0.5 s, pg-boss's minimum (`src/lib/media-worker.ts`).

Two scenarios, each run before and after the change:

- **Light:** the defaults. 20 guests browsing and 5 sending 2 photos each, 10 in total.
- **Peak:** the uploads of RNF03. 20 guests browsing and 30 sending 1 photo each, all at once.

Each photo is a 12-megapixel JPEG of 3.3 MB.

### The worker's queue (`npm run load:report`)

| Metric | Light, before | Light, after | Peak, before | Peak, after |
| --- | --- | --- | --- | --- |
| Waiting in the queue, p50 | 8.5 s | 1.9 s | 26.2 s | 5.1 s |
| Waiting in the queue, p95 | 15.1 s | 3.0 s | 54.0 s | 11.3 s |
| Processing one photo, p50 | 0.7 s | 0.6 s | 0.4 s | 0.5 s |
| Upload confirmed to published, p95 | 15.8 s | 3.6 s | 54.4 s | 11.8 s |
| Upload confirmed to published, max | 15.8 s | 3.6 s | 56.3 s | 12.4 s |
| Photos published per minute | 30.6 | 90.0 | 30.4 | 119.7 |

Before, the queue published one photo every 2 s, while processing took under a second. After, it is limited by the CPU: about half a second per photo. In the light scenario, the 90 photos a minute are the pace at which photos arrived, not the worker's limit.

### Requests (k6)

| Metric | Light, before | Light, after | Peak, before | Peak, after |
| --- | --- | --- | --- | --- |
| Requests | 3,025 | 2,875 | 3,218 | 3,175 |
| Failed requests | 0 | 2 (0.07%) | 0 | 3 (0.09%) |
| Gallery page, p95 | 235 ms | 132 ms | 338 ms | 199 ms |
| Thumbnail, p95 | 173 ms | 91 ms | 183 ms | 131 ms |
| Upload of a photo (`upload_duration`), p95 | 2.3 s | 0.8 s | 5.6 s | 3.8 s |

Every threshold passed in all four runs. The polling doesn't touch these requests, so their differences between runs are noise. The failed requests are all `dial: i/o timeout`: k6, in Docker, couldn't open a connection to the notebook. See the limitations of the load test in the README.

### Not measured yet

- CPU and memory during the runs (RNF05).
- The full RNF03 scenario: 150 guests browsing.
- A Raspberry Pi, and the party's Wi-Fi.
