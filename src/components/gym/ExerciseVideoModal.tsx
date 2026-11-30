"use client";

import { useEffect } from "react";
import { X, Play, ExternalLink, Sparkles, CheckCircle2, Pause, Clock } from "lucide-react";
import { triggerHaptic } from "@/lib/utils";
import { getExerciseEmbedUrl, getExerciseYouTubeSearchUrl, getExerciseVideoId } from "@/lib/data/exerciseVideos";

interface ExerciseVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  exerciseId?: string | null;
  targetMuscle?: string | null;
  benchAngle?: string | null;
  instructions?: string[] | null;
  formCues?: string[] | null;
  isSetupMode?: boolean;
  setupSecondsRemaining?: number;
}

export function ExerciseVideoModal({
  isOpen,
  onClose,
  exerciseName,
  exerciseId,
  targetMuscle,
  benchAngle,
  instructions,
  formCues,
  isSetupMode = false,
  setupSecondsRemaining,
}: ExerciseVideoModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const embedUrl = getExerciseEmbedUrl(exerciseId, exerciseName);
  const searchUrl = getExerciseYouTubeSearchUrl(exerciseName);
  const hasSpecificVideo = Boolean(getExerciseVideoId(exerciseId, exerciseName));

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl hunter-panel border border-cyan-500/50 p-4 sm:p-6 shadow-[0_0_35px_rgba(0,229,255,0.25)] space-y-4 text-slate-200 relative animate-in zoom-in-95 duration-150"
      >
        {/* Header Bar */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 uppercase tracking-widest flex items-center gap-1">
                <Play className="w-2.5 h-2.5 fill-cyan-400 text-cyan-400" />
                VISUAL TECHNIQUE DIRECTIVE
              </span>

              {isSetupMode && (
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-950/90 text-amber-300 border border-amber-500/50 flex items-center gap-1 animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.25)]">
                  <Pause className="w-2.5 h-2.5 text-amber-400" />
                  PREP TIMER PAUSED {setupSecondsRemaining !== undefined ? `(${setupSecondsRemaining}s)` : ""}
                </span>
              )}
            </div>

            <h3 className="text-lg sm:text-xl font-black text-white font-solo tracking-tight truncate">
              {exerciseName}
            </h3>

            {(targetMuscle || benchAngle) && (
              <div className="flex items-center gap-2 text-xs font-mono text-slate-400 flex-wrap">
                {targetMuscle && (
                  <span className="text-cyan-300 font-semibold">{targetMuscle}</span>
                )}
                {targetMuscle && benchAngle && <span>•</span>}
                {benchAngle && (
                  <span className="text-slate-400">Position: {benchAngle}</span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 hover:text-white hover:border-cyan-400 transition shrink-0 active:scale-90"
            title="Close visual guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 16:9 Responsive Video Iframe or Fallback Card */}
        {embedUrl ? (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-cyan-500/40 shadow-2xl shadow-cyan-950/50">
            <iframe
              src={embedUrl}
              title={`${exerciseName} Visual Form Tutorial`}
              className="absolute top-0 left-0 w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-gradient-to-br from-slate-950 via-cyan-950/40 to-slate-900 border border-cyan-500/40 shadow-2xl flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-cyan-500/20 border border-cyan-400 text-cyan-400 flex items-center justify-center animate-pulse">
              <Play className="w-5 h-5 fill-cyan-400 text-cyan-400" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider font-solo">
                Technique Demonstration
              </h4>
              <p className="text-xs text-slate-400 max-w-xs">
                Tap below to open verified video tutorials for {exerciseName} directly in YouTube.
              </p>
            </div>
            <a
              href={searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => triggerHaptic("medium")}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold font-mono tracking-wider transition flex items-center gap-2 shadow-lg shadow-cyan-950 active:scale-95"
            >
              <span>WATCH ON YOUTUBE</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Deep Link Action Bar */}
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs font-mono flex-wrap">
          <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>{hasSpecificVideo ? "Curated Form Tutorial" : "Video Guide (YouTube)"}</span>
          </span>

          <a
            href={searchUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => triggerHaptic("medium")}
            className="px-2.5 py-1 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold transition flex items-center gap-1 shadow-sm active:scale-95"
            title="Open in YouTube App or Web"
          >
            <span>Open in YouTube App</span>
            <ExternalLink className="w-3 h-3 text-cyan-400" />
          </a>
        </div>

        {/* Movement Cues & Form Highlights */}
        {((formCues && formCues.length > 0) || (instructions && instructions.length > 0)) && (
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 text-xs space-y-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-400 block">
              Biomechanical Execution Cues:
            </span>
            <ul className="space-y-1.5 text-slate-300 font-mono text-[11.5px] leading-relaxed">
              {((formCues && formCues.length > 0) ? formCues : (instructions || [])).slice(0, 3).map((cue, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{cue}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Bottom Modal Actions */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-600 via-blue-600 to-cyan-500 hover:from-cyan-500 hover:to-blue-500 text-white font-black font-solo text-xs uppercase tracking-wider shadow-lg shadow-cyan-950/60 transition flex items-center justify-center gap-2 active:scale-98"
          >
            {isSetupMode ? (
              <>
                <Clock className="w-4 h-4" />
                <span>RESUME PREP COUNTDOWN</span>
              </>
            ) : (
              <>
                <X className="w-4 h-4" />
                <span>CLOSE FORM GUIDE</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
