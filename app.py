"""
Sri Satyadeva Nursery (Kadiyapulanka, Rajahmundry) — Mobile-Friendly Streamlit Prototype.
Two-tab interface:
  1. Buyer / B2B AI Chat
  2. Vendor Profit Copilot
"""

from __future__ import annotations

import os
from dotenv import load_dotenv
import streamlit as st

from agent import get_vendor_profit_alerts, load_nursery_data, run_nursery_agent

load_dotenv()

st.set_page_config(
    page_title="Sri Satyadeva Nursery · AI Copilot",
    page_icon="🌿",
    layout="centered",
    initial_sidebar_state="collapsed",
)

st.markdown(
    """
    <style>
      .stApp {
        background-color: #f7f8f6;
      }
      .block-container {
        max-width: 720px;
        padding-top: 1.25rem;
        padding-bottom: 3rem;
      }
      .nursery-card {
        background: #ffffff;
        border: 1px solid #e2e6df;
        border-radius: 14px;
        padding: 1rem 1.1rem;
        margin-bottom: 0.75rem;
      }
      .nursery-kpi {
        background: #ffffff;
        border: 1px solid #e2e6df;
        border-radius: 12px;
        padding: 0.85rem 1rem;
      }
      .kpi-label {
        font-size: 0.78rem;
        color: #526056;
        margin-bottom: 0.25rem;
      }
      .kpi-value {
        font-size: 1.45rem;
        font-weight: 700;
        color: #14532d;
        font-variant-numeric: tabular-nums;
      }
      .meta-line {
        font-size: 0.82rem;
        color: #5c6b60;
      }
    </style>
    """,
    unsafe_allow_html=True,
)

# Session state initialization
if "messages" not in st.session_state:
    st.session_state.messages = [
        {
            "role": "assistant",
            "content": (
                "Namaskaram! Welcome to **Sri Satyadeva Nursery**, Kadiyapulanka. "
                "Ask me for curated home/balcony plant kits or instant B2B bulk quotes with live stock & Rajahmundry transport estimates."
            ),
            "tool_results": [],
        }
    ]
if "cart" not in st.session_state:
    st.session_state.cart = []
if "approved_alerts" not in st.session_state:
    st.session_state.approved_alerts = {"flash_sale": False, "shared_truck": False}
if "pending_prompt" not in st.session_state:
    st.session_state.pending_prompt = None

# Header
st.markdown("### Sri Satyadeva Nursery")
st.markdown(
    "<div class='meta-line'>Kadiyapulanka, Rajahmundry · Direct Wholesale &amp; Retail Botanical Copilot</div>",
    unsafe_allow_html=True,
)
st.divider()

tab_buyer, tab_vendor = st.tabs(["Buyer / B2B AI Chat", "Vendor Profit Copilot"])


