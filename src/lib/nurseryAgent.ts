import { FunctionDeclaration, GoogleGenAI, Type } from "@google/genai";
import rawNurseryData from "../../plants_sample.json";
import type {
  Addon,
  BrowseCategoryResult,
  GenerateB2bQuoteResult,
  NurseryApiResponse,
  PendingOrder,
  Plant,
  PlantDoctorDiagnosisResult,
  PlantInquiryResult,
  RecommendBundleResult,
  ToolResult,
  VendorProfitAlertsResult,
} from "../types";

const MODEL_ID = "gemini-2.5-flash";

interface RawNurseryJson {
  nursery: {
    name: string;
    location: string;
    phone: string;
  };
  plants: Plant[];
  addons: Addon[];
  pending_orders: PendingOrder[];
}

const nurseryJson = rawNurseryData as RawNurseryJson;

function normalizeSunlight(sunlight: string): "indoor" | "shade" | "full_sun" {
  const s = (sunlight || "").trim().toLowerCase();
  if (["indoor", "low", "room", "desk", "living", "office"].some((k) => s.includes(k))) {
    return "indoor";
  }
  if (["shade", "balcony", "semi", "partial", "indirect", "apartment"].some((k) => s.includes(k))) {
    return "shade";
  }
  if (["full", "sun", "outdoor", "terrace", "garden", "open"].some((k) => s.includes(k))) {
    return "full_sun";
  }
  return "shade";
}

export function recommend_bundle(
  sunlight: string,
  budget: number
): RecommendBundleResult {
  const normalizedLight = normalizeSunlight(sunlight);
  const targetBudget = Math.max(300, Math.round(Number(budget) || 1500));

  let matchingPlants = nurseryJson.plants.filter(
    (p) => p.sunlight === normalizedLight && p.stock_qty > 0
  );
  if (matchingPlants.length === 0) {
    matchingPlants = nurseryJson.plants.filter((p) => p.stock_qty > 0);
  }

  const rankedPlants = [...matchingPlants].sort(
    (a, b) =>
      b.margin_pct + (b.age_days > 15 ? 4 : 0) -
      (a.margin_pct + (a.age_days > 15 ? 4 : 0))
  );

  const rankedAddons = [...nurseryJson.addons]
    .filter((a) => a.stock_qty > 0)
    .sort((a, b) => b.margin_pct - a.margin_pct);

  let spent = 0;
  let totalCost = 0;
  const addonBudget = Math.floor(targetBudget * 0.42);
  const chosenAddons: Addon[] = [];

  for (const addon of rankedAddons) {
    if (chosenAddons.length >= 2) break;
    if (
      spent + addon.selling_price <= addonBudget ||
      (chosenAddons.length === 0 && addon.selling_price <= targetBudget * 0.55)
    ) {
      chosenAddons.push(addon);
      spent += addon.selling_price;
      totalCost += addon.cost_price;
    }
  }

  const plantQuantities: Record<string, number> = {};
  for (const plant of rankedPlants.slice(0, 5)) {
    if (spent + plant.selling_price <= targetBudget) {
      plantQuantities[plant.id] = 1;
      spent += plant.selling_price;
      totalCost += plant.cost_price;
    }
  }

  let madeProgress = true;
  while (madeProgress && Object.keys(plantQuantities).length > 0) {
    madeProgress = false;
    for (const plant of rankedPlants.slice(0, 5)) {
      if (
        plantQuantities[plant.id] &&
        plantQuantities[plant.id] < 3 &&
        spent + plant.selling_price <= targetBudget
      ) {
        plantQuantities[plant.id] += 1;
        spent += plant.selling_price;
        totalCost += plant.cost_price;
        madeProgress = true;
      }
    }
  }

  const items: RecommendBundleResult["items"] = [];

  for (const plant of rankedPlants) {
    const qty = plantQuantities[plant.id] || 0;
    if (qty > 0) {
      items.push({
        type: "plant",
        id: plant.id,
        name: plant.name,
        category: plant.category,
        sunlight: plant.sunlight,
        qty,
        unit_price: plant.selling_price,
        subtotal: plant.selling_price * qty,
        margin_pct: plant.margin_pct,
      });
    }
  }

  for (const addon of chosenAddons) {
    items.push({
      type: "addon",
      id: addon.id,
      name: addon.name,
      category: addon.category,
      qty: 1,
      unit_price: addon.selling_price,
      subtotal: addon.selling_price,
      margin_pct: addon.margin_pct,
    });
  }

  const vendorProfit = spent - totalCost;
  const blendedMarginPct =
    spent > 0 ? Math.round((vendorProfit / spent) * 1000) / 10 : 0;

  return {
    tool: "recommend_bundle",
    sunlight_matched: normalizedLight,
    budget: targetBudget,
    items,
    total_price: spent,
    remaining_budget: targetBudget - spent,
    vendor_cost: totalCost,
    vendor_profit: vendorProfit,
    blended_margin_pct: blendedMarginPct,
    addon_count: chosenAddons.length,
  };
}

function estimateTransport(deliveryCity: string, quantity: number) {
  const cityKey = (deliveryCity || "Rajahmundry").trim().toLowerCase();
  const routes: Array<[string, number, number]> = [
    ["rajahmundry", 12, 600],
    ["kadiyapulanka", 5, 350],
    ["kakinada", 65, 1400],
    ["amalapuram", 60, 1350],
    ["eluru", 95, 1950],
    ["vijayawada", 155, 2800],
    ["guntur", 190, 3400],
    ["vizag", 195, 3600],
    ["visakhapatnam", 195, 3600],
    ["hyderabad", 420, 6800],
    ["tirupati", 520, 7500],
  ];

  let distanceKm = 180;
  let baseCost = 3500;
  for (const [key, dist, cost] of routes) {
    if (cityKey.includes(key)) {
      distanceKm = dist;
      baseCost = cost;
      break;
    }
  }

  const truckFactor = quantity <= 250 ? 1.0 : 1.35;
  const transportCost = Math.round(baseCost * truckFactor);
  return {
    origin: "Kadiyapulanka, Rajahmundry",
    destination: (deliveryCity || "Rajahmundry").trim(),
    distance_km: distanceKm,
    transport_cost: transportCost,
    estimated_transit_hrs: Math.max(1, Math.round(distanceKm / 45)),
  };
}

