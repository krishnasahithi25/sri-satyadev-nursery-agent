import React, { useState } from "react";
import { Check, RefreshCw, Tag, Truck } from "lucide-react";
import type { Plant, VendorProfitAlertsResult } from "../types";

interface VendorCopilotTabProps {
  vendorSummary: VendorProfitAlertsResult;
  plants: Plant[];
  approvedAlerts: {
    flashSale: boolean;
    sharedTruck: boolean;
  };
  onApproveAlert: (alertType: "flashSale" | "sharedTruck") => void;
  onRefreshAnalysis: () => Promise<void>;
  retentionNudgesCount: number;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export const VendorCopilotTab: React.FC<VendorCopilotTabProps> = ({
  vendorSummary,
  plants,
  approvedAlerts,
  onApproveAlert,
  onRefreshAnalysis,
  retentionNudgesCount,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const { kpis, flash_alert, truck_alert, pending_orders } = vendorSummary;

  const projectedProfit =
    kpis.sample_projected_profit +
    (approvedAlerts.flashSale
      ? flash_alert.suggested_combo.projected_profit_lift
      : 0) +
    (approvedAlerts.sharedTruck ? truck_alert.transport_savings : 0);

  const agingStockValue = approvedAlerts.flashSale
    ? Math.round(kpis.aging_stock_value * 0.65)
    : kpis.aging_stock_value;

  const truckUtilization = approvedAlerts.sharedTruck
    ? kpis.consolidated_truck_utilization_pct
    : kpis.truck_utilization_pct;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAnalysis();
    } finally {
      setRefreshing(false);
    }
  };

  const sortedInventory = [...plants].sort((a, b) => b.age_days - a.age_days);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#5B695E]">
            Sample Projected Profit
          </p>
          <p className="font-mono-nums text-2xl font-bold text-[#14532D] mt-1.5">
            {formatInr(projectedProfit)}
          </p>
          <p className="text-xs text-[#556358] mt-1">
            {approvedAlerts.flashSale || approvedAlerts.sharedTruck
              ? "Includes approved AI profit optimizations"
              : "Baseline from 3 pending B2B outstation orders"}
          </p>
        </div>

        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#5B695E]">
            Aging Stock Value
          </p>
          <p className="font-mono-nums text-2xl font-bold text-[#B45309] mt-1.5">
            {formatInr(agingStockValue)}
          </p>
          <p className="text-xs text-[#556358] mt-1">
            {flash_alert.affected_count} varieties &gt;15 days old &amp; &gt;40 qty
          </p>
        </div>

        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#5B695E]">
            Truck Utilization
          </p>
          <p className="font-mono-nums text-2xl font-bold text-[#161D18] mt-1.5">
            {truckUtilization}%
          </p>
          <p className="text-xs text-[#556358] mt-1">
            {approvedAlerts.sharedTruck
              ? "Consolidated Vijayawada dispatch active"
              : `Consolidate ${truck_alert.order_ids.join(" + ")} to reach ${kpis.consolidated_truck_utilization_pct}%`}
          </p>
        </div>

        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#5B695E]">
            Post-Sale Retention Nudges
          </p>
          <p className="font-mono-nums text-2xl font-bold text-[#14532D] mt-1.5">
            {retentionNudgesCount}
          </p>
          <p className="text-xs text-[#556358] mt-1">
            Scheduled Day 1, Day 15 Vermicompost &amp; Day 30 Neem reminders
          </p>
        </div>
      </section>