def _render_tool_card(res: dict, msg_idx: int, res_idx: int) -> None:
    tool_name = res.get("tool")
    if tool_name == "recommend_bundle":
        with st.container(border=True):
            st.markdown(
                f"**Curated {res['sunlight_matched'].replace('_', ' ').title()} Bundle** · "
                f"Total **₹{res['total_price']:,}** (Budget ₹{res['budget']:,})"
            )
            for item in res.get("items", []):
                kind = "Care Add-On" if item["type"] == "addon" else item["category"]
                st.markdown(
                    f"- **{item['qty']}x {item['name']}** ({kind}) — ₹{item['subtotal']:,} "
                    f"*(₹{item['unit_price']}/unit)*"
                )
            st.caption(
                f"Includes {res['addon_count']} high-margin care add-on(s) · Remaining budget: ₹{res['remaining_budget']:,}"
            )
            btn_key = f"cart_bundle_{msg_idx}_{res_idx}"
            if st.button("1-Tap Add Bundle to Cart", key=btn_key, use_container_width=True, type="primary"):
                st.session_state.cart.append(
                    {
                        "title": f"{res['sunlight_matched'].title()} Bundle ({len(res['items'])} items)",
                        "total": res["total_price"],
                    }
                )
                st.success(f"Added bundle (₹{res['total_price']:,}) to your order request!")

    elif tool_name == "generate_b2b_quote":
        with st.container(border=True):
            plant = res["plant"]
            t = res["transport"]
            st.markdown(
                f"**B2B Quote: {res['requested_qty']}x {plant['name']}** → {t['destination']}"
            )
            if res["stock_shortage"]:
                st.warning(res["restock_note"])
            else:
                st.info(res["restock_note"])

            c1, c2 = st.columns(2)
            c1.markdown(
                f"- Gross Plants: **₹{res['gross_plant_total']:,}**\n"
                f"- {res['discount_tier']}: **-₹{res['discount_amount']:,}**"
            )
            c2.markdown(
                f"- Net Plants: **₹{res['net_plant_total']:,}**\n"
                f"- Transport ({t['distance_km']} km): **₹{t['transport_cost']:,}**"
            )
            st.markdown(f"**Grand Total: ₹{res['grand_total']:,}** · Vendor Profit: ₹{res['vendor_profit']:,} ({res['vendor_margin_pct']}%)")

            btn_key = f"cart_quote_{msg_idx}_{res_idx}"
            if st.button("1-Tap Request B2B Quote", key=btn_key, use_container_width=True, type="primary"):
                st.session_state.cart.append(
                    {
                        "title": f"B2B Quote: {res['requested_qty']}x {plant['name']} ({t['destination']})",
                        "total": res["grand_total"],
                    }
                )
                st.success(
                    f"Quote request logged for {res['requested_qty']}x {plant['name']} to {t['destination']} (₹{res['grand_total']:,})."
                )


def _handle_user_query(prompt_text: str) -> None:
    st.session_state.messages.append({"role": "user", "content": prompt_text, "tool_results": []})
    history_payload = [
        {"role": m["role"], "content": m["content"]} for m in st.session_state.messages[:-1]
    ]
    try:
        result = run_nursery_agent(prompt_text, chat_history=history_payload)
        st.session_state.messages.append(
            {
                "role": "assistant",
                "content": result["reply"],
                "tool_results": result.get("tool_results", []),
            }
        )
    except Exception as exc:
        st.session_state.messages.append(
            {
                "role": "assistant",
                "content": f"Unable to reach Gemini API: {exc}",
                "tool_results": [],
            }
        )


with tab_buyer:
    st.caption("Quick test prompts:")
    q1, q2, q3 = st.columns(3)
    if q1.button("Balcony plants under ₹1500", use_container_width=True):
        st.session_state.pending_prompt = "Balcony plants under ₹1500"
    if q2.button("200 shade plants for Vijayawada", use_container_width=True):
        st.session_state.pending_prompt = "200 shade plants for Vijayawada apartment"
    if q3.button("Low-maintenance indoor kit", use_container_width=True):
        st.session_state.pending_prompt = "Low-maintenance indoor kit under ₹1800"

    if st.session_state.pending_prompt:
        pending = st.session_state.pending_prompt
        st.session_state.pending_prompt = None
        with st.spinner("Checking Kadiyapulanka stock & margins..."):
            _handle_user_query(pending)
        st.rerun()

    if st.session_state.cart:
        total_cart = sum(item["total"] for item in st.session_state.cart)
        with st.expander(f"Active Cart / Quote Requests ({len(st.session_state.cart)}) · ₹{total_cart:,}", expanded=False):
            for idx, entry in enumerate(st.session_state.cart, start=1):
                st.write(f"{idx}. **{entry['title']}** — ₹{entry['total']:,}")
            if st.button("Clear Requests", key="clear_cart"):
                st.session_state.cart = []
                st.rerun()

    for m_idx, msg in enumerate(st.session_state.messages):
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])
            for r_idx, res in enumerate(msg.get("tool_results", [])):
                _render_tool_card(res, m_idx, r_idx)

    if user_input := st.chat_input("Ask for plant bundles, bulk quotes, or delivery estimates..."):
        with st.spinner("Checking Kadiyapulanka stock & margins..."):
            _handle_user_query(user_input)
        st.rerun()