export function generate_b2b_quote(
  plant_name: string,
  quantity: number,
  delivery_city: string
): GenerateB2bQuoteResult {
  const qty = Math.max(1, Math.round(Number(quantity) || 1));
  const query = (plant_name || "").trim().toLowerCase();

  let matchedPlant = nurseryJson.plants.find(
    (p) =>
      p.name.toLowerCase().includes(query) ||
      query.includes(p.name.toLowerCase())
  );

  if (!matchedPlant) {
    const byStock = [...nurseryJson.plants].sort(
      (a, b) => b.stock_qty - a.stock_qty
    );
    matchedPlant = byStock.find(
      (p) =>
        p.sunlight.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query) ||
        (query.includes("shade") && p.sunlight === "shade") ||
        (query.includes("indoor") && p.sunlight === "indoor") ||
        (query.includes("sun") && p.sunlight === "full_sun")
    );
  }

  if (!matchedPlant) {
    matchedPlant = nurseryJson.plants[0];
  }

  const stockQty = matchedPlant.stock_qty;
  const shortageQty = Math.max(0, qty - stockQty);
  const fulfillableNow = Math.min(qty, stockQty);

  let discountPct = 0;
  let discountTier = "Standard Retail Rate";
  if (qty >= 200) {
    discountPct = 15;
    discountTier = "200+ Units Bulk Tier (15% Off)";
  } else if (qty >= 50) {
    discountPct = 10;
    discountTier = "50+ Units Trade Tier (10% Off)";
  }

  const unitPrice = matchedPlant.selling_price;
  const unitCost = matchedPlant.cost_price;
  const grossPlantTotal = unitPrice * qty;
  const discountAmount = Math.round(grossPlantTotal * (discountPct / 100));
  const netPlantTotal = grossPlantTotal - discountAmount;

  const transport = estimateTransport(delivery_city, qty);
  const grandTotal = netPlantTotal + transport.transport_cost;

  const vendorCost = unitCost * qty;
  const vendorProfit = netPlantTotal - vendorCost;
  const vendorMarginPct =
    netPlantTotal > 0 ? Math.round((vendorProfit / netPlantTotal) * 1000) / 10 : 0;

  return {
    tool: "generate_b2b_quote",
    plant: {
      id: matchedPlant.id,
      name: matchedPlant.name,
      category: matchedPlant.category,
      sunlight: matchedPlant.sunlight,
    },
    requested_qty: qty,
    live_stock_qty: stockQty,
    fulfillable_now_qty: fulfillableNow,
    stock_shortage: shortageQty > 0,
    shortfall_qty: shortageQty,
    restock_note:
      shortageQty > 0
        ? `Immediate dispatch: ${fulfillableNow} units. Balance ${shortageQty} units sourced from partner Kadiyapulanka block in 48 hours.`
        : `Full ${qty} units ready in live Kadiyapulanka inventory.`,
    unit_price: unitPrice,
    gross_plant_total: grossPlantTotal,
    discount_pct: discountPct,
    discount_tier: discountTier,
    discount_amount: discountAmount,
    net_plant_total: netPlantTotal,
    transport,
    grand_total: grandTotal,
    vendor_cost: vendorCost,
    vendor_profit: vendorProfit,
    vendor_margin_pct: vendorMarginPct,
  };
}

export function get_vendor_profit_alerts(): VendorProfitAlertsResult {
  const agingPlants = nurseryJson.plants
    .filter((p) => p.age_days > 15 && p.stock_qty > 40)
    .sort((a, b) => b.age_days * b.stock_qty - a.age_days * a.stock_qty);

  const agingStockValue = agingPlants.reduce(
    (sum, p) => sum + p.selling_price * p.stock_qty,
    0
  );
  const agingStockCost = agingPlants.reduce(
    (sum, p) => sum + p.cost_price * p.stock_qty,
    0
  );

  const topAging = agingPlants.slice(0, 3);
  const careAddon =
    nurseryJson.addons.find((a) => a.name.includes("Vermicompost")) ??
    nurseryJson.addons[0];

  const comboRegularPrice =
    topAging.reduce((sum, p) => sum + p.selling_price * 2, 0) +
    careAddon.selling_price;
  const comboCost =
    topAging.reduce((sum, p) => sum + p.cost_price * 2, 0) +
    careAddon.cost_price;
  const comboFlashPrice = Math.round(comboRegularPrice * 0.82);
  const comboProfit = comboFlashPrice - comboCost;
  const comboMarginPct =
    comboFlashPrice > 0
      ? Math.round((comboProfit / comboFlashPrice) * 1000) / 10
      : 0;

  const flashAlert: VendorProfitAlertsResult["flash_alert"] = {
    alert_id: "ALERT-FLASH-01",
    type: "flash_sale",
    title: "Flash Combo Deal on Aging Nursery Stock",
    affected_count: agingPlants.length,
    aging_stock_value: agingStockValue,
    aging_plants: agingPlants.map((p) => ({
      id: p.id,
      name: p.name,
      age_days: p.age_days,
      stock_qty: p.stock_qty,
      stock_value: p.selling_price * p.stock_qty,
    })),
    suggested_combo: {
      name: "Kadiyapulanka Monsoon Bloom + Nutrition Combo",
      contents:
        topAging.length >= 3
          ? `2x ${topAging[0].name} + 2x ${topAging[1].name} + 2x ${topAging[2].name} + 1x ${careAddon.name}`
          : `Aging Plants + ${careAddon.name}`,
      regular_price: comboRegularPrice,
      flash_price: comboFlashPrice,
      discount_pct: 18,
      preserved_margin_pct: comboMarginPct,
      target_clear_revenue: Math.round(agingStockValue * 0.35),
      projected_profit_lift: Math.round(
        agingStockValue * 0.35 * (comboMarginPct / 100)
      ),
    },
  };

  const vjaOrders = nurseryJson.pending_orders.filter(
    (o) => o.delivery_city === "Vijayawada"
  );
  const combinedLoad = vjaOrders.reduce((s, o) => s + o.truck_load_pct, 0);
  const avgUtilBefore =
    Math.round(
      (nurseryJson.pending_orders.reduce((s, o) => s + o.truck_load_pct, 0) /
        nurseryJson.pending_orders.length) *
        10
    ) / 10;
  const projectedUtilAfter =
    vjaOrders.length > 0 ? Math.min(96, combinedLoad) : avgUtilBefore;

  const truckAlert: VendorProfitAlertsResult["truck_alert"] = {
    alert_id: "ALERT-TRUCK-01",
    type: "shared_truck",
    title: "Shared-Truck Consolidation: Kadiyapulanka → Vijayawada",
    city: "Vijayawada",
    order_ids: vjaOrders.map((o) => o.order_id),
    orders: vjaOrders,
    combined_load_pct: combinedLoad,
    transport_savings: 2800,
    vizag_backhaul_note:
      "Vizag order ORD-2043 is at 55% truck load — space for ~160 more shade plants along NH-16.",
  };

  const sampleProjectedProfit = nurseryJson.pending_orders.reduce(
    (s, o) => s + o.estimated_profit,
    0
  );

  return {
    tool: "get_vendor_profit_alerts",
    kpis: {
      sample_projected_profit: sampleProjectedProfit,
      aging_stock_value: agingStockValue,
      aging_stock_cost: agingStockCost,
      truck_utilization_pct: avgUtilBefore,
      consolidated_truck_utilization_pct: projectedUtilAfter,
    },
    flash_alert: flashAlert,
    truck_alert: truckAlert,
    pending_orders: nurseryJson.pending_orders,
  };
}

