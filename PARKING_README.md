# Can I Park Here? (`/parking`) — Chicago Street Parking Map

Secret route at **`/parking`** showing block-by-block Chicago street parking status at any day and time.

## Color Legend
- **Green:** Free right now (no meter/zone, or zone/meter restriction is inactive at the chosen time)
- **Yellow:** Residential permit zone, active right now (permit only)
- **Blue:** Paid meter, active right now (from manual metered blocks layer)
- **Gray:** Residential permit zone with unknown hours (tap the block to add hours from the street sign)
- **Red overlay:** Winter overnight parking ban (3am–7am, Dec 1 – Apr 1) or 2-inch snow ban routes

## Data Sources (Chicago Data Portal — Socrata, No API Key Required)
1. **Parking Permit Zones (`u9xt-hiju`):**
   - Full citywide residential permit table (`9,947` ACTIVE rows; note `qiag-khha` is a 342-row filtered subset).
   - Fields used: `row_id`, `status`, `zone`, `odd_even`, `address_range_low`, `address_range_high`, `street_direction`, `street_name`, `street_type`, `buffer`, `ward_low`, `ward_high`.
2. **Street Center Lines (`pr57-gg9e` / map `6imu-meau`):**
   - Full street geometry (`56,338` segments) with `L_F_ADD`, `L_T_ADD`, `R_F_ADD`, `R_T_ADD`, `L_PARITY`, `R_PARITY`, `PRE_DIR`, `STREET_NAM`, `STREET_TYP`, `THE_GEOM`.
   - Each segment is split into left/right block sides offset ~4.5m perpendicular to the centerline so odd and even sides draw separately.
3. **Winter Overnight Parking Restrictions (`mcad-r2g5`):**
   - `20` arterial routes restricted 3:00 AM – 7:00 AM, December 1 – April 1.
4. **Snow Route Parking Restrictions (`i6k4-giaj`):**
   - `144` routes restricted whenever 2+ inches of snow accumulate.
5. **Parking Meters / Pay Boxes:**
   - **Community archive (`stevevance/Chicago-Parking-Meters`):** `4,638` active Chicago pay boxes (`4,404` / `94.95%` matched to **`3,968`** metered block-sides in `public/data/meter-blocks.geojson`), automatically split into **Downtown** (paid Sundays) vs. **Neighborhood** (free Sundays & after 10pm) using `src/features/parking/meterRules.ts`.
   - Because this snapshot is from 2019 (ParkChicago does not publish a live open feed on `data.cityofchicago.org`), the app also keeps the manual **Mark as metered** toggle and **Draw metered block** tool saved in `localStorage` + JSON export/import.

## Refreshing the Data
Run the Node preprocessing script anytime to re-download the latest Chicago Data Portal datasets and regenerate `public/data/*.geojson`:

```bash
npm run parking:refresh
```

Outputs:
- `public/data/permit-blocks.geojson` (matched permit-zone block sides)
- `public/data/free-blocks.geojson` (non-permit street block sides)
- `public/data/winter-ban.geojson`
- `public/data/snow-routes.geojson`
- `scripts/unmatched-permits.csv` (all ACTIVE permit rows that did not match a street segment, with reason)

## Customizing Meter Rules
Default meter hours and the downtown vs. neighborhood Sunday boundary live in [src/features/parking/meterRules.ts](src/features/parking/meterRules.ts) — edit that file to adjust boundaries or cutoff times without touching UI code.

## Known Gaps
- **Zone hours are not in any public city dataset:** They only exist on physical street signs. Tap any gray block to record its sign hours (saved in `localStorage` with JSON Export/Import backup).
- **Parking meters are private data:** Mark or draw metered blocks manually as you encounter them.
- **Unmatched permit rows (~1.35%):** Logged to `scripts/unmatched-permits.csv` for manual inspection (mostly edge-case address ranges or street naming mismatches).
- **Temporary restrictions:** Street sweeping, Cubs/event night restrictions, and temporary construction/filming No Parking signs are not included in v1.
