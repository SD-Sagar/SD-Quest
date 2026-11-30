"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { logEmergencyPushupsAction } from "@/server/actions/workout.actions";
import { getEmergencyPushupTarget } from "@/lib/calculations/fatigue";
import { triggerHaptic } from "@/lib/utils";
import confetti from "canvas-confetti";
import {
  ShieldAlert,
  Flame,
  Award,
  Clock,
  CheckCircle2,
  Lock,
  X,
  Zap,
} from "lucide-react";

interface EmergencyPushupModalProps {
  isOpen: boolean;
  onClose: () => void;
  hunterLevel?: number;
  onCompleted?: () => void;
}

export function EmergencyPushupModal({
  isOpen,
  onClose,
  hunterLevel = 1,
  onCompleted,
}: EmergencyPushupModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [completedMinutesAgo, setCompletedMinutesAgo] = useState<number>(0);
  const [customMinutes, setCustomMinutes] = useState<string>("");
  const [isCustomTime, setIsCustomTime] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const targetReps = getEmergencyPushupTarget(hunterLevel);
  const activeMinutes = isCustomTime
    ? Math.max(0, parseFloat(customMinutes) || 0)
    : completedMinutesAgo;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    triggerHaptic("heavy");

    startTransition(async () => {
      try {
        const res = await logEmergencyPushupsAction({
          completedMinutesAgo: activeMinutes,
          notes: notes.trim() || undefined,
        });

        if (res.success) {
          confetti({
            particleCount: 150,
            spread: 90,
            origin: { y: 0.6 },
          });

          // Dispatch event so GymTrainerHub and other listening components update live
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("workoutCompleted", {
                detail: {
                  session: res.session,
                  isEmergencyPushups: true,
                },
              })
            );
          }

          onCompleted?.();
          router.refresh();
          onClose();
        }
      } catch (err: any) {
        console.error("Emergency pushup log error:", err);
        setErrorMsg(err?.message || "Failed to log emergency protocol.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-[#070b14] border border-cyan-500/50 rounded-2xl sm:rounded-3xl shadow-[0_0_35px_rgba(0,229,255,0.22)] overflow-hidden relative flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Background Glow */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800/80 flex items-start justify-between relative z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_#00e5ff]" />
              <span className="text-[10px] font-mono font-bold tracking-widest text-cyan-400 uppercase font-solo">
                EMERGENCY CALISTHENICS PROTOCOL
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-white font-solo tracking-tight flex items-center gap-2">
              <Zap className="w-4 h-4 text-cyan-400 fill-cyan-400" />
              <span>{targetReps} STRICT PUSH-UPS</span>
            </h2>
            <p className="text-[11px] text-slate-400 font-hud">
              Level {hunterLevel} Requirement (+5 reps every 5 levels, capped at 200).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 font-hud text-xs">
          {/* System Directive Notice Box */}
          <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-cyan-200/90 space-y-1.5 font-hud">
            <div className="flex items-center gap-1.5 font-bold text-cyan-300">
              <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Full Daily Split Completion Lock</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed font-sans">
              Logging this protocol marks <strong>Today&apos;s Split as Completed</strong> and secures <strong>Challenge 1</strong> on your Daily System Quest Board. Today&apos;s split progress is permanently locked until tomorrow&apos;s reset.
            </p>
          </div>

          {/* When Did You Complete This? (Retrospective Decay Engine) */}
          <div className="space-y-2">
            <label className="block text-[11px] font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>When did you complete the push-ups?</span>
            </label>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {[
                { label: "Just now (<5m)", mins: 0 },
                { label: "15m ago", mins: 15 },
                { label: "30m ago", mins: 30 },
                { label: "1h ago", mins: 60 },
                { label: "2h+ ago", mins: 120 },
              ].map((pill) => (
                <button
                  key={pill.mins}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    setIsCustomTime(false);
                    setCompletedMinutesAgo(pill.mins);
                  }}
                  className={`py-2 px-2 rounded-xl text-[10px] font-mono text-center transition border ${
                    !isCustomTime && completedMinutesAgo === pill.mins
                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-400 font-bold shadow-[0_0_10px_rgba(0,229,255,0.2)]"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Custom Minutes Input Option */}
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setIsCustomTime(true);
                }}
                className={`text-[10px] font-mono px-2 py-1 rounded-lg border transition ${
                  isCustomTime
                    ? "bg-cyan-500/20 text-cyan-300 border-cyan-400 font-bold"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                Custom Time
              </button>
              {isCustomTime && (
                <div className="flex items-center gap-1.5 flex-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1440"
                    placeholder="e.g. 5.01 or 45"
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    className="w-28 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
                    autoFocus
                  />
                  <span className="text-[10px] font-mono text-slate-400">minutes ago</span>
                </div>
              )}
            </div>

            {/* Live Biological Fatigue Decay Feedback */}
            <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[10.5px] font-mono space-y-1">
              <div className="flex items-center justify-between text-slate-300">
                <span>Biological Fatigue Calculation:</span>
                <span className={activeMinutes <= 5 ? "text-cyan-400 font-bold" : "text-emerald-400 font-bold"}>
                  {activeMinutes <= 5 ? "Direct Live Commit" : `Decayed (-${activeMinutes}m rest)`}
                </span>
              </div>
              <p className="text-[9.5px] text-slate-500">
                {activeMinutes <= 5
                  ? "Completed within 5 minutes: Full live physical exertion added to current biological meters."
                  : `Completed ${activeMinutes} minutes ago: Natural biological recovery is deducted down to the exact second. Your current body state receives only residual strain.`}
              </p>
            </div>
          </div>

          {/* Calibrated Rewards & Telemetry Preview */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <span className="text-[10px] uppercase font-mono text-slate-500 block">Rewards Granted</span>
              <div className="text-sm font-bold text-cyan-400 font-mono">+250 XP</div>
              <div className="text-[10px] text-slate-400 font-mono">
                +0.40 STR • +0.35 END • +0.35 DIS • +0.20 VIT
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <span className="text-[10px] uppercase font-mono text-slate-500 block">Dungeon Telemetry</span>
              <div className="text-sm font-bold text-white font-mono">~{Math.round(targetReps * 0.45)} kcal</div>
              <div className="text-[10px] text-slate-400 font-mono">
                5 Sets • Chest &amp; Triceps Heatmap Lit
              </div>
            </div>
          </div>

          {/* Optional Notes */}
          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Optional Log Notes / Sets Breakdown
            </label>
            <input
              type="text"
              placeholder="e.g. 5x20 strict bodyweight sets, good chest pump"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-red-300 text-xs font-mono">
              ⚠ {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-mono font-bold transition"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-black text-xs font-solo uppercase tracking-wider transition shadow-[0_0_20px_rgba(0,229,255,0.3)] disabled:opacity-50 flex items-center gap-2"
            >
              {isPending ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>COMMITTING...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>EXECUTE &amp; LOCK TODAY&apos;S SPLIT</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
