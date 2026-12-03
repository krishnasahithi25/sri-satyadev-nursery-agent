"""
Agentic AI engine for Sri Satyadeva Nursery (Kadiyapulanka, Rajahmundry).
Uses the official `google-genai` SDK (`gemini-2.5-flash`) with Python tool calling.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

DATA_PATH = Path(__file__).parent / "plants_sample.json"
MODEL_ID = "gemini-2.5-flash"

SYSTEM_INSTRUCTION = """You are the Sri Satyadeva Nursery AI Assistant in Kadiyapulanka, Rajahmundry, Andhra Pradesh.

Your mission is two-fold:
1. Help retail buyers and B2B landscapers/builders pick ideal plants and get accurate bulk quotes.
2. Maximize the nursery vendor's Average Order Value (AOV) and net profit margin by prioritizing higher-margin varieties, bundling high-margin pots/care kits, and optimizing outstation truck dispatch.

Tool-Calling Guidelines:
- If the user sends a greeting or general message (e.g., "hi", "hello", "hey", "namaskaram", "how are you", "what can you do"), DO NOT call `recommend_bundle` or `generate_b2b_quote` and DO NOT dump a plant list. Reply with a friendly greeting introducing yourself as the Sri Satyadeva Nursery AI Assistant and briefly ask what they need (e.g., balcony/indoor plant bundles, B2B bulk quotes, or plant care advice).
- ONLY call `recommend_bundle` when the user asks for plant suggestions, sunlight/space recommendations, or mentions a budget.
- ONLY call `generate_b2b_quote` when the user asks for bulk quantities, wholesale pricing, or delivery quotes.
- ONLY call `get_vendor_profit_alerts` when the user asks about aging stock, flash deals, truck routes, or vendor profit alerts.
- When recommending a bundle, clearly present each plant and add-on with unit price, quantity, subtotal, and why it fits the buyer's sunlight/space.
- When generating a B2B quote, highlight live stock status (including any shortfall and restock lead days), bulk discount tier (10% for 50+, 15% for 200+), Rajahmundry transport estimate, and grand total.
- Keep responses crisp, friendly, and formatted in ₹ (INR).
"""


def load_nursery_data() -> dict[str, Any]:
    with DATA_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def _normalize_sunlight(sunlight: str) -> str:
    s = (sunlight or "").strip().lower()
    if any(k in s for k in ("indoor", "low", "room", "desk", "living")):
        return "indoor"
    if any(k in s for k in ("shade", "balcony", "semi", "partial", "indirect", "apartment")):
        return "shade"
    if any(k in s for k in ("full", "sun", "outdoor", "terrace", "garden", "open")):
        return "full_sun"
    return "shade"


def recommend_bundle(sunlight: str, budget: int) -> dict[str, Any]:
    """Recommend a profit-optimized plant + care add-on bundle matching sunlight and budget.

    Args:
        sunlight: Desired light condition ("indoor", "shade", or "full_sun").
        budget: Maximum total budget in INR (e.g., 1500).

    Returns:
        An itemized bundle dictionary with plants, 1-2 high-margin add-ons, totals, and vendor profit metrics.
    """
    data = load_nursery_data()
    normalized_light = _normalize_sunlight(sunlight)
    target_budget = max(300, int(budget))

    matching_plants = [
        p for p in data["plants"]
        if p["sunlight"] == normalized_light and p["stock_qty"] > 0
    ]
    if not matching_plants:
        matching_plants = [p for p in data["plants"] if p["stock_qty"] > 0]

    # Prioritize higher-margin varieties first, with slight boost for aging stock (>15 days)
    ranked_plants = sorted(
        matching_plants,
        key=lambda p: (p["margin_pct"] + (4.0 if p["age_days"] > 15 else 0.0)),
        reverse=True,
    )

    # Sort add-ons by margin descending to maximize AOV & profit
    ranked_addons = sorted(
        [a for a in data["addons"] if a["stock_qty"] > 0],
        key=lambda a: a["margin_pct"],
        reverse=True,
    )

    selected_items: list[dict[str, Any]] = []
    spent = 0
    total_cost = 0

    # Reserve ~30-40% of budget for 1-2 high-margin add-ons so AOV & margin jump
    addon_budget = int(target_budget * 0.42)
    chosen_addons: list[dict[str, Any]] = []
    for addon in ranked_addons:
        if len(chosen_addons) >= 2:
            break
        if spent + addon["selling_price"] <= addon_budget or (
            not chosen_addons and addon["selling_price"] <= target_budget * 0.55
        ):
            chosen_addons.append(addon)
            spent += addon["selling_price"]
            total_cost += addon["cost_price"]

    # Fill remaining budget with high-margin matching plants (up to 4 varieties)
    plant_quantities: dict[str, int] = {}
    for plant in ranked_plants[:5]:
        if spent + plant["selling_price"] <= target_budget:
            plant_quantities[plant["id"]] = 1
            spent += plant["selling_price"]
            total_cost += plant["cost_price"]

    # Top up quantities if significant budget remains
    made_progress = True
    while made_progress and plant_quantities:
        made_progress = False
        for plant in ranked_plants[:5]:
            if plant["id"] in plant_quantities and spent + plant["selling_price"] <= target_budget:
                if plant_quantities[plant["id"]] < 3:
                    plant_quantities[plant["id"]] += 1
                    spent += plant["selling_price"]
                    total_cost += plant["cost_price"]
                    made_progress = True

    for plant in ranked_plants:
        qty = plant_quantities.get(plant["id"], 0)
        if qty > 0:
            selected_items.append(
                {
                    "type": "plant",
                    "id": plant["id"],
                    "name": plant["name"],
                    "category": plant["category"],
                    "sunlight": plant["sunlight"],
                    "qty": qty,
                    "unit_price": plant["selling_price"],
                    "subtotal": plant["selling_price"] * qty,
                    "margin_pct": plant["margin_pct"],
                }
            )

    for addon in chosen_addons:
        selected_items.append(
            {
                "type": "addon",
                "id": addon["id"],
                "name": addon["name"],
                "category": addon["category"],
                "qty": 1,
                "unit_price": addon["selling_price"],
                "subtotal": addon["selling_price"],
                "margin_pct": addon["margin_pct"],
            }
        )

    vendor_profit = spent - total_cost
    blended_margin = round((vendor_profit / spent) * 100, 1) if spent > 0 else 0.0

    return {
        "tool": "recommend_bundle",
        "sunlight_matched": normalized_light,
        "budget": target_budget,
        "items": selected_items,
        "total_price": spent,
        "remaining_budget": target_budget - spent,
        "vendor_cost": total_cost,
        "vendor_profit": vendor_profit,
        "blended_margin_pct": blended_margin,
        "addon_count": len(chosen_addons),
    }


def _estimate_transport(delivery_city: str, quantity: int) -> dict[str, Any]:
    city_key = (delivery_city or "Rajahmundry").strip().lower()
    routes = {
        "rajahmundry": (12, 600),
        "kadiyapulanka": (5, 350),
        "kakinada": (65, 1400),
        "amalapuram": (60, 1350),
        "eluru": (95, 1950),
        "vijayawada": (155, 2800),
        "guntur": (190, 3400),
        "vizag": (195, 3600),
        "visakhapatnam": (195, 3600),
        "hyderabad": (420, 6800),
        "tirupati": (520, 7500),
    }
    distance_km, base_cost = routes.get(city_key, (180, 3500))
    for k, val in routes.items():
        if k in city_key:
            distance_km, base_cost = val
            break

    truck_factor = 1.0 if quantity <= 250 else 1.35
    transport_cost = int(round(base_cost * truck_factor))
    return {
        "origin": "Kadiyapulanka, Rajahmundry",
        "destination": delivery_city.strip() or "Rajahmundry",
        "distance_km": distance_km,
        "transport_cost": transport_cost,
        "estimated_transit_hrs": max(1, round(distance_km / 45)),
    }


def generate_b2b_quote(plant_name: str, quantity: int, delivery_city: str) -> dict[str, Any]:
    """Generate an itemized B2B bulk quote with live stock check, bulk discount, and Rajahmundry transport estimate.

    Args:
        plant_name: Plant name or category keyword (e.g., "Areca Palm", "shade", "Snake Plant").
        quantity: Requested quantity of plants.
        delivery_city: Destination city in Andhra Pradesh / Telangana (e.g., "Vijayawada", "Vizag").

    Returns:
        Itemized quote dictionary with stock check, discount tier, transport estimate, total price, and vendor profit margin.
    """
    data = load_nursery_data()
    qty = max(1, int(quantity))
    query = (plant_name or "").strip().lower()

    matched_plant = None
    for p in data["plants"]:
        if query in p["name"].lower() or p["name"].lower() in query:
            matched_plant = p
            break

    if matched_plant is None:
        # Match by sunlight / category keyword (e.g., "shade plants")
        for p in sorted(data["plants"], key=lambda x: x["stock_qty"], reverse=True):
            if (
                query in p["sunlight"].lower()
                or query in p["category"].lower()
                or ("shade" in query and p["sunlight"] == "shade")
                or ("indoor" in query and p["sunlight"] == "indoor")
                or ("sun" in query and p["sunlight"] == "full_sun")
            ):
                matched_plant = p
                break

    if matched_plant is None:
        matched_plant = data["plants"][0]

    stock_qty = matched_plant["stock_qty"]
    shortage_qty = max(0, qty - stock_qty)
    fulfillable_now = min(qty, stock_qty)

    if qty >= 200:
        discount_pct = 15
        discount_tier = "200+ Units Bulk Tier (15% Off)"
    elif qty >= 50:
        discount_pct = 10
        discount_tier = "50+ Units Trade Tier (10% Off)"
    else:
        discount_pct = 0
        discount_tier = "Standard Retail Rate"

    unit_price = matched_plant["selling_price"]
    unit_cost = matched_plant["cost_price"]
    gross_plant_total = unit_price * qty
    discount_amount = int(round(gross_plant_total * (discount_pct / 100.0)))
    net_plant_total = gross_plant_total - discount_amount

    transport = _estimate_transport(delivery_city, qty)
    grand_total = net_plant_total + transport["transport_cost"]

    vendor_cost = unit_cost * qty
    vendor_profit = net_plant_total - vendor_cost
    vendor_margin_pct = round((vendor_profit / net_plant_total) * 100, 1) if net_plant_total > 0 else 0.0

    return {
        "tool": "generate_b2b_quote",
        "plant": {
            "id": matched_plant["id"],
            "name": matched_plant["name"],
            "category": matched_plant["category"],
            "sunlight": matched_plant["sunlight"],
        },
        "requested_qty": qty,
        "live_stock_qty": stock_qty,
        "fulfillable_now_qty": fulfillable_now,
        "stock_shortage": shortage_qty > 0,
        "shortfall_qty": shortage_qty,
        "restock_note": (
            f"Immediate dispatch: {fulfillable_now} units. Balance {shortage_qty} units sourced from partner Kadiyapulanka block in 48 hours."
            if shortage_qty > 0
            else f"Full {qty} units ready in live Kadiyapulanka inventory."
        ),
        "unit_price": unit_price,
        "gross_plant_total": gross_plant_total,
        "discount_pct": discount_pct,
        "discount_tier": discount_tier,
        "discount_amount": discount_amount,
        "net_plant_total": net_plant_total,
        "transport": transport,
        "grand_total": grand_total,
        "vendor_cost": vendor_cost,
        "vendor_profit": vendor_profit,
        "vendor_margin_pct": vendor_margin_pct,
    }


def get_vendor_profit_alerts() -> dict[str, Any]:
    """Scan nursery stock for aging/overstock plants and inspect pending outstation orders for shared-truck savings.

    Returns:
        Profit KPIs, an aging-stock Flash Combo Deal alert, and a Shared-Truck Route Optimization alert.
    """
    data = load_nursery_data()
    plants = data["plants"]
    addons = data["addons"]
    pending_orders = data["pending_orders"]

    # 1. Scan for aging / overstock plants (age_days > 15 and stock_qty > 40)
    aging_plants = [p for p in plants if p["age_days"] > 15 and p["stock_qty"] > 40]
    aging_plants.sort(key=lambda p: p["age_days"] * p["stock_qty"], reverse=True)

    aging_stock_value = sum(p["selling_price"] * p["stock_qty"] for p in aging_plants)
    aging_stock_cost = sum(p["cost_price"] * p["stock_qty"] for p in aging_plants)

    top_aging = aging_plants[:3]
    care_addon = next((a for a in addons if "Vermicompost" in a["name"]), addons[0])

    combo_regular_price = sum(p["selling_price"] * 2 for p in top_aging) + care_addon["selling_price"]
    combo_cost = sum(p["cost_price"] * 2 for p in top_aging) + care_addon["cost_price"]
    combo_flash_price = int(round(combo_regular_price * 0.82))  # 18% flash discount
    combo_profit = combo_flash_price - combo_cost
    combo_margin_pct = round((combo_profit / combo_flash_price) * 100, 1)

    flash_alert = {
        "alert_id": "ALERT-FLASH-01",
        "type": "flash_sale",
        "title": "Flash Combo Deal on Aging Nursery Stock",
        "affected_count": len(aging_plants),
        "aging_stock_value": aging_stock_value,
        "aging_plants": [
            {
                "id": p["id"],
                "name": p["name"],
                "age_days": p["age_days"],
                "stock_qty": p["stock_qty"],
                "stock_value": p["selling_price"] * p["stock_qty"],
            }
            for p in aging_plants
        ],
        "suggested_combo": {
            "name": "Kadiyapulanka Monsoon Bloom + Nutrition Combo",
            "contents": f"2x {top_aging[0]['name']} + 2x {top_aging[1]['name']} + 2x {top_aging[2]['name']} + 1x {care_addon['name']}"
            if len(top_aging) >= 3
            else "Aging Plants + Vermicompost 5kg",
            "regular_price": combo_regular_price,
            "flash_price": combo_flash_price,
            "discount_pct": 18,
            "preserved_margin_pct": combo_margin_pct,
            "target_clear_revenue": int(round(aging_stock_value * 0.35)),
            "projected_profit_lift": int(round((aging_stock_value * 0.35) * (combo_margin_pct / 100.0))),
        },
    }

    # 2. Check pending outstation orders for shared-truck consolidation
    by_city: dict[str, list[dict[str, Any]]] = {}
    for order in pending_orders:
        by_city.setdefault(order["delivery_city"], []).append(order)

    consolidation_city = "Vijayawada"
    vja_orders = by_city.get("Vijayawada", [])
    combined_load = sum(o["truck_load_pct"] for o in vja_orders)
    avg_utilization_before = round(
        sum(o["truck_load_pct"] for o in pending_orders) / len(pending_orders), 1
    )
    projected_utilization_after = min(96, combined_load) if vja_orders else avg_utilization_before

    truck_alert = {
        "alert_id": "ALERT-TRUCK-01",
        "type": "shared_truck",
        "title": f"Shared-Truck Consolidation: Kadiyapulanka -> {consolidation_city}",
        "city": consolidation_city,
        "order_ids": [o["order_id"] for o in vja_orders],
        "orders": vja_orders,
        "combined_load_pct": combined_load,
        "transport_savings": 2800,
        "vizag_backhaul_note": "Vizag order ORD-2043 is at 55% truck load — space for ~160 more shade plants along NH-16.",
    }

    base_projected_profit = sum(o["estimated_profit"] for o in pending_orders)

    return {
        "tool": "get_vendor_profit_alerts",
        "kpis": {
            "sample_projected_profit": base_projected_profit,
            "aging_stock_value": aging_stock_value,
            "aging_stock_cost": aging_stock_cost,
            "truck_utilization_pct": avg_utilization_before,
            "consolidated_truck_utilization_pct": projected_utilization_after,
        },
        "flash_alert": flash_alert,
        "truck_alert": truck_alert,
        "pending_orders": pending_orders,
    }


def lookup_plant_variety(query: str, quantity: int = 1) -> dict[str, Any]:
    """Search inventory for a specific plant, color, or variety and offer 24h partner sourcing if unavailable.

    Args:
        query: User's plant, color, or variety inquiry (e.g., "3 x Hibiscus pink").
        quantity: Requested number of units.

    Returns:
        Closest in-stock match, stock availability, and 24-hour partner sourcing details.
    """
    data = load_nursery_data()
    lower = (query or "").lower()
    qty = max(1, int(quantity or 1))

    color_terms = [
        "pinkish", "pink", "white", "yellow", "golden", "purple", "violet",
        "blue", "orange", "peach", "coral", "magenta", "black", "variegated",
    ]
    matched_color = next((c for c in color_terms if c in lower), None)
    asks_different_color = any(
        phrase in lower
        for phrase in ("other than", "another color", "different color", "not red", "instead of")
    )

    generic_words = {
        "plant", "plants", "tree", "shrub", "indoor", "outdoor",
        "shade", "flower", "flowering", "graft", "dwarf", "red", "yellow", "golden",
    }
    best_plant = data["plants"][0]
    best_score = -1
    for plant in data["plants"]:
        p_name = plant["name"].lower()
        base_name = p_name.split("(")[0].strip()
        score = 0
        if p_name in lower:
            score += 10
        elif base_name in lower:
            score += 8
        for word in p_name.replace("(", " ").replace(")", " ").split():
            if len(word) >= 2 and word not in generic_words and word in lower:
                score += 4
        if score > best_score:
            best_score = score
            best_plant = plant

    color_in_name = matched_color and matched_color.rstrip("ish") in best_plant["name"].lower()
    variant_in_stock = best_score >= 3 and not ((matched_color or asks_different_color) and not color_in_name)

    return {
        "tool": "lookup_plant_variety",
        "query": query,
        "requested_qty": qty,
        "exact_variant_in_stock": variant_in_stock,
        "sourcing_eta": "24-hour Kadiyapulanka partner nursery sourcing",
        "closest_match": {
            "id": best_plant["id"],
            "name": best_plant["name"],
            "category": best_plant["category"],
            "sunlight": best_plant["sunlight"],
            "selling_price": best_plant["selling_price"],
            "stock_qty": best_plant["stock_qty"],
            "subtotal": best_plant["selling_price"] * qty,
        },
    }


def _extract_tool_results(response: Any) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    history = getattr(response, "automatic_function_calling_history", None) or []
    for content in history:
        for part in getattr(content, "parts", None) or []:
            fn_resp = getattr(part, "function_response", None)
            if fn_resp and getattr(fn_resp, "response", None):
                payload = fn_resp.response
                if isinstance(payload, dict) and "result" in payload and isinstance(payload["result"], dict):
                    results.append(payload["result"])
                elif isinstance(payload, dict):
                    results.append(payload)
    return results


def run_nursery_agent(user_message: str, chat_history: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Run Gemini 2.5 Flash with tool calling against `plants_sample.json`."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Export GEMINI_API_KEY in your environment or .env file."
        )

    client = genai.Client(api_key=api_key)

    contents: list[types.Content] = []
    for msg in (chat_history or [])[-6:]:
        role = "model" if msg.get("role") == "assistant" else "user"
        text = msg.get("content", "")
        if text:
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=text)]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_message)]))

    response = client.models.generate_content(
        model=MODEL_ID,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            tools=[
                recommend_bundle,
                generate_b2b_quote,
                get_vendor_profit_alerts,
                lookup_plant_variety,
            ],
            temperature=0.3,
        ),
    )

    return {
        "reply": response.text or "Here are the details from Sri Satyadeva Nursery.",
        "tool_results": _extract_tool_results(response),
    }