export function getInitialNurseryData(): NurseryApiResponse {
  return {
    nursery: nurseryJson.nursery,
    plants: nurseryJson.plants,
    addons: nurseryJson.addons,
    pending_orders: nurseryJson.pending_orders,
    vendor_summary: get_vendor_profit_alerts(),
  };
}

const recommendBundleDeclaration: FunctionDeclaration = {
  name: "recommend_bundle",
  description:
    "Filter matching plants from Kadiyapulanka nursery inventory by sunlight and budget, prioritize higher-margin varieties, and automatically bundle 1-2 high-margin care/pot add-ons to maximize AOV.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      sunlight: {
        type: Type.STRING,
        description:
          "Desired sunlight exposure: 'indoor', 'shade', or 'full_sun'. Map balcony/apartment to 'shade' or 'indoor'.",
      },
      budget: {
        type: Type.INTEGER,
        description: "Buyer's target budget in INR (e.g., 1500).",
      },
    },
    required: ["sunlight", "budget"],
  },
};

const generateB2bQuoteDeclaration: FunctionDeclaration = {
  name: "generate_b2b_quote",
  description:
    "Check live sample stock for a plant or sunlight category, flag stock shortfalls, apply bulk discount (10% for 50+, 15% for 200+), estimate transport from Rajahmundry, and return an itemized quote with vendor margin.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      plant_name: {
        type: Type.STRING,
        description:
          "Plant name or category keyword such as 'Areca Palm', 'Snake Plant', or 'shade'.",
      },
      quantity: {
        type: Type.INTEGER,
        description: "Requested order quantity.",
      },
      delivery_city: {
        type: Type.STRING,
        description:
          "Destination delivery city (e.g., 'Vijayawada', 'Vizag', 'Hyderabad').",
      },
    },
    required: ["plant_name", "quantity", "delivery_city"],
  },
};

const getVendorProfitAlertsDeclaration: FunctionDeclaration = {
  name: "get_vendor_profit_alerts",
  description:
    "Scan nursery inventory for aging/overstock plants (age_days > 15 and stock_qty > 40) to suggest a flash combo deal, and check pending outstation orders for shared-truck consolidation savings.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      scope: {
        type: Type.STRING,
        description: "Optional scope filter such as 'all', 'aging_stock', or 'truck_routes'.",
      },
    },
  },
};

const lookupPlantVarietyDeclaration: FunctionDeclaration = {
  name: "lookup_plant_variety",
  description:
    "Search Kadiyapulanka nursery inventory for a specific plant, color, or variety inquiry (e.g., '3 x Hibiscus pink', 'White Bougainvillea', '5 Rose plants'). Flags when a requested color/variety is not in stock, offers 24-hour Kadiyapulanka partner sourcing, and returns the closest in-stock match with sunlight and price.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "The user's full plant/color/variety phrase or plant name.",
      },
      quantity: {
        type: Type.INTEGER,
        description: "Requested quantity (defaults to 1 if unspecified).",
      },
    },
    required: ["query"],
  },
};

export function lookup_plant_variety(
  query: string,
  quantity = 1
): PlantInquiryResult {
  const lower = (query || "").toLowerCase();
  const qty = Math.max(1, Math.round(Number(quantity) || 1));

  // Detect requested colors or alternate-color phrasing
  const colorTerms = [
    "pinkish",
    "pink",
    "white",
    "yellow",
    "golden",
    "purple",
    "violet",
    "blue",
    "orange",
    "peach",
    "coral",
    "magenta",
    "black",
    "variegated",
    "cream",
    "lavender",
  ];
  const matchedColor = colorTerms.find((c) => lower.includes(c));
  const asksDifferentColor =
    /\b(other than|another color|different color|not red|not yellow|not orange|instead of)\b/i.test(
      lower
    );

  // Check if user asks for a plant/variety completely outside our 15-plant catalog
  const externalPlants: Array<[string, string, string]> = [
    ["rose", "Hibiscus", "Flowering Shrub"],
    ["jasmine", "Malle (Madurai Jasmine)", "Fragrant Flowering"],
    ["mogra", "Malle (Madurai Jasmine)", "Fragrant Flowering"],
    ["monstera", "Peace Lily", "Indoor Foliage"],
    ["tulsi", "Malle (Madurai Jasmine)", "Outdoor / Balcony"],
    ["money tree", "Money Plant (Golden Pothos)", "Indoor"],
    ["orchid", "Peace Lily", "Shade / Indoor Flowering"],
    ["aloe", "Snake Plant", "Low-Maintenance Succulent"],
    ["jade", "Snake Plant", "Low-Maintenance Indoor"],
    ["bamboo", "Areca Palm", "Ornamental Shade"],
    ["palm", "Areca Palm", "Ornamental Palm"],
    ["mango", "Mango Graft (Banganapalli)", "Fruit Graft"],
    ["coconut", "Dwarf Coconut (Ganga Bondam)", "Fruit & Palm"],
  ];

  const genericWords = new Set([
    "plant",
    "plants",
    "tree",
    "shrub",
    "indoor",
    "outdoor",
    "shade",
    "flower",
    "flowering",
    "ornamental",
    "graft",
    "dwarf",
    "mini",
    "red",
    "yellow",
    "golden",
  ]);

  let bestPlant: Plant | null = null;
  let bestScore = -1;

  for (const plant of nurseryJson.plants) {
    const pName = plant.name.toLowerCase();
    const baseName = pName.split("(")[0].trim();
    let score = 0;

    if (lower.includes(pName)) score += 10;
    else if (lower.includes(baseName)) score += 8;

    const words = pName
      .replace(/[()]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !genericWords.has(w));
    for (const w of words) {
      if (lower.includes(w)) score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlant = plant;
    }
  }

  let requestedPlantLabel = "";
  let plantDirectlyInCatalog = bestScore >= 3 && bestPlant !== null;

  if (!plantDirectlyInCatalog) {
    for (const [extKw, fallbackName] of externalPlants) {
      if (lower.includes(extKw)) {
        requestedPlantLabel =
          extKw.charAt(0).toUpperCase() + extKw.slice(1);
        const mapped = nurseryJson.plants.find((p) =>
          p.name.toLowerCase().includes(fallbackName.toLowerCase())
        );
        if (mapped) {
          bestPlant = mapped;
        }
        break;
      }
    }
  }

  if (!bestPlant) {
    bestPlant = nurseryJson.plants[0];
  }

  const matchedPlantLower = bestPlant.name.toLowerCase();
  const baseMatchedName = bestPlant.name.split("(")[0].trim();

  // Determine whether the requested color/variety matches what's actually in stock
  let variantMismatchReason: string | null = null;
  let requestedLabel = `${qty} × ${bestPlant.name}`;

  if (!plantDirectlyInCatalog && requestedPlantLabel) {
    const colorPrefix = matchedColor
      ? `${matchedColor.charAt(0).toUpperCase() + matchedColor.slice(1)} `
      : "";
    requestedLabel = `${colorPrefix}${requestedPlantLabel}`;
    variantMismatchReason = `${requestedLabel} is not in our current 15-variety live catalog.`;
  } else if (matchedColor || asksDifferentColor) {
    const colorAlreadyInName =
      matchedColor !== undefined &&
      matchedPlantLower.includes(matchedColor.replace(/ish$/, ""));
    if (!colorAlreadyInName) {
      const colorDesc = matchedColor
        ? matchedColor === "pinkish"
          ? "Pink / Pinkish"
          : matchedColor.charAt(0).toUpperCase() + matchedColor.slice(1)
        : "Alternate Color";
      requestedLabel = `${colorDesc} ${baseMatchedName}`;
      variantMismatchReason = `${requestedLabel} is not currently listed in our live stock (our in-stock variety is ${bestPlant.name}).`;
    }
  } else if (!plantDirectlyInCatalog) {
    // Query had no direct catalog plant match (e.g., custom variety name)
    requestedLabel = query.trim().slice(0, 48);
    variantMismatchReason = `That exact variety is not listed in our current live catalog.`;
  }

  const exactVariantInStock = variantMismatchReason === null;

  const alternatives = nurseryJson.plants
    .filter(
      (p) =>
        p.id !== bestPlant!.id &&
        (p.sunlight === bestPlant!.sunlight ||
          p.category === bestPlant!.category)
    )
    .slice(0, 2)
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      sunlight: p.sunlight,
      selling_price: p.selling_price,
      stock_qty: p.stock_qty,
    }));

  return {
    tool: "lookup_plant_variety",
    requested_label: requestedLabel,
    requested_qty: qty,
    requested_variant_note: variantMismatchReason,
    exact_variant_in_stock: exactVariantInStock,
    sourcing_eta: "24-hour Kadiyapulanka partner nursery sourcing",
    closest_match: {
      id: bestPlant.id,
      name: bestPlant.name,
      category: bestPlant.category,
      sunlight: bestPlant.sunlight,
      selling_price: bestPlant.selling_price,
      stock_qty: bestPlant.stock_qty,
      subtotal: bestPlant.selling_price * qty,
    },
    alternative_matches: alternatives,
  };
}