with tab_vendor:
    vendor_data = get_vendor_profit_alerts()
    kpis = vendor_data["kpis"]
    flash = vendor_data["flash_alert"]
    truck = vendor_data["truck_alert"]

    flash_approved = st.session_state.approved_alerts["flash_sale"]
    truck_approved = st.session_state.approved_alerts["shared_truck"]

    projected_profit = kpis["sample_projected_profit"]
    if flash_approved:
        projected_profit += flash["suggested_combo"]["projected_profit_lift"]
    if truck_approved:
        projected_profit += truck["transport_savings"]

    truck_util = (
        kpis["consolidated_truck_utilization_pct"]
        if truck_approved
        else kpis["truck_utilization_pct"]
    )
    aging_value = (
        int(round(kpis["aging_stock_value"] * 0.65))
        if flash_approved
        else kpis["aging_stock_value"]
    )

    k1, k2, k3 = st.columns(3)
    k1.markdown(
        f"<div class='nursery-kpi'><div class='kpi-label'>Sample Projected Profit</div>"
        f"<div class='kpi-value'>₹{projected_profit:,}</div></div>",
        unsafe_allow_html=True,
    )
    k2.markdown(
        f"<div class='nursery-kpi'><div class='kpi-label'>Aging Stock Value</div>"
        f"<div class='kpi-value'>₹{aging_value:,}</div></div>",
        unsafe_allow_html=True,
    )
    k3.markdown(
        f"<div class='nursery-kpi'><div class='kpi-label'>Truck Utilization</div>"
        f"<div class='kpi-value'>{truck_util}%</div></div>",
        unsafe_allow_html=True,
    )

    st.markdown("#### AI-Generated Profit Alerts")

    # Alert 1: Flash Sale on Aging Stock
    with st.container(border=True):
        st.markdown(f"**{flash['title']}**")
        st.caption(
            f"{flash['affected_count']} varieties aged >15 days with >40 units in stock"
        )
        for p in flash["aging_plants"]:
            st.markdown(
                f"- **{p['name']}**: {p['stock_qty']} units · {p['age_days']} days old · Value ₹{p['stock_value']:,}"
            )
        combo = flash["suggested_combo"]
        st.markdown(
            f"**Suggested Combo:** {combo['name']} ({combo['contents']}) — "
            f"Flash Price **₹{combo['flash_price']:,}** (was ₹{combo['regular_price']:,}) · "
            f"Preserved Margin **{combo['preserved_margin_pct']}%**"
        )
        if flash_approved:
            st.success(
                f"Flash Deal Approved & Broadcast to 140 local buyers (+₹{combo['projected_profit_lift']:,} projected profit)."
            )
        else:
            if st.button("Approve & Send Flash Deal", key="approve_flash", type="primary", use_container_width=True):
                st.session_state.approved_alerts["flash_sale"] = True
                st.rerun()

    # Alert 2: Shared-Truck Route Consolidation
    with st.container(border=True):
        st.markdown(f"**{truck['title']}**")
        st.caption(
            f"Combine {len(truck['orders'])} Vijayawada dispatches tomorrow 6:00 AM · Save ₹{truck['transport_savings']:,}"
        )
        for o in truck["orders"]:
            st.markdown(
                f"- **{o['order_id']}** ({o['buyer']}): {o['items_summary']} · Load {o['truck_load_pct']}%"
            )
        st.info(
            f"Combined Vijayawada Truck Load: **{truck['combined_load_pct']}%** · {truck['vizag_backhaul_note']}"
        )
        if truck_approved:
            st.success("Shared-Truck Dispatch Approved & Route Manifest Sent to Driver.")
        else:
            if st.button("Approve & Send Truck Dispatch", key="approve_truck", type="primary", use_container_width=True):
                st.session_state.approved_alerts["shared_truck"] = True
                st.rerun()

    if not os.environ.get("GEMINI_API_KEY"):
        st.caption("Tip: Set GEMINI_API_KEY in your environment to enable live Gemini 2.5 Flash chat on Tab 1.")
