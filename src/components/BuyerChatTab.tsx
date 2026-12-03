import React, { useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Camera,
  Check,
  PackageCheck,
  Send,
  ShoppingBag,
  Sprout,
  Stethoscope,
  Truck,
  X,
  AlertTriangle,
} from "lucide-react";
import type {
  Addon,
  BrowseCategoryResult,
  CartEntry,
  ChatMessage,
  GenerateB2bQuoteResult,
  Plant,
  PlantDoctorDiagnosisResult,
  PlantInquiryResult,
  RecommendBundleResult,
  ToolResult,
} from "../types";

import type { OrderConfirmation } from "../App";

interface BuyerChatTabProps {
  plants: Plant[];
  addons: Addon[];
  messages: ChatMessage[];
  isLoading: boolean;
  onSendMessage: (prompt: string) => void;
  onAnalyzePhoto: (
    imageDataUrl: string,
    mimeType: string,
    prompt: string,
    fileName?: string
  ) => void;
  cart: CartEntry[];
  onAddToCart: (entry: Omit<CartEntry, "id">) => void;
  onRemoveFromCart: (id: string) => void;
  onPlaceOrder: () => void;
  orderConfirmation: OrderConfirmation | null;
  careTimelineOrder: OrderConfirmation | null;
  onDismissConfirmation: () => void;
  onDismissCareTimeline: () => void;
}

const QUICK_PROMPTS = [
  "Balcony plants under ₹1500",
  "200 shade plants for Vijayawada apartment",
  "Low-maintenance indoor kit",
];

const FEATURED_IMAGES = [
  {
    src: "/src/assets/images/areca_palm_ceramic_pot_1796192762496.jpg",
    title: "Areca Palm + Ceramic Pot",
    meta: "Shade / Indoor · ₹430 Combo",
  },
  {
    src: "/src/assets/images/bougainvillea_bloom_nursery_1796192761646.jpg",
    title: "Kadiyapulanka Bougainvillea",
    meta: "Full Sun · ₹120/plant",
  },
  {
    src: "/src/assets/images/nursery_care_kit_bundle_1796192769462.jpg",
    title: "Organic Nursery Care Kit",
    meta: "Cocopeat + Vermicompost + Neem",
  },
];

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

async function readAndResizePlantPhoto(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  name: string;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawDataUrl;
    });

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    if (scale >= 1 && file.size <= 1_200_000) {
      return {
        dataUrl: rawDataUrl,
        mimeType: file.type || "image/jpeg",
        name: file.name,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        dataUrl: rawDataUrl,
        mimeType: file.type || "image/jpeg",
        name: file.name,
      };
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const compressedUrl = canvas.toDataURL("image/jpeg", 0.84);
    return {
      dataUrl: compressedUrl,
      mimeType: "image/jpeg",
      name: file.name,
    };
  } catch {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type || "image/jpeg",
      name: file.name,
    };
  }
}