const browseCategoryDeclaration: FunctionDeclaration = {
  name: "browse_category",
  description:
    "Browse 4-5 matching in-stock plants from Kadiyapulanka inventory when a user sends a broad category request without specifying a plant name, quantity, or budget (e.g., 'I want to buy flowers', 'show me indoor plants', 'I need fruit plants').",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category_query: {
        type: Type.STRING,
        description:
          "Broad category keyword such as 'flowers', 'indoor', 'fruit', 'shade', 'outdoor', or 'all'.",
      },
    },
    required: ["category_query"],
  },
};

export function browse_category(category_query: string): BrowseCategoryResult {
  const lower = (category_query || "").toLowerCase();

  let categoryKey = "all";
  let categoryLabel = "Popular Nursery Plants";
  let matched: Plant[] = [];

  if (
    /\b(flower|flowers|flowering|bloom|blooms|blossom)\b/i.test(lower)
  ) {
    categoryKey = "flowers";
    categoryLabel = "Flowering Plants in Stock";
    const preferredOrder = [
      "Hibiscus",
      "Marigold",
      "Bougainvillea",
      "Ixora",
      "Tecoma",
    ];
    const flowering = nurseryJson.plants.filter(
      (p) =>
        p.stock_qty > 0 &&
        /flowering|climber|shrub/i.test(p.category)
    );
    matched = flowering.sort((a, b) => {
      const ia = preferredOrder.findIndex((k) => a.name.includes(k));
      const ib = preferredOrder.findIndex((k) => b.name.includes(k));
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  } else if (
    /\b(fruit|fruits|orchard|edible|sapling|saplings)\b/i.test(lower)
  ) {
    categoryKey = "fruit";
    categoryLabel = "Fruit & Homestead Plants in Stock";
    matched = nurseryJson.plants.filter(
      (p) => p.stock_qty > 0 && /fruit/i.test(p.category)
    );
  } else if (
    /\b(indoor|houseplant|houseplants|room|office|desk|air purifier)\b/i.test(
      lower
    )
  ) {
    categoryKey = "indoor";
    categoryLabel = "Indoor Plants in Stock";
    const indoorOnly = nurseryJson.plants.filter(
      (p) => p.stock_qty > 0 && p.sunlight === "indoor"
    );
    const areca = nurseryJson.plants.find(
      (p) => p.name.includes("Areca Palm") && p.stock_qty > 0
    );
    matched = areca ? [...indoorOnly, areca] : indoorOnly;
  } else if (/\b(shade|balcony|foliage|palm|palms|hedge)\b/i.test(lower)) {
    categoryKey = "shade";
    categoryLabel = "Shade & Balcony Plants in Stock";
    matched = nurseryJson.plants.filter(
      (p) => p.stock_qty > 0 && p.sunlight === "shade"
    );
  } else if (/\b(outdoor|terrace|garden|sun|full sun)\b/i.test(lower)) {
    categoryKey = "outdoor";
    categoryLabel = "Full-Sun Outdoor Plants in Stock";
    matched = nurseryJson.plants.filter(
      (p) => p.stock_qty > 0 && p.sunlight === "full_sun"
    );
  } else {
    matched = nurseryJson.plants.filter((p) => p.stock_qty > 0);
  }

  return {
    tool: "browse_category",
    category_key: categoryKey,
    category_label: categoryLabel,
    items: matched.slice(0, 5).map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      sunlight: p.sunlight,
      selling_price: p.selling_price,
      stock_qty: p.stock_qty,
    })),
  };
}

