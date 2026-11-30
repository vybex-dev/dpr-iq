# Rule pack review sheet (v1.2-draft)

The deterministic engine ships **45 rules** (`lib/ai/validators/ircRulesData.json`). The limits and clause numbers were transcribed by hand and have **not** been verified against the printed IRC documents. Before any official use a highway SME must tick each row.

How to read the columns: *Hard* limits raise a finding at the rule's severity. *Soft* limits (typical practice ranges) only raise an *advisory*. Rules with *Speed table* use the design speed extracted from the documents (100 km/h assumed, and disclosed, if none is found). Rules marked *≥100 km/h only* are skipped for lower design speeds.

| # | Standard / clause | Parameter | Hard limit | Soft limit | Severity | Notes | SME ✔ |
|---|---|---|---|---|---|---|---|
| 1 | IRC:73-1980 Table 2 | Design Speed (Plain/Rolling Terrain - NH) | ≥ 80 km/h | ≤ 120 | critical | conditions: {"terrain": ["plain", "rolling"]} | ☐ |
| 2 | IRC:73-1980 Table 5 | Minimum Horizontal Curve Radius (100 km/h) | by speed: 100→360, 80→230, 65→155, 50→90, 40→60 m | — | critical | excludes: vertical, transition, sag, summit; conditions: {"designSpeedKmh": [100]} | ☐ |
| 3 | IRC:73-1980 Table 6 | Stopping Sight Distance (SSD - 100 km/h) | ≥ 180 m | — | critical | ≥100 km/h only; conditions: {"designSpeedKmh": [100]} | ☐ |
| 4 | IRC:73-1980 Table 6 | Intermediate Sight Distance (ISD - 100 km/h) | ≥ 360 m | — | major | ≥100 km/h only; conditions: {"designSpeedKmh": [100]} | ☐ |
| 5 | IRC:73-1980 Table 7 | Overtaking Sight Distance (OSD - 100 km/h) | ≥ 640 m | — | minor | ≥100 km/h only; conditions: {"designSpeedKmh": [100]} | ☐ |
| 6 | IRC:73-1980 Sec 9.2 | Ruling Longitudinal Gradient (Plain/Rolling) | ≤ 3.3 % | — | major | conditions: {"terrain": ["plain", "rolling"]} | ☐ |
| 7 | IRC:73-1980 Sec 9.2 | Limiting Gradient (Plain/Rolling) | ≤ 5.0 % | — | critical | conditions: {"terrain": ["plain", "rolling"]} | ☐ |
| 8 | IRC:73-1980 Sec 8.1 | Pavement Camber / Crossfall | ≥ 2.0 % | ≤ 2.5 | minor | excludes: shoulder, earthen, granular, footpath | ☐ |
| 9 | IRC:73-1980 Sec 7.1 | Right of Way (ROW / PROW) Width | ≥ 45 m | ≤ 100 | major | conditions: {"terrain": ["plain", "rolling"]} | ☐ |
| 10 | IRC:73-1980 Sec 9.3 | Summit Vertical Curve K-Value (100 km/h) | ≥ 73.6 m/% | — | major | ≥100 km/h only; excludes: sag; conditions: {"designSpeedKmh": [100]} | ☐ |
| 11 | IRC:38-1988 Table 1 | Maximum Superelevation (Plain/Rolling) | ≥ 0 %; ≤ 7.0 % | — | critical | conditions: {"terrain": ["plain", "rolling"]} | ☐ |
| 12 | IRC:38-1988 Sec 4.2 | Design Coefficient of Lateral Friction | ≤ 0.15 ratio | — | major | — | ☐ |
| 13 | IRC:38-1988 Sec 6.2 | Minimum Transition Curve Length (100 km/h) | ≥ 55 m | — | major | ≥100 km/h only; conditions: {"designSpeedKmh": [100]} | ☐ |
| 14 | IRC:38-1988 Sec 6.5 | Rate of Change of Centrifugal Acceleration | ≥ 0.5 m/s^3; ≤ 0.8 m/s^3 | — | advisory | — | ☐ |
| 15 | IRC:38-1988 Sec 7.1 | Extra Widening on Horizontal Curves | — | ≤ 1.5 | minor | — | ☐ |
| 16 | IRC:38-1988 Sec 8.2 | Minimum Curve Length (including transitions) | ≥ 150 m | — | minor | excludes: transition, spiral, vertical | ☐ |
| 17 | IRC:SP:84-2019 Sec 2.2 | Main Carriageway Width (per 2-lane) | ≥ 7.0 m | ≤ 10.5 | critical | excludes: service, bridge, deck, existing; conditions: {"lanes": [4, 6]} | ☐ |
| 18 | IRC:SP:84-2019 Sec 2.6 | Paved Shoulder Width | ≥ 1.5 m | ≤ 3.0 | major | excludes: length, thickness; conditions: {"lanes": [4, 6]} | ☐ |
| 19 | IRC:SP:84-2019 Sec 2.7 | Earthen Shoulder Width | ≥ 1.0 m | ≤ 2.5 | minor | excludes: length, thickness; conditions: {"lanes": [4, 6]} | ☐ |
| 20 | IRC:SP:84-2019 Sec 2.4 | Median Width (Rural Open Stretch) | ≥ 4.5 m | ≤ 9.0 | major | excludes: raised, kerbed, built-up, built up; conditions: {"lanes": [4, 6]} | ☐ |
| 21 | IRC:SP:84-2019 Sec 2.12 | Service Road Carriageway Width | ≥ 7.0 m | ≤ 10.0 | major | conditions: {"lanes": [4, 6]} | ☐ |
| 22 | IRC:SP:84-2019 Sec 2.10.2 | VUP / Overpass Vertical Clearance | ≥ 5.5 m | — | critical | excludes: lvup, pup, cattle, pedestrian | ☐ |
| 23 | IRC:SP:84-2019 Sec 2.10.3 | LVUP Vertical Clearance | ≥ 4.0 m | — | critical | — | ☐ |
| 24 | IRC:SP:84-2019 Sec 2.10.4 | PUP / Cattle Underpass Clearance | ≥ 3.0 m | — | major | — | ☐ |
| 25 | IRC:SP:84-2019 Sec 5.4 | Flexible Pavement Design Period | ≥ 15 years | ≤ 30 | major | excludes: bridge, structure, structural, pier | ☐ |
| 26 | IRC:SP:84-2019 Sec 4.2 | Embankment Side Slope (Height <= 3 m) | ≥ 2.0 H:1V | — | minor | — | ☐ |
| 27 | IRC:5-2015 Sec 101.2 | Major Bridge Total Length Classification | ≥ 60 m | — | advisory | — | ☐ |
| 28 | IRC:5-2015 Sec 101.3 | Minor Bridge Total Length Classification | ≥ 6 m; ≤ 60 m | — | advisory | — | ☐ |
| 29 | IRC:5-2015 Sec 106.2 | Bridge Vertical Freeboard above HFL | ≥ 1.0 m | — | critical | — | ☐ |
| 30 | IRC:5-2015 Sec 112.1 | Bridge Deck Carriageway Width (2-lane) | ≥ 7.5 m | — | critical | excludes: thickness, slab, depth, girder; conditions: {"lanes": [2, 4]} | ☐ |
| 31 | IRC:5-2015 Sec 112.3 | Bridge Footpath Width | ≥ 1.5 m | — | minor | — | ☐ |
| 32 | IRC:5-2015 Sec 105.2 | Bridge Design Flood Return Period | ≥ 50 years | ≤ 100 | major | — | ☐ |
| 33 | IRC:5-2015 Sec 112.4 | Bridge Road Kerb Height | ≥ 225 mm | ≤ 300 | minor | — | ☐ |
| 34 | IRC:37-2018 Sec 5.2 | Effective Subgrade Design CBR | ≥ 8.0 % | — | critical | excludes: gsb, wmm, borrow, aggregate | ☐ |
| 35 | IRC:37-2018 Sec 7.2 | Granular Sub-Base (GSB) Thickness | ≥ 150 mm | ≤ 350 | major | — | ☐ |
| 36 | IRC:37-2018 Sec 7.3 | Wet Mix Macadam (WMM) Base Thickness | ≥ 225 mm | ≤ 300 | major | — | ☐ |
| 37 | IRC:37-2018 Sec 7.4 | Dense Bituminous Macadam (DBM) Thickness | ≥ 50 mm | ≤ 180 | major | — | ☐ |
| 38 | IRC:37-2018 Sec 7.5 | Bituminous Concrete (BC) Wearing Course | ≥ 30 mm | ≤ 50 | major | — | ☐ |
| 39 | IRC:37-2018 Sec 4.4 | Design Traffic Loading (NH 4-Lane) | ≥ 20 MSA | — | major | conditions: {"lanes": [4, 6]} | ☐ |
| 40 | MoRTH Sec 305.2.2 | Subgrade Compaction (% of MDD) | ≥ 97 % | ≤ 100 | critical | excludes: embankment, gsb, wmm | ☐ |
| 41 | MoRTH Sec 305.2.2 | Embankment Compaction (% of MDD) | ≥ 95 % | ≤ 100 | major | — | ☐ |
| 42 | MoRTH Table 500-14 | Aggregate Impact Value (BC / DBM) | ≤ 24 % | — | major | overrides: \bdbm\b | ☐ |
| 43 | MoRTH Table 500-14 | Los Angeles Abrasion Value (BC) | ≤ 30 % | — | major | overrides: \bdbm\b | ☐ |
| 44 | MoRTH Table 400-12 | Combined Flakiness & Elongation Index | ≤ 35 % | — | minor | — | ☐ |
| 45 | MoRTH Sec 1700 | Minimum Structural Concrete Grade (Bridges) | ≥ 30 MPa | — | critical | excludes: pcc, levelling, leveling, lean | ☐ |

## Known simplifications
- Horizontal-curve radius uses the *ruling minimum* for the design-speed tier (360 m at 100 km/h) and, as the *absolute minimum*, the next lower tier (230 m). Values between them are advisories only. Applies to plain/rolling terrain; hilly and built-up stretches use different tables and are skipped.
- Gradient: ruling 3.3 %, limiting 5 % (plain/rolling). Hill-road gradients are not modelled.
- Values containing several measurements (e.g. `60 m (45 m at built-up)`) or `2 x 250` are listed in a *needs manual check* advisory instead of being evaluated.
- Rows describing *existing* conditions are ignored.
