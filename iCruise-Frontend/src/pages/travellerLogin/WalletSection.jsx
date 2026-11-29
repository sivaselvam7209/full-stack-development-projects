import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import travellerWalletIcon from "../../assets/traveller_wallet.png";
import transactionUpIcon from "../../assets/transaction-up.png";
import transactionDownIcon from "../../assets/transaction-down.png";
import { goToStripe } from "@/utils/stripePayment";

const BASE = import.meta.env.VITE_API_BASE_URL || "";

const COPY = {
  en: {
    title: "My Wallet",
    subtitle: "Manage your balance and transactions",
    balance: "Wallet Balance",
    available: "Available for cruise bookings",
    addFunds: "Add Funds",
    viewHistory: "View History",
    recent: "Recent Wallet Transactions",
    viewAll: "View all",
    history: "Wallet Transaction History",
    noTransactions: "No wallet transactions yet.",
    loadError: "Unable to load your wallet. Please try again.",
    retry: "Retry",
    amount: "Amount",
    amountPlaceholder: "Enter amount",
    continueToPayment: "Continue to payment",
    cancel: "Cancel",
    invalidAmount: "Enter an amount greater than zero.",
    maximumAmount: "The maximum top-up amount is 1,000,000.",
    topupError: "Unable to start the wallet top-up.",
    topupSuccess: "Funds were added to your wallet successfully.",
    credit: "Wallet Credit",
    debit: "Wallet Debit",
    pending: "Pending",
    failed: "Failed",
    reversed: "Reversed",
  },
  ar: {
    title: "محفظتي",
    subtitle: "إدارة رصيدك ومعاملاتك",
    balance: "رصيد المحفظة",
    available: "متاح لحجوزات الرحلات البحرية",
    addFunds: "إضافة أموال",
    viewHistory: "عرض السجل",
    recent: "أحدث معاملات المحفظة",
    viewAll: "عرض الكل",
    history: "سجل معاملات المحفظة",
    noTransactions: "لا توجد معاملات في المحفظة حتى الآن.",
    loadError: "تعذر تحميل المحفظة. يرجى المحاولة مرة أخرى.",
    retry: "إعادة المحاولة",
    amount: "المبلغ",
    amountPlaceholder: "أدخل المبلغ",
    continueToPayment: "المتابعة إلى الدفع",
    cancel: "إلغاء",
    invalidAmount: "أدخل مبلغاً أكبر من صفر.",
    maximumAmount: "الحد الأقصى للشحن هو 1,000,000.",
    topupError: "تعذر بدء شحن المحفظة.",
    topupSuccess: "تمت إضافة الأموال إلى محفظتك بنجاح.",
    credit: "إيداع في المحفظة",
    debit: "خصم من المحفظة",
    pending: "قيد الانتظار",
    failed: "فشلت",
    reversed: "معكوسة",
  },
};

const getErrorMessage = async (response, fallback) => {
  const data = await response.json().catch(() => ({}));
  return typeof data.detail === "string" ? data.detail : fallback;
};

function TransactionRow({ transaction, currency, locale, copy, isLast = false }) {
  const type = String(transaction.transaction_type || "").toUpperCase();
  const status = String(transaction.status || "").toUpperCase();
  const positive = type === "CREDIT";
  const amount = Number(transaction.amount || 0);
  const title = transaction.description || (positive ? copy.credit : copy.debit);
  const amountText = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
  }).format(amount);
  const date = transaction.created_at
    ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }).format(new Date(transaction.created_at))
    : "—";
  const statusText = status === "PENDING"
    ? copy.pending
    : status === "FAILED"
      ? copy.failed
      : status === "REVERSED"
        ? copy.reversed
        : "";

  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-3 py-3.5 ${!isLast ? "mb-2" : ""}`}>
      <div className="flex min-w-0 items-center gap-3">
        <div className={`h-11 w-11 shrink-0 overflow-hidden rounded-xl ${positive ? "bg-emerald-50" : "bg-orange-50"}`}>
          <img
            loading="lazy"
            src={positive ? transactionUpIcon : transactionDownIcon}
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-[#1A1A2E]">{title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <p className="text-xs text-gray-400">{date}</p>
            {statusText && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                status === "PENDING"
                  ? "bg-amber-100 text-amber-700"
                  : status === "FAILED"
                    ? "bg-red-100 text-red-600"
                    : "bg-blue-100 text-blue-600"
              }`}>
                {statusText}
              </span>
            )}
          </div>
        </div>
      </div>
      <p className={`shrink-0 text-sm font-bold sm:text-base ${positive ? "text-emerald-600" : "text-red-500"}`} dir="ltr">
        {positive ? "+" : "−"}{amountText}
      </p>
    </div>
  );
}