const SYSTEM_INSTRUCTION = `You are the Sri Satyadeva Nursery AI Assistant from Kadiyapulanka, Rajahmundry, Andhra Pradesh.

Tool-calling rules:
1. ONLY return a welcome greeting without calling tools when the user sends an actual greeting or help prompt (e.g., "hi", "hello", "hey", "namaskaram", "how are you", "what can you do", "help").
2. When a user sends a broad category request without specifying a plant name, quantity, or budget (e.g., "I want to buy flowers", "show me indoor plants", "I need fruit plants"), call browse_category(category_query), ask a short clarifying question (about sunlight/space and budget or quantity), and NEVER treat it as out-of-stock.
3. For any message mentioning a specific plant name, color, variety, or small quantity without a city/budget (e.g., "3 x Hibiscus pink", "white bougainvillea", "do you have snake plant?"), call lookup_plant_variety(query, quantity). If the requested color/variety is not in stock, clearly explain it is not in the catalog, offer 24-hour Kadiyapulanka partner sourcing, and present the closest in-stock match with sunlight and price details.
4. Call recommend_bundle(sunlight, budget) when the user asks for plant kits/bundles or mentions a budget (e.g., "Balcony plants under ₹1500", "Low-maintenance indoor kit").
5. Call generate_b2b_quote(plant_name, quantity, delivery_city) when the user asks for bulk quantities (20+), wholesale/B2B pricing, or delivery quotes.
6. Call get_vendor_profit_alerts() when the user asks about aging stock, flash deals, truck routes, or vendor profit alerts.
7. Present clear INR (₹) figures and concise, practical advice.`;

function executeToolCall(
  name: string | undefined,
  args: Record<string, unknown>
): ToolResult {
  if (name === "recommend_bundle") {
    return recommend_bundle(
      String(args.sunlight || "shade"),
      Number(args.budget || 1500)
    );
  }
  if (name === "generate_b2b_quote") {
    return generate_b2b_quote(
      String(args.plant_name || "Areca Palm"),
      Number(args.quantity || 50),
      String(args.delivery_city || "Vijayawada")
    );
  }
  if (name === "lookup_plant_variety") {
    return lookup_plant_variety(
      String(args.query || ""),
      Number(args.quantity || 1)
    );
  }
  if (name === "browse_category") {
    return browse_category(String(args.category_query || "all"));
  }
  return get_vendor_profit_alerts();
}

function isActualGreeting(message: string): boolean {
  const cleaned = message
    .trim()
    .toLowerCase()
    .replace(/[!.,?]+$/g, "")
    .trim();

  if (!cleaned) return true;

  const exactGreetings = new Set([
    "hi",
    "hii",
    "hiii",
    "hello",
    "hey",
    "heyy",
    "hola",
    "namaste",
    "namaskaram",
    "good morning",
    "good afternoon",
    "good evening",
    "how are you",
    "how r u",
    "whats up",
    "what's up",
    "sup",
    "what can you do",
    "who are you",
    "help",
    "thanks",
    "thank you",
    "ok",
    "okay",
  ]);

  if (exactGreetings.has(cleaned)) return true;

  const hasNumberOrPlantHint =
    /\d/.test(cleaned) ||
    nurseryJson.plants.some((p) =>
      cleaned.includes(p.name.split("(")[0].trim().toLowerCase())
    ) ||
    /\b(plant|plants|hibiscus|rose|lily|palm|mango|coconut|pink|white|yellow|purple|orange|red|color|variety|quote|bulk|bundle|kit|budget|balcony|indoor|shade)\b/i.test(
      cleaned
    );

  if (hasNumberOrPlantHint) return false;

  return (
    /^(hi|hello|hey|namaste|namaskaram|good morning|good afternoon|good evening)\b/i.test(
      cleaned
    ) && cleaned.split(/\s+/).length <= 3
  );
}

