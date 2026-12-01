"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Profile, PlayerAttributes, AttributeType } from "@/types";
import { allocateStatPointAction, useGraceCoinAction } from "@/server/actions/player.actions";
import { soundEffects } from "@/lib/audio/soundEffects";
import { triggerHaptic } from "@/lib/utils";
import { getRemainingPoisonTime } from "@/lib/calculations/nutrition";
import { calculateCircadianAwakeStatus, getFatigueStatus } from "@/lib/calculations/fatigue";
import {
  Coins,
  Shield,
  Sparkles,
  X,
  Skull,
  Moon,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Plus,
  Dumbbell,
  Flame,
  Zap,
  HeartPulse,
  ShieldCheck,
} from "lucide-react";

interface StatAllocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: Profile;
  attributes: PlayerAttributes;
  initialTab?: "stats" | "grace";
}

const STAT_DETAILS: Record<
  AttributeType,
  { name: string; tag: string; desc: string; icon: any; borderClass: string }
> = {
  strength: {
    name: "Strength",
    tag: "STR",
    desc: "Raw muscular force & iron tonnage mastery",
    icon: Dumbbell,
    borderClass: "border-rose-500/30 bg-rose-950/15",
  },
  agility: {
    name: "Agility",
    tag: "AGI",
    desc: "Speed, cardio endurance & reaction fluidity",
    icon: Zap,
    borderClass: "border-emerald-500/30 bg-emerald-950/15",
  },
  endurance: {
    name: "Endurance",
    tag: "END",
    desc: "Boosts physical fatigue resistance & recovery",
    icon: Flame,
    borderClass: "border-amber-500/30 bg-amber-950/15",
  },
  vitality: {
    name: "Vitality",
    tag: "VIT",
    desc: "Accelerates passive fatigue recovery & HP buffer",
    icon: HeartPulse,
    borderClass: "border-cyan-500/30 bg-cyan-950/15",
  },
  discipline: {
    name: "Discipline",
    tag: "DIS",
    desc: "Sharpens streak consistency & anti-burnout shield",
    icon: ShieldCheck,
    borderClass: "border-blue-500/30 bg-blue-950/15",
  },
  mentality: {
    name: "Mentality",
    tag: "MEN",
    desc: "Fortifies mental fatigue resistance & focus stamina",
    icon: Brain,
    borderClass: "border-violet-500/30 bg-violet-950/15",
  },
  intelligence: {
    name: "Intelligence",
    tag: "INT",
    desc: "Cognitive velocity & deep learning mastery",
    icon: Sparkles,
    borderClass: "border-sky-500/30 bg-sky-950/15",
  },
};

