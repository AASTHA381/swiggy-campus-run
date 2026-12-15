# Swiggy Campus Run (prototype)

Hackathon prototype: scheduled campus batch orders, with group cart, split payment and gate pickup.

## Run

```
npm start      # http://localhost:3100
npm test
```

## What is real and what is simulated

| Part | Status |
|---|---|
| Restaurant list, distances, app menu prices | Captured by hand from the Swiggy Food MCP (`search_restaurants`, `get_restaurant_menu`) via MCP Inspector, 7 Dec 2026. Stored in `data/mcp-snapshot.json`. |
| Campus prices | Printed restaurant menu (phone bulk order), read from the menu photo. Not from MCP. |
| Delivery fee | One ₹78.75 fee, from a real 11 km cart bill, split across the run. Assumption. |
| Other students, group join, payment, gate alerts | Simulated. |
| Assistant | Rule-based stand-in. A full version would use an LLM plus MCP tools. |

## Live MCP

Open http://localhost:3100 and click **Connect Swiggy** (or go to `/auth/login`), log in once with your Swiggy
account, and the app then pulls the restaurants and app prices live. Login is saved in `.mcp-auth.json`
(keep it private). Only read-only tools are allowed: `get_addresses`, `search_restaurants`, `get_restaurant_menu`.
It never calls `place_food_order`.

- Address: the saved address matching `Jadcherla` (change with `CAMPUS_ADDRESS_MATCH=...`).
- Campus prices come from `data/campus-prices.json` (printed menu), matched to live dishes by name.
- If the live call fails, the app falls back to the captured data and shows why on the home screen.
- Use a network without the firewall that intercepted `mcp.swiggy.com` earlier.
