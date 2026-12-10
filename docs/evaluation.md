# Evaluation results

Results of the TCC's evaluation, with the version of the code each test used. The tests reproduced an event in local mode, without participants: the author operated the two phones. The analysis, in Portuguese, is in chapter 5 of the TCC, and the load tests are detailed in [`load-tests/results.md`](../load-tests/results.md).

## Versions

Each version is a tag of this repository. To run one, check it out, such as `git checkout v0.3.0`, and build the image as in "Running with Docker", in the README.

| Version | Commit | What it has | Tests |
| --- | --- | --- | --- |
| `v0.1.0` | `2197edc` | Phases 1 to 3 and the app's Docker image | 2026-11-23: load test with one process, and the bench tests of requests without internet, integrity, metadata and processing time |
| `v0.2.0` | `3c2c00c` | Adds several server processes (`APP_PROCESSES`) | 2026-11-23: load test with 2 and 4 processes, on `v0.1.0` plus this change, before it was committed. 2026-11-30: field tests on the two phones |
| `v0.3.0` | `4f8055c` | Resumes uploads that stall when the Wi-Fi drops, and saves the capture date | 2026-11-30: the capture date, checked against exiftool. The upload resume on the bench and, on 2026-12-09, on the iPhone |

## Environment

- **Server:** a notebook with an Intel Core i5-12450HX (8 cores, 12 threads), 16 GB of RAM and Windows 11, running the app's Docker image (446 MB) with Postgres 18 and Garage 2.5.0, on Docker Desktop 28.3.2 (a VM with 12 CPUs and 7.6 GiB).
- **Network:** a Mercusys Wi-Fi router with its internet cable unplugged. The QR Code pointed to the notebook's fixed IP.
- **Phones:** an iPhone 16e (iOS 27.2.1, Safari) and a Samsung Galaxy A07 (Android 16, One UI 8.0) with Chrome 157.0.8103.78 and Samsung Browser 31.0.0.81.
- **Load:** k6 2.4.0, in Docker, on the same notebook. Its virtual guests don't go through the router or the Wi-Fi, so the load test measures the server, not the network.

## Without internet (RNF07)

| Test | Version | Result |
| --- | --- | --- |
| Requests of the guest and panel pages, on the bench | `v0.1.0` | 68, all to the app itself: the fonts come from the app, and the avatars are SVG drawn in the page |
| The whole guest flow on both phones, with the router offline | `v0.2.0` | Worked: entry, upload, like, Podium and Minhas fotos |

## Compatibility (RNF02)

Field tests of 2026-11-30, with `v0.2.0`. A dash means the step wasn't tested.

| Step | iPhone (Safari) | Android (Chrome) | Samsung Browser |
| --- | --- | --- | --- |
| Join the Wi-Fi through the card's QR Code | — | — | — |
| Open the event's link with the camera | Yes | Yes | Yes |
| Entry: name, role and avatar | Yes | Yes | Yes |
| Send 3 gallery photos at once | With a caveat: 2 of 3 stopped when the Wi-Fi dropped | Yes | Yes, with 1 photo |
| Take a photo with the native camera and send it | Yes | Yes | — |
| Send a HEIC and a PNG | With a caveat: the HEIC arrives as JPEG; the PNG works | — | — |
| Filter preview and description | Yes | Yes | — |
| Like and unlike | Yes | Yes | — |
| Sort by Em alta, Mais curtidas and Recentes | Yes | Yes | — |
| Podium and Minhas fotos | Yes | Yes | — |
| Full-size photo | Yes | Yes | — |
| Delete one's own photo | Yes | Yes | — |
| Switch the language | Yes | Yes | — |
| Reopen the browser and continue as the same guest | Yes | Yes | — |

## Upload resume after a Wi-Fi drop (RNF06)

| Version | Device and browser | What happened | Resumed by itself? |
| --- | --- | --- | --- |
| `v0.2.0` | iPhone 16e, Safari | Three photos: the 3.99 MB one, sent in a single part, was published; the 5.93 and 6.50 MB ones stopped after the first part of 5 MB | No: both stayed in "enviando", without duplicates |
| `v0.2.0` | Galaxy A07, Samsung Browser | A 7.20 MB photo stopped before its first part | No: it stayed in "enviando" |
| `v0.3.0` | Notebook, headless Edge (bench) | A 6.5 MB photo, with part 2 held back in the browser to imitate the drop | Yes, in about 27 s, without sending part 1 again |
| `v0.3.0` | Notebook, headless Edge (bench) | The same photo, with the part ending in an error | Yes, in 1 s |
| `v0.3.0` | iPhone 16e, Safari, on 2026-12-09 | A 2.69 MB photo from the camera, with the Wi-Fi dropped at the start of the upload | Yes: the upload started over about 22 s later, and the photo was published |
| `v0.3.0` | Galaxy A07, Samsung Browser | Not repeated | — |