export function StatAllocationModal({
  isOpen,
  onClose,
  profile,
  attributes,
  initialTab = "stats",
}: StatAllocationModalProps) {
  const router = useRouter();
  const sessionState = (profile.active_session_state as any) || {};
  const trueGraceCoins = profile.grace_coins ?? sessionState.grace_coins ?? 0;

  const [activeTab, setActiveTab] = useState<"stats" | "grace">(initialTab);
  const [unallocatedPts, setUnallocatedPts] = useState(profile.unallocated_stat_points || 0);
  const [graceCoins, setGraceCoins] = useState(trueGraceCoins);
  const [localAttrs, setLocalAttrs] = useState({
    strength: Number(attributes?.strength || 1),
    agility: Number(attributes?.agility || 1),
    endurance: Number(attributes?.endurance || 1),
    vitality: Number(attributes?.vitality || 1),
    discipline: Number(attributes?.discipline || 1),
    mentality: Number(attributes?.mentality || 1),
    intelligence: Number(attributes?.intelligence || 1),
  });
  const [pendingStat, setPendingStat] = useState<AttributeType | null>(null);
  const [pendingCoinAction, setPendingCoinAction] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    setUnallocatedPts(profile.unallocated_stat_points || 0);
    setGraceCoins(profile.grace_coins ?? ((profile.active_session_state as any)?.grace_coins) ?? 0);
  }, [profile]);

  useEffect(() => {
    if (attributes) {
      setLocalAttrs({
        strength: Number(attributes.strength || 1),
        agility: Number(attributes.agility || 1),
        endurance: Number(attributes.endurance || 1),
        vitality: Number(attributes.vitality || 1),
        discipline: Number(attributes.discipline || 1),
        mentality: Number(attributes.mentality || 1),
        intelligence: Number(attributes.intelligence || 1),
      });
    }
  }, [attributes]);

  const poisonInfo = getRemainingPoisonTime(profile.poison_expires_at);
  const isCurrentlySleeping = Boolean(
    sessionState.is_sleeping ||
    sessionState.category === "sleep" ||
    sessionState.session_id === "system-compulsory-sleep-stasis" ||
    sessionState.type === "sleep"
  );
  const circadian = calculateCircadianAwakeStatus({
    lastSleepStartedAt: profile.last_sleep_started_at || sessionState.last_sleep_started_at,
    lastSleepCompletedAt: profile.last_sleep_completed_at || sessionState.last_sleep_completed_at,
    rollingSleepMinutes: profile.rolling_sleep_minutes ?? sessionState.rolling_sleep_minutes,
    isCurrentlySleeping,
    frozenAwakeHours: sessionState.frozen_awake_hours,
    createdAt: profile.created_at,
  });

  const fatigueStatus = getFatigueStatus(
    Number(profile.mental_fatigue) || 0,
    Number(profile.physical_fatigue) || 0
  );
  const isSleepDeprived = Boolean(
    profile.sleep_deprived_expires_at &&
      new Date(profile.sleep_deprived_expires_at).getTime() > Date.now()
  );

  if (!isOpen) return null;

  const handleAllocateStat = async (attr: AttributeType) => {
    if (unallocatedPts <= 0 || pendingStat) return;

    setPendingStat(attr);
    triggerHaptic("medium");
    soundEffects.purify();

    // Optimistic update
    setUnallocatedPts((prev) => Math.max(0, prev - 1));
    setLocalAttrs((prev) => ({
      ...prev,
      [attr]: Number((prev[attr] + 1).toFixed(1)),
    }));

    try {
      const res = await allocateStatPointAction(attr, 1);
      if (res && typeof res.remaining_points === "number") {
        setUnallocatedPts(res.remaining_points);
      }
      setSuccessBanner(`+1.0 ${STAT_DETAILS[attr].name.toUpperCase()} allocated permanently!`);
      setTimeout(() => setSuccessBanner(null), 4000);
      router.refresh();
    } catch (err) {
      console.error("Failed to allocate stat point:", err);
      setUnallocatedPts((prev) => prev + 1);
      setLocalAttrs((prev) => ({
        ...prev,
        [attr]: Number((prev[attr] - 1).toFixed(1)),
      }));
    } finally {
      setPendingStat(null);
    }
  };

  const handleUseCoin = async (
    type: "poison" | "circadian" | "sleep_deprivation" | "fatigue"
  ) => {
    if (graceCoins < 1 || pendingCoinAction) return;

    setPendingCoinAction(type);
    triggerHaptic("heavy");
    soundEffects.purify();

    // Optimistic deduction
    setGraceCoins((prev: number) => Math.max(0, prev - 1));

    try {
      const res = await useGraceCoinAction(type);
      setSuccessBanner(res.message);
      setGraceCoins(res.remainingCoins);
      setTimeout(() => setSuccessBanner(null), 5000);
      router.refresh();
    } catch (err: any) {
      console.error("Failed to use Grace Coin:", err);
      setGraceCoins((prev: number) => prev + 1);
    } finally {
      setPendingCoinAction(null);
    }
  };

  const hasAnyDebuff =
    poisonInfo.isPoisoned ||
    circadian.isExhaustionLockout ||
    !circadian.hasAdequateSleep ||
    isSleepDeprived ||
    fatigueStatus.tier !== "optimal";

  const statKeys: AttributeType[] = [
    "strength",
    "endurance",
    "vitality",
    "agility",
    "discipline",
    "mentality",
    "intelligence",
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg hunter-panel rounded-3xl border border-cyan-500/40 p-5 sm:p-6 shadow-[0_0_30px_rgba(0,229,255,0.15)] relative space-y-4 max-h-[90vh] overflow-y-auto text-slate-200 font-hud">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-36 bg-cyan-500/10 blur-3xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white text-blue-600 border border-blue-400/60 shadow-[0_0_15px_rgba(255,255,255,0.7)]">
              {activeTab === "stats" ? (
                <Sparkles className="w-5 h-5 fill-blue-600 text-blue-600" />
              ) : (
                <Coins className="w-5 h-5 fill-amber-500 text-amber-500" />
              )}
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-wider font-solo flex items-center gap-1.5">
                <span>{activeTab === "stats" ? "STAT MATRIX" : "SYSTEM SANCTUARY"}</span>
                <span className="text-cyan-400 font-black">
                  {activeTab === "stats" ? "// ATTRIBUTE ALLOCATION" : "// GRACE COINS"}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                {activeTab === "stats"
                  ? "Upgrade attributes permanently (+3 Stat Points per Level Up)"
                  : "1 Grace Coin = 3h Strain Relief or 60m Overtime Shield"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean Tab Switcher: Stat Points vs Grace Coins */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#070b14] border border-slate-800 relative z-10">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              setActiveTab("stats");
            }}
            className={`py-2 px-3 rounded-xl text-xs font-mono font-bold transition flex items-center justify-center gap-1.5 ${
              activeTab === "stats"
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/60 shadow-[0_0_10px_rgba(0,229,255,0.2)]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>STAT PTS ({unallocatedPts})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              setActiveTab("grace");
            }}
            className={`py-2 px-3 rounded-xl text-xs font-mono font-bold transition flex items-center justify-center gap-1.5 ${
              activeTab === "grace"
                ? "bg-amber-500/20 text-amber-300 border border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.2)]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <span>🪙</span>
            <span>GRACE COINS ({graceCoins})</span>
          </button>
        </div>

        {/* Success Banner */}
        {successBanner && (
          <div className="p-3 rounded-2xl bg-cyan-950/80 border border-cyan-500/60 text-cyan-200 text-xs font-mono flex items-center gap-2 animate-in fade-in duration-200 shadow-[0_0_12px_rgba(0,229,255,0.2)]">
            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{successBanner}</span>
          </div>
        )}

        {activeTab === "stats" ? (
          <div className="space-y-3">
            {/* Stat Points Balance Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/60 via-[#070b14]/90 to-blue-950/50 border border-cyan-400/40 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 font-bold block">
                  UNALLOCATED LEVEL-UP POINTS
                </span>
                <div className="text-xl sm:text-2xl font-black text-white font-solo flex items-center gap-2">
                  <span>{unallocatedPts} STAT POINT{unallocatedPts !== 1 ? "S" : ""}</span>
                </div>
              </div>
              <span className="text-[10px] font-mono text-slate-400 text-right max-w-[140px]">
                Earned +3 per Level Up
              </span>
            </div>

            <div className="space-y-2">
              {statKeys.map((attr) => {
                const config = STAT_DETAILS[attr];
                const Icon = config.icon;
                const currentVal = localAttrs[attr];
                const isAllocating = pendingStat === attr;

                return (
                  <div
                    key={attr}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${config.borderClass}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-xl bg-slate-900/80 border border-slate-800 shrink-0">
                        <Icon className="w-4 h-4 text-cyan-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-white uppercase tracking-wider font-mono">
                            {config.name}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400">
                            {config.tag}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 truncate max-w-[200px] sm:max-w-xs">
                          {config.desc}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono font-black text-base text-white">
                        {currentVal.toFixed(1)}
                      </span>
                      <button
                        type="button"
                        disabled={unallocatedPts <= 0 || Boolean(pendingStat)}
                        onClick={() => handleAllocateStat(attr)}
                        className="w-8 h-8 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-30 disabled:pointer-events-none text-black flex items-center justify-center font-black transition shadow-md active:scale-95"
                        title={`Allocate +1 to ${config.name}`}
                      >
                        {isAllocating ? (
                          <span className="text-[10px] font-mono">...</span>
                        ) : (
                          <Plus className="w-4 h-4 stroke-[3]" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Grace Coin Balance Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/60 via-[#070b14]/90 to-amber-900/30 border border-amber-400/40 flex items-center justify-between gap-3 shadow-[0_0_20px_rgba(245,158,11,0.15)] relative overflow-hidden">
              <div className="space-y-0.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold block">
                  AVAILABLE SANCTUARY CURRENCY
                </span>
                <div className="text-xl sm:text-2xl font-black text-white font-solo flex items-center gap-2">
                  <span>🪙 {graceCoins} GRACE COIN{graceCoins !== 1 ? "S" : ""}</span>
                </div>
                <p className="text-[10px] text-slate-400 max-w-sm">
                  Earn +1 per Level-Up, +3 on Rank Promotion, +1 Daily S-Rank Crate, +3 Weekly Streak Milestone.
                </p>
              </div>
            </div>

            {/* Active Debuffs & Purification Cards */}
            <div className="space-y-2.5">
              <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider block">
                ACTIVE ADVERSE CONDITIONS &amp; STRAIN
              </span>

              {poisonInfo.isPoisoned && (
                <div className="p-3.5 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-red-950/80 border border-red-500/70 text-red-400 shrink-0">
                      <Skull className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        <span className="text-red-400 font-black">POISON</span> // INTOXICATION ({poisonInfo.intoxicationTier.toUpperCase()})
                      </span>
                      <span className="text-[10px] font-mono text-slate-200 block">
                        -{poisonInfo.xpPenaltyPct}% XP • Time Remaining: {poisonInfo.formattedString}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={graceCoins < 1 || Boolean(pendingCoinAction)}
                    onClick={() => handleUseCoin("poison")}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-blue-600 border border-blue-400/50 text-xs font-mono font-black uppercase tracking-wider transition disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                  >
                    <Coins className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>PURGE 1 COIN (-3H)</span>
                  </button>
                </div>
              )}

              {(circadian.isExhaustionLockout || !circadian.hasAdequateSleep) && (
                <div className="p-3.5 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-red-950/80 border border-red-500/70 text-red-400 shrink-0">
                      <Moon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        <span className="text-red-400 font-black">
                          {circadian.isExhaustionLockout ? "CRITICAL EXHAUSTION" : "INADEQUATE REST"}
                        </span>
                        {" // 26H SLEEP DEFICIT"}
                      </span>
                      <span className="text-[10px] font-mono text-slate-200 block">
                        Awake: {circadian.hoursAwakeLive.toFixed(1)}h/26h • Sleep credit: {(circadian.cumulativeSleepMinutes / 60).toFixed(1)}h/4.0h
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={graceCoins < 1 || Boolean(pendingCoinAction)}
                    onClick={() => handleUseCoin("circadian")}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-blue-600 border border-blue-400/50 text-xs font-mono font-black uppercase tracking-wider transition disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                  >
                    <Coins className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>-3.0H AWAKE (+180M)</span>
                  </button>
                </div>
              )}

              {isSleepDeprived && (
                <div className="p-3.5 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-red-950/80 border border-red-500/70 text-red-400 shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        <span className="text-red-400 font-black">SLEEP DEPRIVED</span> // REST PROTOCOL DEFICIT
                      </span>
                      <span className="text-[10px] font-mono text-slate-200 block">
                        -30% XP Speed • Cognitive stamina impaired
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={graceCoins < 1 || Boolean(pendingCoinAction)}
                    onClick={() => handleUseCoin("sleep_deprivation")}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-blue-600 border border-blue-400/50 text-xs font-mono font-black uppercase tracking-wider transition disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                  >
                    <Coins className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>PURGE 1 COIN (-3H)</span>
                  </button>
                </div>
              )}

              {fatigueStatus.tier !== "optimal" && (
                <div className="p-3.5 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-red-950/80 border border-red-500/70 text-red-400 shrink-0">
                      <Brain className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        <span className="text-red-400 font-black">BIOLOGICAL STRAIN</span> // {fatigueStatus.statusLabel.toUpperCase()}
                      </span>
                      <span className="text-[10px] font-mono text-slate-200 block">
                        Physical: {profile.physical_fatigue}% • Mental: {profile.mental_fatigue}%
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={graceCoins < 1 || Boolean(pendingCoinAction)}
                    onClick={() => handleUseCoin("fatigue")}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-blue-600 border border-blue-400/50 text-xs font-mono font-black uppercase tracking-wider transition disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                  >
                    <Coins className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    <span>PURGE -30% FATIGUE</span>
                  </button>
                </div>
              )}

              {!hasAnyDebuff && (
                <div className="p-6 rounded-2xl bg-cyan-950/20 border border-cyan-500/30 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-cyan-500/10 border border-cyan-400/50 text-cyan-300 flex items-center justify-center mx-auto shadow-[0_0_14px_rgba(0,229,255,0.25)]">
                    <Shield className="w-5 h-5" />
                  </div>
                  <h4 className="text-sm font-bold text-white font-solo">
                    ALL BIOLOGICAL SYSTEMS OPTIMAL
                  </h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    No active poison, sleep exhaustion, or biological strain detected. Your {graceCoins} Grace Coin{graceCoins !== 1 ? "s are" : " is"} safely preserved for Sanctuary purification or Pure Fun Overtime Shields.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="pt-2 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-white transition"
          >
            RETURN TO SYSTEM
          </button>
        </div>
      </div>
    </div>
  );
}
