import { useEffect, useState } from "react";
import { BarChart3, MessageSquare, ShoppingBag } from "lucide-react";
import { BuyerChatTab } from "./components/BuyerChatTab";
import { VendorCopilotTab } from "./components/VendorCopilotTab";
import {
  getInitialNurseryData,
  runClientNurseryAgent,
  runPlantDoctorDiagnosis,
} from "./lib/nurseryAgent";
import type { CartEntry, ChatMessage, NurseryApiResponse } from "./types";

type ActiveTab = "buyer" | "vendor";

const CART_STORAGE_KEY = "satyadeva_nursery_cart_v1";
const NUDGES_STORAGE_KEY = "satyadeva_nursery_retention_nudges_v1";
const BASELINE_RETENTION_NUDGES = 18;

export interface OrderConfirmation {
  orderRef: string;
  itemCount: number;
  totalAmount: number;
  confirmedAt: string;
  purchasedItems: string[];
}

function loadSavedCart(): CartEntry[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartEntry[]) : [];
  } catch {
    return [];
  }
}

function loadSavedNudgesCount(): number {
  try {
    const raw = window.localStorage.getItem(NUDGES_STORAGE_KEY);
    if (!raw) return BASELINE_RETENTION_NUDGES;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= BASELINE_RETENTION_NUDGES
      ? parsed
      : BASELINE_RETENTION_NUDGES;
  } catch {
    return BASELINE_RETENTION_NUDGES;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("buyer");
  const [nurseryData, setNurseryData] = useState<NurseryApiResponse>(() =>
    getInitialNurseryData()
  );

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome-1",
      role: "assistant",
      content:
        "Namaskaram! Welcome to Sri Satyadeva Nursery, Kadiyapulanka. Ask me for curated home or balcony bundles, or request a live B2B bulk quote with Rajahmundry transport estimates.",
    },
  ]);
  const [isSending, setIsSending] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>(() => loadSavedCart());
  const [orderConfirmation, setOrderConfirmation] =
    useState<OrderConfirmation | null>(null);
  const [careTimelineOrder, setCareTimelineOrder] =
    useState<OrderConfirmation | null>(null);
  const [retentionNudgesCount, setRetentionNudgesCount] = useState<number>(() =>
    loadSavedNudgesCount()
  );
  const [approvedAlerts, setApprovedAlerts] = useState({
    flashSale: false,
    sharedTruck: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        NUDGES_STORAGE_KEY,
        String(retentionNudgesCount)
      );
    } catch {
      // Ignore storage errors
    }
  }, [retentionNudgesCount]);

  const handleRefreshAnalysis = async () => {
    setNurseryData(getInitialNurseryData());
  };

  const handleSendMessage = async (prompt: string) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: prompt,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setIsSending(true);

    try {
      const historyPayload = nextMessages.slice(0, -1).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const result = await runClientNurseryAgent(prompt, historyPayload);

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: result.reply,
          toolResults: result.toolResults,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Could not process the nursery request.",
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleAnalyzePlantPhoto = async (
    imageDataUrl: string,
    mimeType: string,
    prompt: string,
    fileName?: string
  ) => {
    const trimmedPrompt = prompt.trim();
    const userMsg: ChatMessage = {
      id: `user-photo-${Date.now()}`,
      role: "user",
      content: trimmedPrompt || "Please diagnose this plant leaf photo.",
      imagePreview: imageDataUrl,
      imageName: fileName,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const result = await runPlantDoctorDiagnosis(
        imageDataUrl,
        mimeType,
        trimmedPrompt,
        fileName
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `doctor-${Date.now()}`,
          role: "assistant",
          content: result.reply,
          toolResults: result.toolResults,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `error-photo-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Could not analyze the uploaded plant photo.",
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleAddToCart = (entry: Omit<CartEntry, "id">) => {
    setOrderConfirmation(null);
    setCart((prev) => [
      ...prev,
      {
        ...entry,
        id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
    ]);
  };

  const handleRemoveFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePlaceOrder = () => {
    if (cart.length === 0) return;
    const totalAmount = cart.reduce((sum, item) => sum + item.amount, 0);
    const confirmation: OrderConfirmation = {
      orderRef: `SSN-${Date.now().toString().slice(-5)}`,
      itemCount: cart.length,
      totalAmount,
      confirmedAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      purchasedItems: cart.map((item) => item.title),
    };
    setOrderConfirmation(confirmation);
    setCareTimelineOrder(confirmation);
    setRetentionNudgesCount((prev) => prev + 3);
    setCart([]);
  };

  const handleApproveAlert = (alertType: "flashSale" | "sharedTruck") => {
    setApprovedAlerts((prev) => ({
      ...prev,
      [alertType]: true,
    }));
  };

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#161D18] pb-20 md:pb-12">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-[#E2E6DF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-[#161D18] whitespace-nowrap shrink-0"
          >
            Sri Satyadeva Nursery
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#556358]">
            <a
              href="#assistant"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab("buyer");
              }}
              className="hover:text-[#161D18] transition-colors whitespace-nowrap shrink-0"
            >
              Assistant
            </a>
            <a
              href="#copilot"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab("vendor");
              }}
              className="hover:text-[#161D18] transition-colors whitespace-nowrap shrink-0"
            >
              Profit Copilot
            </a>
            <a
              href="#catalog"
              onClick={() => setActiveTab("buyer")}
              className="hover:text-[#161D18] transition-colors whitespace-nowrap shrink-0"
            >
              Catalog
            </a>
            <a
              href="#routes"
              onClick={() => setActiveTab("vendor")}
              className="hover:text-[#161D18] transition-colors whitespace-nowrap shrink-0"
            >
              Routes
            </a>
          </nav>

          <button
            type="button"
            onClick={() => {
              setActiveTab("buyer");
              window.setTimeout(() => {
                document
                  .getElementById("order-quote-requests")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 60);
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Requests ({cart.length})</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Hero Context Strip */}
        <section className="bg-white border border-[#E2E6DF] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#556358]">
                Kadiyapulanka, Rajahmundry · Wholesale &amp; Retail Botanical Nursery
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#161D18] [text-wrap:balance]">
                Agentic plant bundling, B2B quotes, and nursery margin copilot
              </h1>
              <p className="text-sm text-[#556358] max-w-2xl leading-relaxed">
                Pair shade and indoor plants with high-margin care add-ons, verify live Kadiyapulanka stock with automatic 50+ and 200+ bulk pricing, and consolidate outstation trucks along NH-16.
              </p>
            </div>

            {/* Segmented 2-Tab Switcher */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2EC] rounded-xl self-start">
              <button
                type="button"
                onClick={() => setActiveTab("buyer")}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "buyer"
                    ? "bg-white text-[#14532D] shadow-xs"
                    : "text-[#556358] hover:text-[#161D18]"
                }`}
              >
                Buyer / B2B AI Chat
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("vendor")}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "vendor"
                    ? "bg-white text-[#14532D] shadow-xs"
                    : "text-[#556358] hover:text-[#161D18]"
                }`}
              >
                Vendor Profit Copilot
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[180px] lg:min-h-full bg-[#E6ECE3]">
            <img
              src="/src/assets/images/kadiyapulanka_nursery_hero_1796192760427.jpg"
              alt="Kadiyapulanka shade-net nursery rows with Areca palms and pots"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </section>

        {activeTab === "buyer" && (
          <BuyerChatTab
            plants={nurseryData.plants}
            addons={nurseryData.addons}
            messages={messages}
            isLoading={isSending}
            onSendMessage={handleSendMessage}
            onAnalyzePhoto={handleAnalyzePlantPhoto}
            cart={cart}
            onAddToCart={handleAddToCart}
            onRemoveFromCart={handleRemoveFromCart}
            onPlaceOrder={handlePlaceOrder}
            orderConfirmation={orderConfirmation}
            careTimelineOrder={careTimelineOrder}
            onDismissConfirmation={() => setOrderConfirmation(null)}
            onDismissCareTimeline={() => setCareTimelineOrder(null)}
          />
        )}

        {activeTab === "vendor" && (
          <VendorCopilotTab
            vendorSummary={nurseryData.vendor_summary}
            plants={nurseryData.plants}
            approvedAlerts={approvedAlerts}
            onApproveAlert={handleApproveAlert}
            onRefreshAnalysis={handleRefreshAnalysis}
            retentionNudgesCount={retentionNudgesCount}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (<= 15% viewport height) */}
      <nav
        aria-label="Mobile workspace switch"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#E2E6DF] grid grid-cols-2"
      >
        <button
          type="button"
          onClick={() => setActiveTab("buyer")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
            activeTab === "buyer" ? "text-[#14532D] font-semibold" : "text-[#5B695E]"
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Buyer AI Chat</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("vendor")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
            activeTab === "vendor" ? "text-[#14532D] font-semibold" : "text-[#5B695E]"
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Vendor Copilot</span>
        </button>
      </nav>
    </div>
  );
}