export const BuyerChatTab: React.FC<BuyerChatTabProps> = ({
  plants,
  addons,
  messages,
  isLoading,
  onSendMessage,
  onAnalyzePhoto,
  cart,
  onAddToCart,
  onRemoveFromCart,
  onPlaceOrder,
  orderConfirmation,
  careTimelineOrder,
  onDismissConfirmation,
  onDismissCareTimeline,
}) => {
  const [input, setInput] = useState("");
  const [sunlightFilter, setSunlightFilter] = useState<
    "all" | "indoor" | "shade" | "full_sun"
  >("all");
  const [addedKeys, setAddedKeys] = useState<Record<string, boolean>>({});
  const [simulatedNotification, setSimulatedNotification] = useState<
    "none" | "day15" | "day30"
  >("none");
  const [pendingPhoto, setPendingPhoto] = useState<{
    dataUrl: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith("image/")) {
      setPhotoError("Please select a JPG, PNG, or WebP plant photo.");
      return;
    }
    try {
      const prepared = await readAndResizePlantPhoto(file);
      setPendingPhoto(prepared);
    } catch {
      setPhotoError("Could not load that image. Please try another photo.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const trimmed = input.trim();
    if (pendingPhoto) {
      const photoToSend = pendingPhoto;
      setPendingPhoto(null);
      setPhotoError(null);
      setInput("");
      onAnalyzePhoto(
        photoToSend.dataUrl,
        photoToSend.mimeType,
        trimmed,
        photoToSend.name
      );
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
      return;
    }

    if (!trimmed) return;
    setInput("");
    onSendMessage(trimmed);
    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const handleQuickPrompt = (prompt: string) => {
    if (isLoading) return;
    onSendMessage(prompt);
    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const triggerAdd = (
    key: string,
    entry: Omit<CartEntry, "id">
  ) => {
    onAddToCart(entry);
    setAddedKeys((prev) => ({ ...prev, [key]: true }));
  };

  const filteredPlants =
    sunlightFilter === "all"
      ? plants
      : plants.filter((p) => p.sunlight === sunlightFilter);

  const renderBundleCard = (
    res: RecommendBundleResult,
    keyId: string
  ) => {
    const isAdded = Boolean(addedKeys[keyId]);
    return (
      <div
        key={keyId}
        className="mt-3 rounded-xl border border-[#DCE3DA] bg-[#FAFBF9] p-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#E5EAE3]">
          <div>
            <h4 className="text-sm font-semibold text-[#161D18]">
              Curated {res.sunlight_matched.replace("_", " ")} bundle
            </h4>
            <p className="text-xs text-[#556358] mt-0.5">
              {res.items.length} items · {res.addon_count} high-margin care add-on(s) included
            </p>
          </div>
          <div className="text-right">
            <span className="font-mono-nums text-base font-bold text-[#14532D]">
              {formatInr(res.total_price)}
            </span>
            <p className="text-xs text-[#556358] font-mono-nums">
              Budget {formatInr(res.budget)}
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#EBEEE9] my-2">
          {res.items.map((item) => (
            <div
              key={`${keyId}-${item.id}`}
              className="py-2 flex items-center justify-between gap-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-[#161D18] truncate">
                  {item.qty} × {item.name}
                </p>
                <p className="text-xs text-[#5B695E]">
                  {item.type === "addon" ? "Care Add-On" : item.category} ·{" "}
                  <span className="font-mono-nums">{formatInr(item.unit_price)}/unit</span>
                </p>
              </div>
              <span className="font-mono-nums text-sm font-semibold text-[#161D18] shrink-0">
                {formatInr(item.subtotal)}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-[#E5EAE3] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-[#556358]">
            Remaining budget:{" "}
            <span className="font-mono-nums font-medium text-[#161D18]">
              {formatInr(res.remaining_budget)}
            </span>{" "}
            · Nursery margin:{" "}
            <span className="font-mono-nums font-medium text-[#14532D]">
              {res.blended_margin_pct}%
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerAdd(keyId, {
                title: `${res.sunlight_matched.replace("_", " ")} Bundle (${res.items.length} items)`,
                subtitle: res.items.map((i) => `${i.qty}x ${i.name}`).join(", "),
                amount: res.total_price,
                kind: "bundle",
              })
            }
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAdded
                ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                : "bg-[#14532D] text-white hover:bg-[#166534]"
            }`}
          >
            {isAdded ? (
              <>
                <Check className="w-4 h-4" />
                Added to Order Request
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                1-Tap Add to Cart
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderB2bQuoteCard = (
    res: GenerateB2bQuoteResult,
    keyId: string
  ) => {
    const isAdded = Boolean(addedKeys[keyId]);
    return (
      <div
        key={keyId}
        className="mt-3 rounded-xl border border-[#DCE3DA] bg-[#FAFBF9] p-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#E5EAE3]">
          <div>
            <h4 className="text-sm font-semibold text-[#161D18]">
              B2B Bulk Quote · {res.requested_qty} × {res.plant.name}
            </h4>
            <p className="text-xs text-[#556358] mt-0.5">
              {res.transport.origin} → {res.transport.destination} ({res.transport.distance_km} km · ~{res.transport.estimated_transit_hrs}h transit)
            </p>
          </div>
          <div className="text-right">
            <span className="font-mono-nums text-base font-bold text-[#14532D]">
              {formatInr(res.grand_total)}
            </span>
            <p className="text-xs text-[#556358]">All-inclusive delivered</p>
          </div>
        </div>

        <div
          className={`mt-3 rounded-lg px-3 py-2.5 text-xs flex items-start gap-2 border ${
            res.stock_shortage
              ? "bg-[#FEF3C7]/60 border-[#F59E0B]/40 text-[#92400E]"
              : "bg-[#ECFDF5]/80 border-[#A7F3D0] text-[#065F46]"
          }`}
        >
          {res.stock_shortage ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <PackageCheck className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <span className="font-semibold">
              {res.stock_shortage ? "Stock Shortfall Flagged: " : "Live Stock Verified: "}
            </span>
            <span>{res.restock_note}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 text-xs border-b border-[#E5EAE3]">
          <div>
            <p className="text-[#5B695E]">Gross Plants</p>
            <p className="font-mono-nums font-semibold text-[#161D18] mt-0.5">
              {formatInr(res.gross_plant_total)}
            </p>
          </div>
          <div>
            <p className="text-[#5B695E]">Bulk Discount ({res.discount_pct}%)</p>
            <p className="font-mono-nums font-semibold text-[#14532D] mt-0.5">
              -{formatInr(res.discount_amount)}
            </p>
          </div>
          <div>
            <p className="text-[#5B695E]">Net Plants</p>
            <p className="font-mono-nums font-semibold text-[#161D18] mt-0.5">
              {formatInr(res.net_plant_total)}
            </p>
          </div>
          <div>
            <p className="text-[#5B695E]">Rajahmundry Freight</p>
            <p className="font-mono-nums font-semibold text-[#161D18] mt-0.5">
              {formatInr(res.transport.transport_cost)}
            </p>
          </div>
        </div>

        <div className="pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-[#556358]">
            {res.discount_tier} · Vendor Profit:{" "}
            <span className="font-mono-nums font-medium text-[#14532D]">
              {formatInr(res.vendor_profit)} ({res.vendor_margin_pct}%)
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerAdd(keyId, {
                title: `B2B Quote: ${res.requested_qty}x ${res.plant.name}`,
                subtitle: `Delivery to ${res.transport.destination} (${res.discount_pct}% bulk off)`,
                amount: res.grand_total,
                kind: "b2b_quote",
              })
            }
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAdded
                ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                : "bg-[#14532D] text-white hover:bg-[#166534]"
            }`}
          >
            {isAdded ? (
              <>
                <Check className="w-4 h-4" />
                Quote Request Confirmed
              </>
            ) : (
              <>
                <Truck className="w-4 h-4" />
                1-Tap Request Quote
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderPlantInquiryCard = (
    res: PlantInquiryResult,
    keyId: string
  ) => {
    const preOrderKey = `${keyId}-preorder`;
    const matchKey = `${keyId}-match`;
    const isPreOrdered = Boolean(addedKeys[preOrderKey]);
    const isMatchAdded = Boolean(addedKeys[matchKey]);
    const match = res.closest_match;

    return (
      <div
        key={keyId}
        className="mt-3 rounded-xl border border-[#DCE3DA] bg-[#FAFBF9] p-4 space-y-3"
      >
        {!res.exact_variant_in_stock && (
          <div className="rounded-lg px-3 py-2.5 text-xs bg-[#FEF3C7]/60 border border-[#F59E0B]/40 text-[#92400E] space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {res.requested_label} ({res.requested_qty} units) — Not in Live Catalog
                </p>
                <p className="mt-0.5">
                  {res.sourcing_eta} is available through our partner blocks.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                triggerAdd(preOrderKey, {
                  title: `Pre-Order: ${res.requested_qty} × ${res.requested_label}`,
                  subtitle: res.sourcing_eta,
                  amount: match.subtotal,
                  kind: "pre_order",
                })
              }
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                isPreOrdered
                  ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                  : "bg-[#92400E] text-white hover:bg-[#78350F]"
              }`}
            >
              {isPreOrdered ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Variety Pre-Order Added
                </>
              ) : (
                <>
                  <Sprout className="w-3.5 h-3.5" />
                  Pre-Order / Request Variety
                </>
              )}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#556358]">
              {res.exact_variant_in_stock ? "In-Stock Variety" : "Closest In-Stock Match"}
            </p>
            <h4 className="text-sm font-semibold text-[#161D18] mt-0.5">
              {match.name}
            </h4>
            <p className="text-xs text-[#5B695E] mt-0.5">
              {match.category} · {match.sunlight.replace("_", " ")} sunlight ·{" "}
              <span className="font-mono-nums">{match.stock_qty} in stock</span>
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="font-mono-nums text-base font-bold text-[#14532D]">
              {formatInr(match.selling_price)}/unit
            </span>
            <p className="font-mono-nums text-xs text-[#556358]">
              {res.requested_qty} units: {formatInr(match.subtotal)}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5EAE3] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {res.alternative_matches.length > 0 && (
            <p className="text-xs text-[#5B695E]">
              Also in stock:{" "}
              {res.alternative_matches
                .map((alt) => `${alt.name} (${formatInr(alt.selling_price)})`)
                .join(" · ")}
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              triggerAdd(matchKey, {
                title: `${res.requested_qty} × ${match.name}`,
                subtitle: `${match.category} · ${match.sunlight.replace("_", " ")}`,
                amount: match.subtotal,
                kind: "item",
              })
            }
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isMatchAdded
                ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                : "bg-[#14532D] text-white hover:bg-[#166534]"
            }`}
          >
            {isMatchAdded ? (
              <>
                <Check className="w-4 h-4" />
                Added to Requests
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                Add {res.requested_qty}× In-Stock Match
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderBrowseCategoryCard = (
    res: BrowseCategoryResult,
    keyId: string
  ) => {
    const sunlightDisplay: Record<string, string> = {
      full_sun: "Full Sun",
      shade: "Shade",
      indoor: "Indoor",
    };

    return (
      <div
        key={keyId}
        className="mt-3 rounded-xl border border-[#DCE3DA] bg-[#FAFBF9] p-4"
      >
        <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[#E5EAE3]">
          <h4 className="text-sm font-semibold text-[#161D18]">
            {res.category_label}
          </h4>
          <span className="font-mono-nums text-xs text-[#556358]">
            {res.items.length} options
          </span>
        </div>

        <div className="divide-y divide-[#EBEEE9] mt-1">
          {res.items.map((item) => {
            const itemKey = `${keyId}-${item.id}`;
            const isAdded = Boolean(addedKeys[itemKey]);
            const lightLabel =
              sunlightDisplay[item.sunlight] || item.sunlight.replace("_", " ");

            return (
              <div
                key={item.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161D18] truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-[#5B695E] mt-0.5">
                    <span>{item.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-medium text-[#14532D]">{lightLabel}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono-nums">{item.stock_qty} in stock</span>
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono-nums text-sm font-bold text-[#161D18]">
                    {formatInr(item.selling_price)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerAdd(itemKey, {
                        title: `1 × ${item.name}`,
                        subtitle: `${item.category} · ${lightLabel}`,
                        amount: item.selling_price,
                        kind: "item",
                      })
                    }
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAdded
                        ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                        : "bg-[#14532D] text-white hover:bg-[#166534]"
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Add to Cart</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderPlantDoctorCard = (
    res: PlantDoctorDiagnosisResult,
    keyId: string
  ) => {
    const isAdded = Boolean(addedKeys[keyId]);
    const treatment = res.recommended_treatment;

    return (
      <div
        key={keyId}
        className="mt-3 rounded-xl border border-[#DCE3DA] bg-[#FAFBF9] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-[#E5EAE3]">
          <div className="flex items-center gap-1.5">
            <Stethoscope className="w-4 h-4 text-[#14532D] shrink-0" />
            <h4 className="text-sm font-semibold text-[#161D18]">
              Recommended Treatment
            </h4>
          </div>
          <span className="text-xs font-medium text-[#92400E]">
            {res.issue_title}
          </span>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#161D18]">
              {treatment.name}
            </p>
            <p className="text-xs text-[#5B695E] mt-0.5">
              {treatment.category} ·{" "}
              <span className="font-mono-nums">{treatment.stock_qty} in stock</span>
            </p>
            <p className="text-xs text-[#556358] mt-1.5 leading-relaxed">
              {treatment.reason}
            </p>
          </div>
          <span className="font-mono-nums text-base font-bold text-[#14532D] shrink-0">
            {formatInr(treatment.selling_price)}
          </span>
        </div>

        <div className="pt-2.5 border-t border-[#E5EAE3] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <span className="text-xs text-[#556358]">
            Kadiyapulanka Care Pair ·{" "}
            <span className="font-mono-nums font-medium text-[#14532D]">
              {treatment.margin_pct}% margin
            </span>
          </span>
          <button
            type="button"
            onClick={() =>
              triggerAdd(keyId, {
                title: `1 × ${treatment.name}`,
                subtitle: `AI Plant Doctor (${res.issue_title})`,
                amount: treatment.selling_price,
                kind: "item",
              })
            }
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAdded
                ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                : "bg-[#14532D] text-white hover:bg-[#166534]"
            }`}
          >
            {isAdded ? (
              <>
                <Check className="w-4 h-4" />
                <span>Treatment Added to Cart</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                <span>Add Treatment to Cart</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderToolResult = (res: ToolResult, msgId: string, idx: number) => {
    const keyId = `${msgId}-${idx}`;
    if (res.tool === "recommend_bundle") {
      return renderBundleCard(res, keyId);
    }
    if (res.tool === "generate_b2b_quote") {
      return renderB2bQuoteCard(res, keyId);
    }
    if (res.tool === "lookup_plant_variety") {
      return renderPlantInquiryCard(res, keyId);
    }
    if (res.tool === "browse_category") {
      return renderBrowseCategoryCard(res, keyId);
    }
    if (res.tool === "diagnose_plant_photo") {
      return renderPlantDoctorCard(res, keyId);
    }
    return null;
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Conversational Assistant Column */}
      <section className="lg:col-span-7 bg-white border border-[#E2E6DF] rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#EBEEE9] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#161D18]">
              Buyer &amp; B2B Quote Assistant
            </h2>
            <p className="text-xs text-[#5B695E] mt-0.5">
              Live Kadiyapulanka inventory · Margin-smart bundling · Rajahmundry freight estimates
            </p>
          </div>
          <span className="text-xs font-medium text-[#14532D]">
            Gemini 2.5 Flash
          </span>
        </div>

        {/* Quick-Test Prompt Buttons */}
        <div className="px-5 py-3 bg-[#FAFBF9] border-b border-[#EBEEE9]">
          <p className="text-xs font-medium text-[#5B695E] mb-2">
            Quick test scenarios
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickPrompt(prompt)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D4DDD1] bg-white hover:bg-[#EEF2EC] text-xs font-medium text-[#161D18] transition-colors text-left cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Stream */}
        <div className="p-5 space-y-4 max-h-[540px] overflow-y-auto">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[#14532D] text-white"
                    : msg.isError
                    ? "bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]"
                    : "bg-[#F4F6F3] text-[#161D18] border border-[#E5EAE3]"
                }`}
              >
                {msg.imagePreview && (
                  <div className="mb-2.5 overflow-hidden rounded-xl border border-white/20 bg-black/10">
                    <img
                      src={msg.imagePreview}
                      alt={msg.imageName || "Uploaded plant leaf photo"}
                      className="max-h-44 w-full object-cover"
                    />
                  </div>
                )}
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {msg.toolResults?.map((res, idx) =>
                  renderToolResult(res, msg.id, idx)
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 text-sm bg-[#F4F6F3] border border-[#E5EAE3] text-[#556358]">
                Checking live nursery inventory, bulk tiers, and plant health...
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Pending AI Plant Doctor Photo Preview */}
        {(pendingPhoto || photoError) && (
          <div className="px-4 py-2.5 border-t border-[#EBEEE9] bg-[#FAFBF9]">
            {photoError ? (
              <p className="text-xs text-[#991B1B]">{photoError}</p>
            ) : pendingPhoto ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={pendingPhoto.dataUrl}
                    alt={pendingPhoto.name || "Selected plant photo"}
                    className="w-11 h-11 rounded-lg object-cover border border-[#D4DDD1] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#14532D] flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                      <span>AI Plant Doctor · Photo ready</span>
                    </p>
                    <p className="text-[11px] text-[#5B695E] truncate">
                      {pendingPhoto.name} — add an optional note or tap Diagnose
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingPhoto(null)}
                  aria-label="Remove attached photo"
                  className="p-1.5 rounded-lg text-[#748277] hover:text-[#161D18] hover:bg-[#EEF2EC] shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* Chat Input + Camera / Photo Upload */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-[#EBEEE9] bg-white flex items-center gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload plant or leaf photo"
          />
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            title="AI Plant Doctor: Upload leaf or plant photo"
            aria-label="Upload plant photo for AI Plant Doctor diagnosis"
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
              pendingPhoto
                ? "border-[#14532D] bg-[#E6F2EA] text-[#14532D]"
                : "border-[#D4DDD1] bg-[#FAFBF9] hover:bg-[#EEF2EC] text-[#161D18]"
            }`}
          >
            <Camera className="w-4 h-4 text-[#14532D]" />
            <span className="hidden sm:inline">Plant Doctor</span>
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              pendingPhoto
                ? "Optional: e.g. Why are my leaves turning yellow?"
                : "Ask for bundles, 200+ quotes, or upload a leaf photo..."
            }
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-[#D4DDD1] bg-[#FAFBF9] text-sm text-[#161D18] placeholder:text-[#748277] focus:outline-none focus:border-[#14532D]"
          />
          <button
            type="submit"
            disabled={isLoading || (!input.trim() && !pendingPhoto)}
            aria-label="Send message"
            className="min-h-[44px] px-4 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-45 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{pendingPhoto ? "Diagnose" : "Send"}</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Right Column: Active Cart + Nursery Catalog */}
      <aside id="catalog" className="lg:col-span-5 space-y-5">
        {/* Active Quote / Cart Requests */}
        <div
          id="order-quote-requests"
          className="scroll-mt-6 bg-white border border-[#E2E6DF] rounded-2xl p-5"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EBEEE9]">
            <h3 className="text-sm font-semibold text-[#161D18]">
              Order &amp; Quote Requests ({cart.length})
            </h3>
            <span className="font-mono-nums text-sm font-bold text-[#14532D]">
              {formatInr(cartTotal)}
            </span>
          </div>
          {orderConfirmation && cart.length === 0 ? (
            <div className="mt-3 rounded-xl border border-[#B8D8C2] bg-[#E6F2EA] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Order &amp; Quote Request Confirmed</span>
                </div>
                <span className="font-mono-nums text-xs font-semibold text-[#14532D]">
                  {orderConfirmation.orderRef}
                </span>
              </div>
              <p className="text-xs text-[#1D4B2C] leading-relaxed">
                Received {orderConfirmation.itemCount} item(s) totaling{" "}
                <span className="font-mono-nums font-semibold">
                  {formatInr(orderConfirmation.totalAmount)}
                </span>{" "}
                at {orderConfirmation.confirmedAt}. Our Kadiyapulanka nursery desk will confirm stock &amp; dispatch shortly.
              </p>
              <button
                type="button"
                onClick={onDismissConfirmation}
                className="text-xs font-medium text-[#14532D] underline hover:no-underline cursor-pointer"
              >
                Dismiss confirmation
              </button>
            </div>
          ) : cart.length === 0 ? (
            <p className="text-xs text-[#5B695E] pt-3">
              Tap &ldquo;1-Tap Add to Cart&rdquo; or &ldquo;1-Tap Request Quote&rdquo; on any AI recommendation, or add plants directly below.
            </p>
          ) : (
            <>
              <div className="divide-y divide-[#EBEEE9] mt-2">
                {cart.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#161D18] truncate">
                        {entry.title}
                      </p>
                      <p className="text-xs text-[#5B695E] truncate">
                        {entry.subtitle}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-nums text-sm font-semibold text-[#161D18]">
                        {formatInr(entry.amount)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(entry.id)}
                        className="text-xs text-[#748277] hover:text-[#991B1B] cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 mt-2 border-t border-[#EBEEE9]">
                <button
                  type="button"
                  onClick={onPlaceOrder}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Place Order / Confirm Quote ({formatInr(cartTotal)})</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Post-Purchase Scheduled Care & Re-Order Timeline Card */}
        {careTimelineOrder && (
          <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EBEEE9]">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#161D18]">
                  <CalendarClock className="w-4 h-4 text-[#14532D] shrink-0" />
                  <h3>Scheduled Care &amp; Re-Order Timeline</h3>
                </div>
                <p className="text-xs text-[#5B695E] mt-1">
                  Order <span className="font-mono-nums font-medium">{careTimelineOrder.orderRef}</span> ·{" "}
                  {careTimelineOrder.purchasedItems.slice(0, 2).join(", ")}
                  {careTimelineOrder.purchasedItems.length > 2
                    ? ` +${careTimelineOrder.purchasedItems.length - 2} more`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimulatedNotification("none");
                  onDismissCareTimeline();
                }}
                className="text-xs text-[#748277] hover:text-[#161D18] shrink-0 cursor-pointer"
              >
                Hide
              </button>
            </div>

            <div className="divide-y divide-[#EBEEE9]">
              {/* Day 1 */}
              <div className="pb-3 space-y-1">
                <p className="text-xs font-semibold text-[#14532D]">
                  Day 1 · Transplant &amp; Root Settling Care
                </p>
                <p className="text-xs text-[#556358] leading-relaxed">
                  Water deeply once after potting and keep in bright indirect light for 48 hours while roots settle in Kadiyapulanka soil mix.
                </p>
              </div>

              {/* Day 15 */}
              <div className="py-3 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-[#161D18]">
                    Day 15 · Organic Fertilizer Reminder
                  </p>
                  <p className="text-xs text-[#556358] mt-0.5 leading-relaxed">
                    Top-dress each pot with 150g vermicompost to accelerate fresh leaf shoots and bud formation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    triggerAdd(`timeline-vermicompost-${careTimelineOrder.orderRef}`, {
                      title: "1 × Vermicompost 5kg",
                      subtitle: `Day 15 Care Reorder (${careTimelineOrder.orderRef})`,
                      amount: 180,
                      kind: "item",
                    })
                  }
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    addedKeys[`timeline-vermicompost-${careTimelineOrder.orderRef}`]
                      ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                      : "bg-[#EEF2EC] text-[#14532D] hover:bg-[#E1E8DE]"
                  }`}
                >
                  {addedKeys[`timeline-vermicompost-${careTimelineOrder.orderRef}`] ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Vermicompost Added</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Reorder Vermicompost ₹180</span>
                    </>
                  )}
                </button>
              </div>

              {/* Day 30 */}
              <div className="pt-3 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-[#161D18]">
                    Day 30 · Pest Shield Reminder
                  </p>
                  <p className="text-xs text-[#556358] mt-0.5 leading-relaxed">
                    Spray diluted cold-pressed neem oil under leaves in early morning to prevent aphids and mealybugs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    triggerAdd(`timeline-neem-${careTimelineOrder.orderRef}`, {
                      title: "1 × Neem Oil Care Kit",
                      subtitle: `Day 30 Pest Shield Reorder (${careTimelineOrder.orderRef})`,
                      amount: 220,
                      kind: "item",
                    })
                  }
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    addedKeys[`timeline-neem-${careTimelineOrder.orderRef}`]
                      ? "bg-[#E6F2EA] text-[#14532D] border border-[#B8D8C2]"
                      : "bg-[#EEF2EC] text-[#14532D] hover:bg-[#E1E8DE]"
                  }`}
                >
                  {addedKeys[`timeline-neem-${careTimelineOrder.orderRef}`] ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Neem Oil Kit Added</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Reorder Neem Oil Kit ₹220</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Simulate Day 15 / Day 30 Notification Preview Toggle */}
            <div className="pt-3 border-t border-[#EBEEE9] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#556358] inline-flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#14532D]" />
                  <span>Simulate Day 15 / Day 30 Notification</span>
                </span>
                <div className="inline-flex items-center gap-1 p-0.5 bg-[#F2F4F0] rounded-lg">
                  <button
                    type="button"
                    onClick={() =>
                      setSimulatedNotification((prev) =>
                        prev === "day15" ? "none" : "day15"
                      )
                    }
                    className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      simulatedNotification === "day15"
                        ? "bg-white text-[#14532D] shadow-xs"
                        : "text-[#5B695E] hover:text-[#161D18]"
                    }`}
                  >
                    Day 15
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSimulatedNotification((prev) =>
                        prev === "day30" ? "none" : "day30"
                      )
                    }
                    className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      simulatedNotification === "day30"
                        ? "bg-white text-[#14532D] shadow-xs"
                        : "text-[#5B695E] hover:text-[#161D18]"
                    }`}
                  >
                    Day 30
                  </button>
                </div>
              </div>

              {simulatedNotification !== "none" && (
                <div className="rounded-xl border border-[#B8D8C2] bg-[#FAFBF9] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#14532D]">
                    <span>
                      WhatsApp &amp; App Push ·{" "}
                      {simulatedNotification === "day15" ? "Day 15" : "Day 30"} Reminder
                    </span>
                    <span>Sri Satyadeva Nursery</span>
                  </div>
                  <p className="text-xs text-[#161D18] leading-relaxed">
                    {simulatedNotification === "day15"
                      ? `Namaskaram! Your plants (${careTimelineOrder.purchasedItems[0]}) are 15 days in. Boost new root & leaf growth with 5kg Organic Vermicompost — tap below to reorder in 1 click.`
                      : `Namaskaram! It's Day 30 for your ${careTimelineOrder.purchasedItems[0]}. Keep leaves pest-free ahead of weather shifts with our Neem Oil Care Kit — tap below to add it to your cart.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (simulatedNotification === "day15") {
                        triggerAdd(`push-day15-${careTimelineOrder.orderRef}`, {
                          title: "1 × Vermicompost 5kg",
                          subtitle: "Added from Day 15 WhatsApp Push",
                          amount: 180,
                          kind: "item",
                        });
                      } else {
                        triggerAdd(`push-day30-${careTimelineOrder.orderRef}`, {
                          title: "1 × Neem Oil Care Kit",
                          subtitle: "Added from Day 30 WhatsApp Push",
                          amount: 220,
                          kind: "item",
                        });
                      }
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>
                      {simulatedNotification === "day15"
                        ? "1-Tap Add Vermicompost ₹180"
                        : "1-Tap Add Neem Oil Kit ₹220"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Visual Showcase Strip */}
        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-[#161D18] mb-3">
            Kadiyapulanka Featured Stock
          </h3>
          <div className="grid grid-cols-3 gap-3">
            {FEATURED_IMAGES.map((img) => (
              <div key={img.title} className="space-y-1.5">
                <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#EEF2EC] border border-[#E2E6DF]">
                  <img
                    src={img.src}
                    alt={img.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-xs font-medium text-[#161D18] leading-snug">
                  {img.title}
                </p>
                <p className="text-[11px] text-[#5B695E] leading-snug">
                  {img.meta}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Filterable Live Nursery Catalog */}
        <div className="bg-white border border-[#E2E6DF] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-[#161D18]">
              Live Plant &amp; Care Catalog
            </h3>
            <span className="text-xs text-[#5B695E] font-mono-nums">
              {filteredPlants.length} varieties
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-lg mb-3">
            {(
              [
                ["all", "All"],
                ["indoor", "Indoor"],
                ["shade", "Shade"],
                ["full_sun", "Full Sun"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSunlightFilter(val)}
                className={`flex-1 min-h-[36px] px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sunlightFilter === val
                    ? "bg-white text-[#161D18] shadow-xs"
                    : "text-[#5B695E] hover:text-[#161D18]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#EBEEE9] max-h-[280px] overflow-y-auto pr-1">
            {filteredPlants.map((plant) => (
              <div
                key={plant.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#161D18] truncate">
                    {plant.name}
                  </p>
                  <p className="text-xs text-[#5B695E]">
                    {plant.category} ·{" "}
                    <span className="font-mono-nums">{plant.stock_qty} in stock</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-nums text-sm font-semibold text-[#161D18]">
                    {formatInr(plant.selling_price)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onAddToCart({
                        title: `10 × ${plant.name}`,
                        subtitle: `${plant.category} · ${plant.sunlight.replace("_", " ")}`,
                        amount: plant.selling_price * 10,
                        kind: "item",
                      })
                    }
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#D4DDD1] hover:border-[#14532D] hover:text-[#14532D] text-xs font-medium text-[#161D18] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span>+10</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-[#EBEEE9]">
            <p className="text-xs font-medium text-[#5B695E] mb-2 flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-[#14532D]" />
              High-Margin Care Add-Ons
            </p>
            <div className="grid grid-cols-2 gap-2">
              {addons.map((addon) => (
                <button
                  key={addon.id}
                  type="button"
                  onClick={() =>
                    onAddToCart({
                      title: `1 × ${addon.name}`,
                      subtitle: addon.category,
                      amount: addon.selling_price,
                      kind: "item",
                    })
                  }
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] hover:border-[#14532D] text-left transition-colors cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#161D18] truncate">
                    {addon.name}
                  </p>
                  <p className="font-mono-nums text-xs text-[#14532D] font-semibold">
                    {formatInr(addon.selling_price)}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