export default function WalletSection() {
  const { i18n } = useTranslation();
  const isAr = i18n.language?.startsWith("ar");
  const locale = isAr ? "ar-EG" : "en-US";
  const copy = COPY[isAr ? "ar" : "en"];

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [addFundsOpen, setAddFundsOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState("");
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupError, setTopupError] = useState("");
  const [topupSuccess, setTopupSuccess] = useState(
    () => new URLSearchParams(window.location.search).get("topup") === "success"
  );

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${BASE}/wallet/dashboard`, {
        credentials: "include",
        headers: { "Accept-Language": isAr ? "ar" : "en" },
        signal,
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, copy.loadError));
      setDashboard(await response.json());
    } catch (err) {
      if (err.name !== "AbortError") setError(err.message || copy.loadError);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [copy.loadError, isAr]);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const money = useMemo(() => new Intl.NumberFormat(locale, {
    style: "currency",
    currency: dashboard?.currency || "USD",
    maximumFractionDigits: 2,
  }), [dashboard?.currency, locale]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await fetch(`${BASE}/wallet/transactions`, {
        credentials: "include",
        headers: { "Accept-Language": isAr ? "ar" : "en" },
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, copy.loadError));
      const data = await response.json();
      setHistory(Array.isArray(data.transactions) ? data.transactions : []);
    } catch (err) {
      setHistoryError(err.message || copy.loadError);
    } finally {
      setHistoryLoading(false);
    }
  }, [copy.loadError, isAr]);

  const openHistory = () => {
    setHistoryOpen(true);
    if (!history && !historyLoading) loadHistory();
  };

  const startTopup = async () => {
    const amount = Number(topupAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setTopupError(copy.invalidAmount);
      return;
    }
    if (amount > 1_000_000) {
      setTopupError(copy.maximumAmount);
      return;
    }

    setTopupLoading(true);
    setTopupError("");
    try {
      const response = await fetch(`${BASE}/payments/stripe/create-topup-session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          currency: (dashboard?.currency || "USD").toLowerCase(),
          locale: isAr ? "ar" : "en",
        }),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, copy.topupError));
      const data = await response.json();
      if (!data.url && !data.client_secret) throw new Error(copy.topupError);

      localStorage.setItem("stripe_booking", JSON.stringify({
        source: "wallet_dashboard",
        bookingRef: null,
        currency: dashboard?.currency || "USD",
        topupAmount: amount,
      }));
      goToStripe(data);   // hosted page, or Stripe's form in Arabic
    } catch (err) {
      setTopupError(err.message || copy.topupError);
      setTopupLoading(false);
    }
  };

  const dismissSuccess = () => {
    setTopupSuccess(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("topup");
    url.searchParams.set("tab", "wallet");
    window.history.replaceState({}, "", `${url.pathname}?${url.searchParams.toString()}`);
  };

  const recent = dashboard?.recent_transactions || [];

  return (
    <section className="flex w-full max-w-4xl flex-col gap-5" aria-labelledby="wallet-heading">
      <div>
        <h2 id="wallet-heading" className="text-2xl font-bold text-[#111827]">{copy.title}</h2>
        <p className="mt-1 text-sm text-[#4B5563]">{copy.subtitle}</p>
      </div>

      {topupSuccess && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <span>{copy.topupSuccess}</span>
          <button type="button" onClick={dismissSuccess} aria-label={copy.cancel}><X size={17} /></button>
        </div>
      )}

      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2F67EA] to-[#173C91] p-6 sm:p-8">
        <div className="absolute end-6 top-6 flex h-14 w-14 items-center justify-center rounded-full bg-white/20 sm:end-8 sm:top-8 sm:h-16 sm:w-16">
          <img loading="lazy" src={travellerWalletIcon} alt="" className="h-8 w-8 object-contain" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/80">{copy.balance}</p>
        {loading ? (
          <div className="mt-3 h-14 w-48 animate-pulse rounded-xl bg-white/20" />
        ) : (
          <p className="mt-2 text-4xl font-bold text-white sm:text-5xl" dir="ltr">
            {money.format(Number(dashboard?.balance || 0))}
          </p>
        )}
        <p className="mt-4 text-sm text-white/85 sm:text-base">{copy.available}</p>

        <div className="mt-6 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => { setTopupError(""); setTopupAmount(""); setAddFundsOpen(true); }}
            className="flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#275ED4] transition hover:bg-white/90"
          >
            <Plus size={18} strokeWidth={2.5} /> {copy.addFunds}
          </button>
          <button
            type="button"
            onClick={openHistory}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/50 bg-white/20 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/30"
          >
            {copy.viewHistory}
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button type="button" onClick={() => loadDashboard()} className="mt-3 rounded-lg bg-[#3869EB] px-4 py-2 text-sm font-semibold text-white">
            {copy.retry}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#3869EB]/60 bg-[#F8FAFD] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-[#1A1A2E]">{copy.recent}</h3>
            <button type="button" onClick={openHistory} className="flex shrink-0 items-center gap-1 text-sm font-semibold text-[#3869EB] hover:underline">
              {copy.viewAll} <ArrowRight size={14} className={isAr ? "rotate-180" : ""} />
            </button>
          </div>
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((item) => <div key={item} className="h-[70px] animate-pulse rounded-xl bg-gray-200" />)}
            </div>
          ) : recent.length ? (
            recent.map((transaction, index) => (
              <TransactionRow
                key={transaction.transaction_reference || index}
                transaction={transaction}
                currency={dashboard?.currency}
                locale={locale}
                copy={copy}
                isLast={index === recent.length - 1}
              />
            ))
          ) : (
            <p className="py-8 text-center text-sm text-gray-400">{copy.noTransactions}</p>
          )}
        </div>
      )}

      {addFundsOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="add-funds-title">
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <button type="button" onClick={() => setAddFundsOpen(false)} disabled={topupLoading} className="absolute end-5 top-5 text-gray-400 hover:text-gray-700" aria-label={copy.cancel}>
              <X size={20} />
            </button>
            <h3 id="add-funds-title" className="text-xl font-bold text-[#1A1A2E]">{copy.addFunds}</h3>
            <label className="mt-5 block text-sm font-medium text-gray-700" htmlFor="wallet-topup-amount">{copy.amount}</label>
            <div className="mt-2 flex items-center rounded-xl border border-gray-300 px-4 focus-within:border-[#3869EB]">
              <span className="text-sm font-semibold text-gray-500">{dashboard?.currency || "USD"}</span>
              <input
                id="wallet-topup-amount"
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                value={topupAmount}
                onChange={(event) => { setTopupAmount(event.target.value); setTopupError(""); }}
                onKeyDown={(event) => { if (event.key === "Enter" && !topupLoading) startTopup(); }}
                placeholder={copy.amountPlaceholder}
                className="w-full bg-transparent px-3 py-3 outline-none"
                autoFocus
                dir="ltr"
              />
            </div>
            {topupError && <p className="mt-2 text-xs text-red-500">{topupError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setAddFundsOpen(false)} disabled={topupLoading} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100">
                {copy.cancel}
              </button>
              <button type="button" onClick={startTopup} disabled={topupLoading} className="flex items-center gap-2 rounded-xl bg-[#3869EB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                {topupLoading && <Loader2 size={16} className="animate-spin" />}
                {copy.continueToPayment}
              </button>
            </div>
          </div>
        </div>
      )}

      {historyOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="wallet-history-title">
          <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 id="wallet-history-title" className="text-xl font-bold text-[#1A1A2E]">{copy.history}</h3>
              <button type="button" onClick={() => setHistoryOpen(false)} className="text-gray-400 hover:text-gray-700" aria-label={copy.cancel}><X size={21} /></button>
            </div>
            <div className="overflow-y-auto pe-1">
              {historyLoading ? (
                <div className="flex justify-center py-12"><Loader2 size={28} className="animate-spin text-[#3869EB]" /></div>
              ) : historyError ? (
                <div className="py-10 text-center">
                  <p className="text-sm text-red-500">{historyError}</p>
                  <button type="button" onClick={loadHistory} className="mt-3 rounded-lg bg-[#3869EB] px-4 py-2 text-sm font-semibold text-white">{copy.retry}</button>
                </div>
              ) : history?.length ? (
                history.map((transaction, index) => (
                  <TransactionRow
                    key={transaction.transaction_reference || index}
                    transaction={transaction}
                    currency={dashboard?.currency}
                    locale={locale}
                    copy={copy}
                    isLast={index === history.length - 1}
                  />
                ))
              ) : (
                <p className="py-12 text-center text-sm text-gray-400">{copy.noTransactions}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
