# Local production performance measurements

Browser: Microsoft Edge 158.0.4370.45, headless with default refresh flags. Windows 11 Home, 22 logical processors, 16,597,598,208 bytes of physical RAM. Production preview: http://127.0.0.1:3040. Application APIs use isolated fixtures, not hosted accounts.

## Game Room readiness

**20/20 trials** exposed usable World Explorer and DormSpace controls in under three seconds. Observed range: **1.214–1.397 seconds**; mean **1.261 seconds**. Browser cache was disabled and cleared for every trial. CDP network emulation was set to 10 Mbps and 100 ms latency; intercepted API handlers also waited 100 ms. Server compilation was complete before measurement. Each trial loaded the actual production page and checked that both game-opening links accepted a trial click.

## Loaded gameplay rendering

Each scene had 60 consecutive one-second samples of actual renderer-frame counter changes. Every interval stayed in active gameplay. Short ground steps and vertical jumps used position feedback near the starting platform; this is not full-route traversal. Network throttling was removed after the readiness trials, and measurements began after the scene was ready.

| Scene | Intervals at least 30 FPS | Lowest FPS | Mean FPS |
|---|---:|---:|---:|
| JPN | 60/60 | 58.8 | 106.1 |
| BRA | 60/60 | 102.0 | 115.2 |
| USA | 60/60 | 109.3 | 119.8 |

Empty-page refresh diagnostic: 111.8 FPS. No uncapped-frame-rate flags were used. No agent unit-test/build workload was running during capture.

These local results meet the numerical proposed targets in these measured conditions. They do not establish formal SRS-NFR-63/64 acceptance under the exact proposed Chrome/live-account profile, all-country performance, physical-phone performance, or concurrent capacity.

The first input schedule drifted off the route and restarted scenes, so those FPS samples were rejected (`initial-rendering-invalid.json`). A subsequent focus setup attempt hit the HUD (`focus-setup-error.json`). `results.json` is the final valid run; all 20 original readiness trials remained valid and were retained. The corrected runner rejects interrupted or restarted rendering samples.

Reproduce with `node scripts/tests/ss-performance.browser.cjs`, setting `SOCIALU_TEST_URL`, `SOCIALU_PLAYWRIGHT_MODULE`, `SOCIALU_BROWSER_EXECUTABLE`, and `SOCIALU_EVIDENCE_DIR`. `SOCIALU_PERFORMANCE_PHASE=rendering` reruns rendering while retaining an existing valid readiness result.
