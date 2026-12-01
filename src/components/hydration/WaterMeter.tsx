"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { tapWaterAction, undoWaterAction } from "@/server/actions/hydration.actions";
import { triggerHaptic } from "@/lib/utils";
import { getLocalDateStr } from "@/lib/date";
import { Droplets, Plus, RotateCcw, Check, SlidersHorizontal } from "lucide-react";
import { HydrationLog } from "@/types";

interface WaterMeterProps {
  logs: HydrationLog[];
  targetMl?: number;
  dateStr: string;
}

const QUICK_AMOUNTS = [
  { label: "+150ml", ml: 150 },
  { label: "+250ml", ml: 250 },
  { label: "+500ml", ml: 500 },
  { label: "+1.0L", ml: 1000 },
];

export function WaterMeter({ logs, targetMl = 3000, dateStr }: WaterMeterProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const clientToday = getLocalDateStr();
  const effectiveDateStr = dateStr === clientToday ? dateStr : clientToday;

  const serverTotalMl = logs.reduce((sum, log) => sum + log.amount_ml, 0);
  const [optimisticMl, setOptimisticMl] = useState<number>(serverTotalMl);
  const [manualInput, setManualInput] = useState<string>("");
  const [showCustomControls, setShowCustomControls] = useState<boolean>(false);

  // Track exact logged entry sizes so Undo deducts the exact last amount (even for custom/preset logs)
  const localAmountsRef = useRef<number[]>(logs.map((l) => l.amount_ml));

  useEffect(() => {
    setOptimisticMl(serverTotalMl);
    localAmountsRef.current = logs.map((l) => l.amount_ml);
  }, [serverTotalMl, logs]);

  // Midnight day-reset watcher: auto-resets water to 0ml when clock crosses 12:00 AM
  useEffect(() => {
    const handleDayRollover = () => {
      setOptimisticMl(0);
      localAmountsRef.current = [];
      router.refresh();
    };

    window.addEventListener("dayRollover", handleDayRollover);

    const checkDayTransition = () => {
      const currentLocalDay = getLocalDateStr();
      if (dateStr !== currentLocalDay) {
        setOptimisticMl(0);
        localAmountsRef.current = [];
        router.refresh();
      }
    };
    const timer = setInterval(checkDayTransition, 10000);

    return () => {
      window.removeEventListener("dayRollover", handleDayRollover);
      clearInterval(timer);
    };
  }, [dateStr, router]);

  const currentMl = optimisticMl;
  const percentage = Math.min(100, Math.round((currentMl / targetMl) * 100));
  const remainingMl = Math.max(0, targetMl - currentMl);

  const logWaterAmount = (amountMl: number) => {
    const validMl = Math.round(amountMl);
    if (!Number.isFinite(validMl) || validMl <= 0) return;

    triggerHaptic("medium");
    const nextTotal = currentMl + validMl;
    setOptimisticMl(nextTotal);
    localAmountsRef.current = [...localAmountsRef.current, validMl];

    // 5-Minute Cellular Hydration Surge Logic:
    // Any water log triggers 5m surge (+0.10%/min PHY, +0.05%/min MNT recovery) if cooldown elapsed.
    if (typeof window !== "undefined") {
      const storedLastSurge = localStorage.getItem("sd_last_hydration_surge_at");
      const lastSurgeTime = storedLastSurge ? new Date(storedLastSurge).getTime() : 0;
      const now = Date.now();

      if (now - lastSurgeTime >= 5 * 60 * 1000) {
        const surgeIso = new Date(now).toISOString();
        localStorage.setItem("sd_last_hydration_surge_at", surgeIso);
        window.dispatchEvent(
          new CustomEvent("hydrationSurgeTriggered", {
            detail: { timestamp: surgeIso },
          })
        );
      }
    }

    window.dispatchEvent(
      new CustomEvent("hydrationUpdated", {
        detail: { date: effectiveDateStr, amount: validMl, newTotal: nextTotal },
      })
    );

    startTransition(async () => {
      await tapWaterAction(effectiveDateStr, validMl);
      router.refresh();
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(manualInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    logWaterAmount(parsed);
    setManualInput("");
  };

  const handleUndo = () => {
    if (currentMl <= 0) return;
    triggerHaptic("light");

    const stack = localAmountsRef.current;
    const lastAmount = stack.length > 0 ? stack[stack.length - 1] : 300;
    localAmountsRef.current = stack.slice(0, -1);

    const prevTotal = Math.max(0, currentMl - lastAmount);
    setOptimisticMl(prevTotal);

    window.dispatchEvent(
      new CustomEvent("hydrationUpdated", {
        detail: { date: effectiveDateStr, amount: -lastAmount, newTotal: prevTotal },
      })
    );

    startTransition(async () => {
      await undoWaterAction(effectiveDateStr);
      router.refresh();
    });
  };

  const parsedManual = Number(manualInput);
  const isManualValid = Number.isFinite(parsedManual) && parsedManual > 0;

  return (
    <div className="hunter-panel rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-cyan-500/25 space-y-3.5 relative overflow-hidden">
      {/* Background Glow */}
      <div className="absolute -bottom-10 -right-10 w-36 h-36 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 relative z-10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-2 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-400 shrink-0">
            <Droplets className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono truncate">
              HYDRATION METER
            </h3>
            <span className="text-[10px] text-slate-400 font-mono block truncate">
              Cellular Recovery Telemetry
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              setShowCustomControls((prev) => !prev);
            }}
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase tracking-wider transition flex items-center gap-1 ${
              showCustomControls
                ? "bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-[0_0_10px_rgba(0,229,255,0.2)]"
                : "bg-slate-900 border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40"
            }`}
            title="Toggle custom manual intake & presets"
          >
            <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
            <span>CUSTOM</span>
          </button>

          {currentMl > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={isPending}
              className="p-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-400 hover:text-white hover:border-cyan-500/40 transition disabled:opacity-40"
              title="Undo Last Log"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <span className="text-xs font-mono font-bold text-cyan-400 pl-0.5">
            {percentage}%
          </span>
        </div>
      </div>

      {/* Water Fill Progress Display */}
      <div className="flex items-center gap-3.5 sm:gap-4 relative z-10">
        {/* Animated Water Drop Resource Orb */}
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-900 border border-cyan-500/30 overflow-hidden flex items-center justify-center shrink-0 shadow-inner">
          <div
            className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-blue-600 via-cyan-500 to-cyan-400 transition-all duration-500 ease-out opacity-85"
            style={{ height: `${percentage}%` }}
          />
          <Droplets className="w-5 h-5 sm:w-6 sm:h-6 text-white relative z-10 drop-shadow" />
        </div>

        {/* Stats Readout */}
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-baseline mb-1 gap-2">
            <span className="text-lg sm:text-xl font-black font-mono text-white tracking-tight truncate">
              {currentMl.toLocaleString()} <span className="text-xs text-slate-400 font-normal">ml</span>
            </span>
            <span className="text-[11px] sm:text-xs text-slate-400 font-mono shrink-0">
              / {targetMl.toLocaleString()} ml
            </span>
          </div>

          <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-300"
              style={{ width: `${percentage}%` }}
            />
          </div>

          <span className="text-[10px] text-slate-400 font-mono mt-1 block truncate">
            {remainingMl > 0
              ? `${remainingMl.toLocaleString()} ml remaining today`
              : "Target achieved • Optimal Hydration ◆"}
          </span>
        </div>
      </div>

      {/* Primary 1-Tap +300ml Button */}
      <button
        type="button"
        onClick={() => logWaterAmount(300)}
        disabled={isPending}
        className="w-full py-2.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/50 text-cyan-300 hover:text-white font-bold text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50 shadow-[0_0_12px_rgba(0,229,255,0.12)] relative z-10"
      >
        <Plus className="w-4 h-4 text-cyan-400" />
        <span>ONE-TAP +300 ML WATER</span>
      </button>

      {/* Expandable Mobile-Responsive Quick Presets & Manual Volume Input */}
      {showCustomControls && (
        <div className="p-3 rounded-2xl bg-[#070b14]/95 border border-cyan-500/35 space-y-2.5 animate-in fade-in zoom-in-95 duration-150 relative z-10">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-400">
              QUICK PRESETS &amp; MANUAL ENTRY
            </span>
            <span className="text-[10px] font-mono text-slate-500">1-Tap or Custom ML</span>
          </div>

          {/* 4-Column Responsive Preset Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {QUICK_AMOUNTS.map((preset) => (
              <button
                key={preset.ml}
                type="button"
                disabled={isPending}
                onClick={() => logWaterAmount(preset.ml)}
                className="py-2 px-2 rounded-xl bg-slate-900 hover:bg-cyan-950/70 border border-slate-700/80 hover:border-cyan-400/70 text-cyan-300 hover:text-white font-mono text-[11px] font-bold transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <Droplets className="w-3 h-3 text-cyan-400 shrink-0" />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          {/* Manual Custom Milliliters Form */}
          <form onSubmit={handleManualSubmit} className="flex items-stretch gap-2 pt-0.5">
            <div className="flex-1 min-w-0 flex items-center rounded-xl bg-slate-950 border border-slate-700/90 focus-within:border-cyan-400 px-3 transition">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="Custom ml (e.g. 450)"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                className="w-full min-w-0 bg-transparent py-2 text-xs font-mono font-bold text-white placeholder-slate-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="text-[10px] font-mono font-bold text-cyan-400 pl-2 shrink-0">
                ML
              </span>
            </div>

            <button
              type="submit"
              disabled={isPending || !isManualValid}
              className="px-3.5 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 disabled:opacity-40 text-white font-mono font-black text-xs uppercase tracking-wider transition active:scale-95 flex items-center gap-1.5 shrink-0 shadow-[0_0_12px_rgba(0,229,255,0.2)]"
            >
              <Check className="w-3.5 h-3.5" />
              <span>LOG</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