function runDeterministicAgent(userMessage: string): {
  reply: string;
  toolResults: ToolResult[];
} {
  const lower = userMessage.toLowerCase();

  // 0. Only show welcome greeting for actual greetings ("hi", "hello", "hey", "help")
  if (isActualGreeting(userMessage)) {
    return {
      reply:
        "Namaskaram! I am the Sri Satyadeva Nursery AI Assistant from Kadiyapulanka, Rajahmundry. How can I help you today? I can recommend balcony or indoor plant bundles for your budget, check specific plant varieties & colors, generate B2B bulk quotes, or share plant care advice.",
      toolResults: [],
    };
  }

  // 1. Vendor profit / aging / truck route queries
  if (
    ["alert", "aging", "overstock", "flash", "truck", "route", "utilization", "copilot"].some(
      (kw) => lower.includes(kw)
    )
  ) {
    const alerts = get_vendor_profit_alerts();
    const reply =
      `Here is the live Kadiyapulanka nursery profit scan:\n` +
      `• Aging stock (>15 days, >40 qty): ${alerts.flash_alert.affected_count} varieties worth ₹${alerts.kpis.aging_stock_value.toLocaleString("en-IN")}. Suggested Flash Combo "${alerts.flash_alert.suggested_combo.name}" at ₹${alerts.flash_alert.suggested_combo.flash_price.toLocaleString("en-IN")} preserves a ${alerts.flash_alert.suggested_combo.preserved_margin_pct}% margin.\n` +
      `• Shared-Truck Route: Combine ${alerts.truck_alert.order_ids.join(" + ")} to ${alerts.truck_alert.city} for ${alerts.truck_alert.combined_load_pct}% truck load, saving ₹${alerts.truck_alert.transport_savings.toLocaleString("en-IN")}.`;
    return { reply, toolResults: [alerts] };
  }

  // 2. B2B Bulk Quote detection (only when user asks for bulk quantities, wholesale pricing, or delivery quotes)
  const cities = [
    "vijayawada",
    "visakhapatnam",
    "vizag",
    "hyderabad",
    "guntur",
    "kakinada",
    "rajahmundry",
    "kadiyapulanka",
    "eluru",
    "amalapuram",
    "tirupati",
  ];
  const matchedCity = cities.find((c) => lower.includes(c));
  const isBudgetBundle =
    lower.includes("under") ||
    lower.includes("budget") ||
    lower.includes("kit") ||
    lower.includes("bundle") ||
    lower.includes("balcony");

  const qtyMatch = lower.match(/\b(\d{1,4})\s*(?:x|×|nos|units|plants|saplings|trees|pots|shade|indoor|sun)?\b/i);
  const parsedQty = qtyMatch ? Number(qtyMatch[1]) : 0;

  const isBulkIntent =
    !isBudgetBundle &&
    (Boolean(matchedCity) ||
      lower.includes("quote") ||
      lower.includes("bulk") ||
      lower.includes("b2b") ||
      lower.includes("wholesale") ||
      (parsedQty >= 20 && !lower.includes("₹") && !lower.includes("rs")));

  if (isBulkIntent || (matchedCity && parsedQty >= 10)) {
    const qty = parsedQty >= 10 ? parsedQty : 100;
    const cityLabel = matchedCity
      ? matchedCity === "vizag"
        ? "Vizag"
        : matchedCity.charAt(0).toUpperCase() + matchedCity.slice(1)
      : "Vijayawada";

    let plantQuery = "Areca Palm";
    for (const p of nurseryJson.plants) {
      const shortName = p.name.split("(")[0].trim().toLowerCase();
      if (lower.includes(shortName) || lower.includes(p.name.toLowerCase())) {
        plantQuery = p.name;
        break;
      }
    }
    if (plantQuery === "Areca Palm") {
      if (lower.includes("indoor")) plantQuery = "indoor";
      else if (lower.includes("full sun") || lower.includes("outdoor"))
        plantQuery = "full_sun";
      else if (lower.includes("shade")) plantQuery = "shade";
    }

    const quote = generate_b2b_quote(plantQuery, qty, cityLabel);
    const reply =
      `I prepared a live B2B quote for ${quote.requested_qty} × ${quote.plant.name} delivered to ${quote.transport.destination} from Kadiyapulanka, Rajahmundry:\n` +
      `• Stock Check: ${quote.restock_note}\n` +
      `• Pricing: ₹${quote.gross_plant_total.toLocaleString("en-IN")} gross, minus ${quote.discount_pct}% bulk discount (-₹${quote.discount_amount.toLocaleString("en-IN")}) = ₹${quote.net_plant_total.toLocaleString("en-IN")} net plants.\n` +
      `• Estimated Freight (${quote.transport.distance_km} km): ₹${quote.transport.transport_cost.toLocaleString("en-IN")} · Grand Total: ₹${quote.grand_total.toLocaleString("en-IN")}.`;

    return { reply, toolResults: [quote] };
  }

  // 3. Broad category request (without specific plant name, quantity, city, or budget)
  const hasExplicitBudget =
    /\b(under|below|within|budget)\b/i.test(lower) ||
    /₹\s*\d+|\b(?:rs\.?|inr)\s*\d+/i.test(lower);

  const hasKitOrBundle = /\b(bundle|kit|combo)\b/i.test(lower);

  const hasSpecificPlantOrColor =
    nurseryJson.plants.some((p) => {
      const base = p.name.split("(")[0].trim().toLowerCase();
      return lower.includes(base) || lower.includes(p.name.toLowerCase());
    }) ||
    /\b(pink|pinkish|white|yellow|purple|blue|orange|color|variety|rose|orchid|monstera|tulsi|bamboo|aloe|jade|jasmine|mogra|other than|another color)\b/i.test(
      lower
    );

  const isBroadCategoryIntent =
    !hasExplicitBudget &&
    !hasKitOrBundle &&
    !hasSpecificPlantOrColor &&
    parsedQty === 0 &&
    !matchedCity &&
    /\b(flower|flowers|flowering|bloom|fruit|fruits|indoor|shade|outdoor|terrace|garden|balcony|palm|palms|plants)\b/i.test(
      lower
    );

  if (isBroadCategoryIntent) {
    const browse = browse_category(userMessage);
    let clarifyReply =
      "Sure! What kind of space are you planting for (e.g., indoor corner, sunny balcony, or garden), and what is your budget or quantity?";

    if (browse.category_key === "flowers") {
      clarifyReply =
        "Sure! What type of flowers are you looking for (e.g., sunny balcony, garden hedge, or indoor flowering), and what is your budget or quantity?";
    } else if (browse.category_key === "indoor") {
      clarifyReply =
        "Sure! Are you looking for low-light desk plants, air-purifying floor plants, or indoor flowering varieties, and what is your budget or quantity?";
    } else if (browse.category_key === "fruit") {
      clarifyReply =
        "Sure! Are you planting in a backyard, terrace grow-bag, or farm plot, and how many fruit saplings do you need?";
    } else if (browse.category_key === "shade") {
      clarifyReply =
        "Sure! Are these for a shaded balcony, corridor, or apartment landscaping, and what is your budget or quantity?";
    } else if (browse.category_key === "outdoor") {
      clarifyReply =
        "Sure! Are you looking for flowering shrubs, avenue palms, or terrace plants, and what is your budget or quantity?";
    }

    return {
      reply: `${clarifyReply} Here are our matching in-stock varieties from Kadiyapulanka:`,
      toolResults: [browse],
    };
  }

  // 4. Bundle recommendation (when asking for kits/bundles, sunlight recommendations with intent, or budget)
  const asksForBundle =
    /\b(recommend|suggest|suggestion|suggestions|bundle|kit|combo|balcony|indoor|shade|full sun|sunlight|terrace|garden|outdoor|low-maintenance|low maintenance|budget|under|below|within)\b/i.test(
      lower
    ) ||
    /₹\s*\d+/.test(lower) ||
    /\b(rs\.?|inr)\s*\d+/i.test(lower);

  if (asksForBundle && !hasSpecificPlantOrColor) {
    let sunlight = "shade";
    if (
      lower.includes("indoor") ||
      lower.includes("low-maintenance") ||
      lower.includes("low maintenance") ||
      lower.includes("room") ||
      lower.includes("office")
    ) {
      sunlight = "indoor";
    } else if (
      lower.includes("full sun") ||
      lower.includes("terrace") ||
      lower.includes("garden") ||
      lower.includes("outdoor") ||
      lower.includes("flower")
    ) {
      sunlight = "full_sun";
    } else if (lower.includes("balcony") || lower.includes("shade")) {
      sunlight = "shade";
    }

    let budget = sunlight === "indoor" ? 1800 : 1500;
    const budgetMatch =
      lower.match(/(?:under|below|within|budget|₹|rs\.?|inr)\s*(\d{3,6})/i) ||
      lower.match(/\b(\d{3,6})\s*(?:₹|rs|inr|rupees)?\b/i);
    if (budgetMatch) {
      const val = Number(budgetMatch[1]);
      if (val >= 300) {
        budget = val;
      }
    }

    const bundle = recommend_bundle(sunlight, budget);
    const itemSummary = bundle.items
      .map((i) => `${i.qty}× ${i.name} (₹${i.subtotal.toLocaleString("en-IN")})`)
      .join(", ");

    const reply =
      `Here is a Kadiyapulanka ${bundle.sunlight_matched.replace("_", " ")} plant + care bundle curated within your ₹${bundle.budget.toLocaleString("en-IN")} budget:\n` +
      `• Included: ${itemSummary}.\n` +
      `• Bundle Total: ₹${bundle.total_price.toLocaleString("en-IN")} (₹${bundle.remaining_budget.toLocaleString("en-IN")} remaining), paired with ${bundle.addon_count} high-margin care add-on(s) to keep your plants thriving.`;

    return { reply, toolResults: [bundle] };
  }

  // 5. Plant / Color / Variety / Quantity Lookup (default for any non-greeting specific plant inquiry)
  const inquiry = lookup_plant_variety(userMessage, parsedQty >= 1 ? parsedQty : 1);
  const match = inquiry.closest_match;
  const lightLabel = match.sunlight.replace("_", " ");

  if (!inquiry.exact_variant_in_stock) {
    const reply =
      `${inquiry.requested_variant_note}\n` +
      `• Partner Sourcing: We can arrange ${inquiry.requested_qty} × ${inquiry.requested_label} within 24 hours through our Kadiyapulanka partner nurseries—tap "Pre-Order / Request Variety" below to reserve it.\n` +
      `• Closest In-Stock Match: ${match.name} (${match.category} · ${lightLabel} sunlight) at ₹${match.selling_price.toLocaleString("en-IN")}/unit (${match.stock_qty} in stock, ₹${match.subtotal.toLocaleString("en-IN")} for ${inquiry.requested_qty}).`;
    return { reply, toolResults: [inquiry] };
  }

  const reply =
    `Yes, we have ${match.name} ready in live Kadiyapulanka stock!\n` +
    `• Details: ${match.category} · Ideal for ${lightLabel} sunlight · ${match.stock_qty} units available.\n` +
    `• Price: ₹${match.selling_price.toLocaleString("en-IN")}/unit (₹${match.subtotal.toLocaleString("en-IN")} for ${inquiry.requested_qty}).`;
  return { reply, toolResults: [inquiry] };
}