      {/* AI Profit Alerts Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#161D18]">
              AI-Generated Profit Alerts
            </h2>
            <p className="text-xs text-[#5B695E]">
              Live scan of Kadiyapulanka nursery age, stock depth, and highway truck loads
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4DDD1] bg-white hover:bg-[#FAFBF9] text-xs font-semibold text-[#161D18] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Scanning..." : "Rescan Inventory"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Alert 1: Flash Sale on Aging Stock */}
          <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EBEEE9]">
                <div>
                  <span className="text-xs font-medium text-[#B45309]">
                    Aging Inventory Alert · {flash_alert.affected_count} varieties
                  </span>
                  <h3 className="text-base font-semibold text-[#161D18] mt-1">
                    {flash_alert.title}
                  </h3>
                </div>
                <Tag className="w-5 h-5 text-[#B45309] shrink-0" />
              </div>

              <div className="divide-y divide-[#EBEEE9] my-3">
                {flash_alert.aging_plants.map((p) => (
                  <div
                    key={p.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-[#161D18]">{p.name}</span>
                      <span className="text-[#5B695E]"> · {p.age_days} days old</span>
                    </div>
                    <div className="font-mono-nums text-right">
                      <span className="text-[#161D18] font-medium">{p.stock_qty} qty</span>
                      <span className="text-[#5B695E]"> · {formatInr(p.stock_value)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#FAFBF9] border border-[#E5EAE3] p-3.5 text-xs space-y-1">
                <p className="font-semibold text-[#161D18]">
                  Suggested Combo: {flash_alert.suggested_combo.name}
                </p>
                <p className="text-[#556358]">
                  {flash_alert.suggested_combo.contents}
                </p>
                <p className="font-mono-nums text-[#14532D] font-semibold pt-1">
                  Flash Price {formatInr(flash_alert.suggested_combo.flash_price)} (was{" "}
                  {formatInr(flash_alert.suggested_combo.regular_price)}) · Preserved Margin{" "}
                  {flash_alert.suggested_combo.preserved_margin_pct}%
                </p>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#EBEEE9]">
              {approvedAlerts.flashSale ? (
                <div className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E6F2EA] border border-[#B8D8C2] text-[#14532D] text-xs font-semibold flex items-center justify-center gap-2">
                  <Check className="w-4 h-4" />
                  <span>
                    Approved &amp; Sent to 140 Buyers (+{formatInr(flash_alert.suggested_combo.projected_profit_lift)} profit lift)
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onApproveAlert("flashSale")}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Approve &amp; Send Flash Combo Deal
                </button>
              )}
            </div>
          </div>

          {/* Alert 2: Shared-Truck Route Consolidation */}
          <div id="routes" className="bg-white border border-[#E2E6DF] rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EBEEE9]">
                <div>
                  <span className="text-xs font-medium text-[#14532D]">
                    Shared-Truck Optimizer · NH-16 Corridor
                  </span>
                  <h3 className="text-base font-semibold text-[#161D18] mt-1">
                    {truck_alert.title}
                  </h3>
                </div>
                <Truck className="w-5 h-5 text-[#14532D] shrink-0" />
              </div>

              <div className="divide-y divide-[#EBEEE9] my-3">
                {truck_alert.orders.map((order) => (
                  <div key={order.order_id} className="py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#161D18]">
                        {order.order_id} · {order.buyer}
                      </span>
                      <span className="font-mono-nums font-semibold text-[#14532D]">
                        {order.truck_load_pct}% load
                      </span>
                    </div>
                    <p className="text-[#5B695E]">
                      {order.items_summary} · {order.dispatch_window}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#FAFBF9] border border-[#E5EAE3] p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-[#161D18]">
                  Combined Vijayawada Truck Load:{" "}
                  <span className="font-mono-nums text-[#14532D]">
                    {truck_alert.combined_load_pct}%
                  </span>{" "}
                  · Saves{" "}
                  <span className="font-mono-nums text-[#14532D]">
                    {formatInr(truck_alert.transport_savings)}
                  </span>
                </p>
                <p className="text-[#556358]">{truck_alert.vizag_backhaul_note}</p>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[#EBEEE9]">
              {approvedAlerts.sharedTruck ? (
                <div className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E6F2EA] border border-[#B8D8C2] text-[#14532D] text-xs font-semibold flex items-center justify-center gap-2">
                  <Check className="w-4 h-4" />
                  <span>
                    Approved &amp; Sent to Fleet Driver (Saved {formatInr(truck_alert.transport_savings)})
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onApproveAlert("sharedTruck")}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Approve &amp; Send Shared-Truck Dispatch
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Pending Outstation Orders & Nursery Inventory Ledger */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[#161D18] pb-3 border-b border-[#EBEEE9]">
            Pending Outstation Orders ({pending_orders.length})
          </h3>
          <div className="divide-y divide-[#EBEEE9] mt-2">
            {pending_orders.map((order) => (
              <div key={order.order_id} className="py-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#161D18]">
                    {order.order_id} · {order.delivery_city}
                  </span>
                  <span className="font-mono-nums font-semibold text-[#14532D]">
                    {formatInr(order.order_value)}
                  </span>
                </div>
                <p className="text-[#556358]">{order.buyer}</p>
                <p className="text-[#5B695E]">
                  {order.items_summary} · Profit{" "}
                  <span className="font-mono-nums text-[#161D18]">
                    {formatInr(order.estimated_profit)}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2E6DF] rounded-2xl p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold text-[#161D18] pb-3 border-b border-[#EBEEE9]">
            Nursery Stock &amp; Margin Ledger
          </h3>
          <table className="w-full text-left border-collapse mt-2 text-xs">
            <thead>
              <tr className="text-[#5B695E] border-b border-[#EBEEE9]">
                <th className="py-2 pr-3 font-medium">Plant</th>
                <th className="py-2 px-2 font-medium text-right">Stock</th>
                <th className="py-2 px-2 font-medium text-right">Age</th>
                <th className="py-2 px-2 font-medium text-right">Price</th>
                <th className="py-2 px-2 font-medium text-right">Margin</th>
                <th className="py-2 pl-2 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBEEE9]">
              {sortedInventory.map((plant) => {
                const isAging = plant.age_days > 15 && plant.stock_qty > 40;
                return (
                  <tr key={plant.id} className="hover:bg-[#FAFBF9]">
                    <td className="py-2.5 pr-3">
                      <span className="font-medium text-[#161D18]">
                        {plant.name}
                      </span>
                      <span className="block text-[11px] text-[#5B695E]">
                        {plant.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-nums text-[#161D18]">
                      {plant.stock_qty}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-nums text-[#161D18]">
                      {plant.age_days}d
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-nums text-[#161D18]">
                      {formatInr(plant.selling_price)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-nums font-medium text-[#14532D]">
                      {plant.margin_pct}%
                    </td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      <span
                        className={
                          isAging
                            ? "font-medium text-[#B45309]"
                            : "text-[#556358]"
                        }
                      >
                        {isAging ? "Aging >15d" : "Healthy"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