Both browsers failed, so the fault was the app's: Uppy's progress timeout only notifies and never aborts the request, so with the Wi-Fi down a part could hang without an error, and the retries never started. Since `v0.3.0`, an upload that doesn't move for 20 s is paused and resumed, asking the storage which parts it already has. Still to check: the Galaxy A07, and photos above 5 MB, which have more than one part, on both phones.

## Integrity of the original (RNF04)

On the bench, with `v0.1.0`, three test files were sent with and without a filter: a 12 MP JPEG with location (3.9 MB), a 48 MP JPEG with location (13.3 MB, sent in three parts) and a 1170 × 2532 PNG (5.7 MB). In the six uploads, the SHA-256 was the same in the file, in the storage and in the database.

With the phones, using `v0.2.0`:

| Phone and source | File received | Size | Same SHA-256 in the storage and in the database? | EXIF of the original |
| --- | --- | --- | --- | --- |
| iPhone 16e, camera through the app | JPEG, 4032 × 3024 | 4.3 MB | Yes | None |
| iPhone 16e, gallery (a HEIC photo) | JPEG, 4032 × 3024 | 0.9 MB | Yes | Model, date, camera and location |
| Galaxy A07, camera through the app | JPEG, 4080 × 3060 | 8.9 MB | Yes | Model and date, without location |
| Galaxy A07, gallery | JPEG, 4080 × 2296 | 2.9 MB | Yes | Model and date, without location |

The app keeps exactly the file the browser delivers, but the browser doesn't always deliver the gallery's file: on the iPhone, iOS converted the HEIC photo into a JPEG before the page received it. So the stored original is that JPEG, not the HEIC, and the HEIC stays only on the phone.

## Metadata (RNF08)

- **Bench, `v0.1.0`:** from the 12 MP JPEG with location, guests get a 1600 × 1200 WebP of 101 KB and a 640 × 480 thumbnail, both without EXIF, XMP, IPTC or location. The original kept its GPS and is only for the hosts: asked for through the guests' route, it was refused (404).
- **Phones, `v0.2.0`:** the versions of a real iPhone photo had no EXIF or location either.
- **Capture date, `v0.3.0`:** in the field tests, the worker didn't fill the capture date, although three of the four originals had it in their EXIF. Since `v0.3.0`, it reads `DateTimeOriginal` with the offset the phone wrote, and the dates of those three matched exiftool's. The iPhone's camera photo, without EXIF, has no date.

## Load (RNF03 and RNF05)

Runs of 2026-11-23: 150 guests browse for 5 minutes while 30 of them send 3 photos of 3.3 MB at once, 90 in total. Each configuration ran 3 times, and the table shows the medians. The one-process runs used `v0.1.0`; the runs with 2 and 4 processes used it with the server of `v0.2.0`.

| Metric | Threshold | 1 process | 2 processes | 4 processes |
| --- | --- | --- | --- | --- |
| Gallery page, p95 | Under 2 s | 2.59 s | 0.55 s | 0.58 s |
| Gallery page, p95, worst run | Under 2 s | 3.31 s | 2.55 s | 0.82 s |
| Thumbnail, p95 | Under 1 s | 2.58 s | 0.36 s | 0.32 s |
| Upload of a 3.3 MB photo, p95 | Under 20 s | 9.0 s | 4.8 s | 4.7 s |
| Upload confirmed to published, p95 | Under 30 s | 27.2 s | 13.0 s | 12.2 s |
| Photos published per minute | — | 107.2 | 189.5 | 171.2 |
| Requests per second | — | 163 | 201 | 205 |
| Failed requests | Under 1% | 0.38% | 0.34% | 0.39% |
| App, Postgres and Garage, CPU average | — | 1.4 cores | 2.2 cores | 3.7 cores |
| App, Postgres and Garage, memory peak | Under 4 GB | 1.0 GiB | 1.8 GiB | 3.2 GiB |

With one process, the gallery missed its threshold in 2 of the 3 runs, and the thumbnail in all of them. With 4 processes, the 3 runs passed every threshold, which is why the default is half the logical cores, up to 4. The failed requests were k6 connections, from Docker Desktop, that never reached the app. In a separate test, a process killed on purpose was replaced by itself.

Without load, the worker took 0.32 s for the 12 MP JPEG, 0.40 s for the 48 MP JPEG and 0.24 s for the PNG, the medians of three uploads each (`v0.1.0`). With the phones' real photos, of 2 to 9 MB, it took 0.14 to 0.64 s.

## Not done

- Tests with participants: the usability tasks and the SUS questionnaire. The guests' participation and satisfaction weren't measured.
- The load through the Wi-Fi, from a second computer: the 150 guests were k6's virtual users on the notebook itself.
- The time perceived on the phones, a Raspberry Pi or a weaker notebook, and sending the same photo through each solution of the TCC's benchmark.
- The upload resume on the Galaxy A07 and with photos above 5 MB.
- What the phones do with mobile data on, such as warning that the network has no internet or switching to mobile data, and joining the Wi-Fi through the card's QR Code.

The screenshots and the test photos aren't published, because the photos may carry location. The raw reports of the load tests stay in `load-tests/.data/`, which git ignores.