export async function runClientNurseryAgent(
  userMessage: string,
  history: Array<{ role: string; content: string }> = []
): Promise<{ reply: string; toolResults: ToolResult[] }> {
  const apiKey = (
    (import.meta as unknown as { env?: Record<string, string | undefined> })
      .env?.VITE_GEMINI_API_KEY || ""
  ).trim();

  if (!apiKey) {
    return runDeterministicAgent(userMessage);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const tools = [
      {
        functionDeclarations: [
          recommendBundleDeclaration,
          generateB2bQuoteDeclaration,
          getVendorProfitAlertsDeclaration,
          lookupPlantVarietyDeclaration,
          browseCategoryDeclaration,
        ],
      },
    ];

    const contents: Array<{
      role: "user" | "model";
      parts: Array<Record<string, unknown>>;
    }> = [];

    for (const h of history.slice(-6)) {
      if (h?.content) {
        contents.push({
          role: h.role === "assistant" ? "model" : "user",
          parts: [{ text: h.content }],
        });
      }
    }
    contents.push({ role: "user", parts: [{ text: userMessage }] });

    const firstResponse = await ai.models.generateContent({
      model: MODEL_ID,
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        tools,
      },
    });

    const toolResults: ToolResult[] = [];
    const functionCalls = firstResponse.functionCalls;
    const modelContent = firstResponse.candidates?.[0]?.content;

    if (functionCalls && functionCalls.length > 0 && modelContent) {
      const functionResponseParts: Array<Record<string, unknown>> = [];

      for (const call of functionCalls) {
        const args = (call.args || {}) as Record<string, unknown>;
        const result = executeToolCall(call.name, args);
        toolResults.push(result);
        functionResponseParts.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: result as unknown as Record<string, unknown>,
          },
        });
      }

      const followUpResponse = await ai.models.generateContent({
        model: MODEL_ID,
        contents: [
          ...contents,
          modelContent,
          { role: "user", parts: functionResponseParts },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          tools,
        },
      });

      return {
        reply:
          followUpResponse.text ||
          "Here is your customized plan from Sri Satyadeva Nursery.",
        toolResults,
      };
    }

    if (firstResponse.text) {
      return { reply: firstResponse.text, toolResults: [] };
    }
    return runDeterministicAgent(userMessage);
  } catch {
    // Graceful client-side fallback when preview environment has no browser API key
    return runDeterministicAgent(userMessage);
  }
}

function getTreatmentAddon(addonId: "ADD-03" | "ADD-04"): Addon {
  const found = nurseryJson.addons.find((a) => a.id === addonId);
  if (found) return found;
  return (
    nurseryJson.addons.find((a) =>
      addonId === "ADD-04"
        ? a.name.toLowerCase().includes("neem")
        : a.name.toLowerCase().includes("vermicompost")
    ) || nurseryJson.addons[0]
  );
}

function buildFallbackDiagnosis(
  userNote?: string,
  fileName?: string
): PlantDoctorDiagnosisResult {
  const context = `${userNote || ""} ${fileName || ""}`.toLowerCase();

  const scenarios: Array<{
    issue_title: string;
    severity: "Mild" | "Moderate" | "Needs Attention";
    cause_summary: string;
    care_steps: string[];
    addonId: "ADD-03" | "ADD-04";
    reason: string;
  }> = [
    {
      issue_title: "Nitrogen Deficiency & Nutrient Chlorosis",
      severity: "Moderate",
      cause_summary:
        "Older or lower leaves are turning uniformly pale yellow because fast-draining potting mix has run low on nitrogen and trace minerals after repeated watering.",
      care_steps: [
        "Trim off completely yellowed lower leaves so the plant redirects energy to new green shoots.",
        "Loosen the top 1 inch of soil and mix in 150–200g of rich organic vermicompost around the root zone.",
        "Water only when the top 1.5 inches of soil feel dry to avoid washing away fresh nutrients.",
      ],
      addonId: "ADD-03",
      reason:
        "Slow-release organic nitrogen and humic microbes in Vermicompost 5kg restore deep green chlorophyll within 10–14 days.",
    },
    {
      issue_title: "Mealybug & Sap-Sucking Pest Stress",
      severity: "Needs Attention",
      cause_summary:
        "White cottony clusters or sticky residue along leaf undersides and tender stems indicate sap-sucking pests that weaken new buds and curl leaves.",
      care_steps: [
        "Gently wipe visible white clusters off stems and leaf undersides using a damp soft cloth.",
        "Spray diluted cold-pressed Neem Oil Care Kit thoroughly across leaf undersides in the early morning or evening every 5 days.",
        "Keep the affected pot 3–4 feet away from neighboring balcony plants for one week until pests clear.",
      ],
      addonId: "ADD-04",
      reason:
        "Cold-pressed Neem Oil Care Kit suffocates mealybugs, aphids, and spider mites safely without scorching foliage.",
    },
    {
      issue_title: "Fungal Leaf Spot & Excess Moisture",
      severity: "Moderate",
      cause_summary:
        "Brown or dark spots with yellow halos typically appear when water sits on leaves overnight or humidity stays trapped around dense foliage.",
      care_steps: [
        "Snip off spotted leaves with clean scissors and discard them away from the pot soil.",
        "Water directly at the soil base in the morning rather than misting foliage late in the evening.",
        "Apply Neem Oil Care Kit weekly for 2–3 weeks as a protective botanical shield against fungal spread.",
      ],
      addonId: "ADD-04",
      reason:
        "Neem Oil Care Kit coats leaves with natural antifungal protection to stop brown spots from spreading to healthy shoots.",
    },
  ];

  let selected = scenarios[0];

  if (
    /\b(yellow|yellowing|pale|chlorosis|weak|stunt|nitrogen|nutrition|fertilizer|soil|droop)\b/i.test(
      context
    )
  ) {
    selected = scenarios[0];
  } else if (
    /\b(mealy|white|bug|bugs|pest|pests|sticky|cotton|aphid|mite|mites|insect|curl|ant|ants)\b/i.test(
      context
    )
  ) {
    selected = scenarios[1];
  } else if (
    /\b(spot|spots|brown|black|fungus|fungal|rust|blight|mildew|rot|mold)\b/i.test(
      context
    )
  ) {
    selected = scenarios[2];
  } else if (fileName) {
    const hash = Array.from(fileName).reduce(
      (acc, ch) => acc + ch.charCodeAt(0),
      0
    );
    selected = scenarios[hash % scenarios.length];
  }

  const addon = getTreatmentAddon(selected.addonId);

  return {
    tool: "diagnose_plant_photo",
    issue_title: selected.issue_title,
    severity: selected.severity,
    cause_summary: selected.cause_summary,
    care_steps: selected.care_steps,
    diagnosis_source: "fallback",
    recommended_treatment: {
      id: addon.id,
      name: addon.name,
      category: addon.category,
      selling_price: addon.selling_price,
      margin_pct: addon.margin_pct,
      stock_qty: addon.stock_qty,
      reason: selected.reason,
    },
  };
}

