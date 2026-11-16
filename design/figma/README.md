# Figma snapshot: ❖ Components (INCOMPLETE)

- Source file: `HtA9Brs1Kil9hCgZVuCHIR`, page "❖ Components" (`6:757`); Styles page `6:464`.
- Date fetched: 2026-11-16

## Status: blocked by Figma MCP rate limit

After 4 Figma MCP calls (create_session, get_design_context on 8:514, get_screenshot on 8:514,
get_metadata on 248:3868) every further call failed with:

> You've reached the Figma MCP tool call limit on the Starter plan.

The file is owned by the Starter team "abilash.k's team" (the user has only a View seat there; the
user has a Full seat in the "Stitch" org). Starter-plan MCP quota is tiny, so the snapshot cannot be
completed until the quota resets, the file is moved/duplicated into the Stitch org (Full seat), or
the plan is upgraded.

## Components

| Name | Node id | Folder | Assets | Status |
|---|---|---|---|---|
| Checkbox | 8:514 | components/checkbox/ | 3 svg | saved (reference.tsx, assets, screenshot.png, notes.md) |

All other listed components (Button Primary/Secondary/Terciary, Tab Bar, Nav Bar, Tabs, Text Field, ...,
iOS Home Indicator) were NOT fetched.

## Icons (section 248:3868) – ids recorded, SVGs NOT downloaded

See `icons/metadata-248-3868.xml`. 43 icons: Settings 269:8090, Placeholder 6:1802, Check 8:477,
Arrow Left 109:1875, Arrow Right 126:919, Arrow Down 147:1681, Arrow Up 147:1682, Close 109:2005,
Hamburger Menu 216:4467, Add 164:1463, Minus 164:1462, Info 156:1580, Success 156:1579, Delete 156:1578,
Warning 156:1577, Image 11:210, Play 258:5592, Heart Outlined 126:530, Heart Filled 126:529,
Star Outlined 211:5912, Star Filled 211:5913, Profile 101:305, Shopping Bag Outlined 216:6040,
Shopping Bag Filled 216:6041, Search 136:9896, Eye Visible 243:3080, Send 213:3659, Camera 216:3993,
Apple 267:5352, Google 267:5350, Facebook 267:5351, Eye Invisible 267:5618, Explore 267:7097,
Categories 267:7096, Store 267:7095, Edit 269:8036, Create 269:7726, Chat 269:8083, Inbox 281:6033,
Sort 283:6037, Filter 283:6036, Energy 290:7097, LinkedIn 294:6245.

## Tokens

`tokens.json` is partial (3 colors from Checkbox). get_variable_defs on the Styles page was not run.

## Resuming

`_tools/process.py RAW_RESPONSE_FILE OUT_DIR "Name" NODE_ID [--screenshot URL]` turns a saved get_design_context response into reference.tsx + assets/ + notes.md (+ screenshot.png), rewriting asset URLs to ./assets/.