function formatDiagnosisReply(diag: PlantDoctorDiagnosisResult): string {
  const stepsText = diag.care_steps
    .slice(0, 3)
    .map((step, i) => `${i + 1}. ${step}`)
    .join("\n");

  return (
    `AI Plant Doctor Diagnosis: ${diag.issue_title} (${diag.severity})\n\n` +
    `Likely Cause: ${diag.cause_summary}\n\n` +
    `Practical Care Steps:\n${stepsText}`
  );
}

export async function runPlantDoctorDiagnosis(
  imageDataUrl: string,
  mimeType: string,
  userNote?: string,
  fileName?: string
): Promise<{ reply: string; toolResults: ToolResult[] }> {
  const apiKey = (
    (import.meta as unknown as { env?: Record<string, string | undefined> })
      .env?.VITE_GEMINI_API_KEY || ""
  ).trim();

  const base64Data = imageDataUrl.includes(",")
    ? imageDataUrl.split(",")[1]
    : imageDataUrl;

  if (!apiKey || !base64Data) {
    const fallback = buildFallbackDiagnosis(userNote, fileName);
    return {
      reply: formatDiagnosisReply(fallback),
      toolResults: [fallback],
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const neemAddon = getTreatmentAddon("ADD-04");
    const vermiAddon = getTreatmentAddon("ADD-03");

    const promptText =
      `You are the Sri Satyadeva Nursery Plant Doctor (Kadiyapulanka, Rajahmundry).\n` +
      `Examine this plant/leaf photo${userNote?.trim() ? ` and the customer's question: "${userNote.trim()}"` : ""}.\n` +
      `Identify the most likely plant issue or disease, explain the cause in simple terms for a home gardener or nursery buyer, and list 2-3 practical care steps.\n` +
      `Also select the single best matching nursery treatment from these two live items:\n` +
      `- "${neemAddon.id}" (${neemAddon.name}, ₹${neemAddon.selling_price}) for pests, mealybugs, aphids, spider mites, whiteflies, fungal spots, powdery mildew, or leaf curl.\n` +
      `- "${vermiAddon.id}" (${vermiAddon.name}, ₹${vermiAddon.selling_price}) for yellowing leaves, nitrogen/nutrient deficiency, pale foliage, stunted growth, or depleted potting soil.`;

    const response = await ai.models.generateContent({
      model: MODEL_ID,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || "image/jpeg",
              data: base64Data,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            issue_title: {
              type: Type.STRING,
              description:
                "Short clear name of the plant issue (e.g., Nitrogen Deficiency, Mealybug Infestation, Fungal Leaf Spot).",
            },
            severity: {
              type: Type.STRING,
              description: "One of: Mild, Moderate, Needs Attention",
            },
            cause_summary: {
              type: Type.STRING,
              description: "Simple 1-2 sentence explanation of why this happens.",
            },
            care_steps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "2 to 3 concise, practical care steps.",
            },
            addon_id: {
              type: Type.STRING,
              description: "Either ADD-04 (Neem Oil Care Kit) or ADD-03 (Vermicompost 5kg).",
            },
            treatment_reason: {
              type: Type.STRING,
              description: "One concise sentence on why this treatment helps recovery.",
            },
          },
          required: [
            "issue_title",
            "severity",
            "cause_summary",
            "care_steps",
            "addon_id",
            "treatment_reason",
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text || "{}").trim()) as {
      issue_title?: string;
      severity?: string;
      cause_summary?: string;
      care_steps?: string[];
      addon_id?: string;
      treatment_reason?: string;
    };

    if (!parsed.issue_title || !parsed.cause_summary) {
      throw new Error("Incomplete diagnosis JSON");
    }

    const addonId: "ADD-03" | "ADD-04" =
      parsed.addon_id === "ADD-03" ? "ADD-03" : "ADD-04";
    const addon = getTreatmentAddon(addonId);

    const normalizedSeverity: PlantDoctorDiagnosisResult["severity"] =
      parsed.severity === "Mild" ||
      parsed.severity === "Moderate" ||
      parsed.severity === "Needs Attention"
        ? parsed.severity
        : "Moderate";

    const careSteps =
      Array.isArray(parsed.care_steps) && parsed.care_steps.length >= 2
        ? parsed.care_steps.slice(0, 3)
        : [
            "Remove heavily damaged or yellowed leaves with clean shears.",
            `Apply ${addon.name} as directed and monitor new growth over 7 days.`,
          ];

    const result: PlantDoctorDiagnosisResult = {
      tool: "diagnose_plant_photo",
      issue_title: parsed.issue_title,
      severity: normalizedSeverity,
      cause_summary: parsed.cause_summary,
      care_steps: careSteps,
      diagnosis_source: "gemini",
      recommended_treatment: {
        id: addon.id,
        name: addon.name,
        category: addon.category,
        selling_price: addon.selling_price,
        margin_pct: addon.margin_pct,
        stock_qty: addon.stock_qty,
        reason:
          parsed.treatment_reason ||
          `${addon.name} directly targets ${parsed.issue_title.toLowerCase()} and supports fast plant recovery.`,
      },
    };

    return {
      reply: formatDiagnosisReply(result),
      toolResults: [result],
    };
  } catch {
    const fallback = buildFallbackDiagnosis(userNote, fileName);
    return {
      reply: formatDiagnosisReply(fallback),
      toolResults: [fallback],
    };
  }
}
