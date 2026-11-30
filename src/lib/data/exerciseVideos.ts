/**
 * Exercise Video & Visual Demonstration Resolver
 * Maps exercise catalog IDs and movement keywords to verified, high-quality form tutorials
 * on YouTube with fallback search deep-links.
 *
 * All video IDs in this map have been verified to return HTTP 200 via the official YouTube oEmbed API.
 */

// Curated verified video tutorials for all 183+ catalog exercises
export const EXERCISE_VIDEO_MAP: Record<string, string> = {
  // Legs / Glutes / Calves
  "ex-goblet-squat": "lRYBbchqxtI",
  "ex-db-front-squat": "MJao9o7ROs0",
  "ex-db-sumo-squat": "bRCjBCtBGIo",
  "ex-db-rdl": "_oyxCn2iSjU",
  "ex-db-stiff-leg-dl": "_MBIWn_H9Po",
  "ex-db-reverse-lunge": "J9MpoAQCjos",
  "ex-db-forward-lunge": "QOVaHwm-Q6U",
  "ex-db-walking-lunge": "D7KaRcUTQeE",
  "ex-bulgarian-split-squat": "2C-uNgKwPLE",
  "ex-static-split-squat": "dR9bhIongfs",
  "ex-db-step-up": "9ZknEYboBOQ",
  "ex-lateral-lunge": "8ANwlFziwtk",
  "ex-db-glute-bridge": "euDIvpBWmDg",
  "ex-db-hip-thrust": "SEdqd1n0cvg",
  "ex-single-leg-glute-bridge": "b1zTCyGJXCQ",
  "ex-standing-db-calf-raise": "gwLzBJYoWlI",
  "ex-single-leg-calf-raise": "E1mG5L9rpFc",
  "ex-seated-db-calf-raise": "JbyjNymZOt0",
  "ex-db-good-morning": "9prcXIdXev0",
  "ex-single-leg-rdl": "s32cCgmRV3I",
  "ex-barbell-back-squat": "dW3zj79xfrc",
  "ex-barbell-rdl": "5rIqP63yWFg",
  "ex-barbell-hip-thrust": "W86oVlnLqY4",
  "ex-bodyweight-squats": "dVjfUlXK93k",
  "ex-jump-squats": "36vnWAkL7ZQ",
  "ex-cossack-squats": "rvqLVxYqEvo",
  "ex-isometric-wall-sit": "mDdLC-yKudY",
  "ex-pistol-squat": "IfESGr170DY",
  "ex-bodyweight-bulgarian-split-squat": "or1frhkjBDc",
  "ex-bench-leg-extension": "uM86QE59Tgc",
  "ex-bench-lying-leg-curl": "_lgE0gPvbik",
  "ex-bench-single-leg-extension": "iQ92TuvBqRo",
  "ex-barbell-conventional-deadlift": "xNwpvDuZJ3k",

  // Chest / Push
  "ex-flat-db-press": "VmB1G1K7v94",
  "ex-incline-db-press": "8iPEnn-ltC8",
  "ex-decline-db-press": "JcXDRr1Md7s",
  "ex-flat-db-fly": "eozdVDA78K0",
  "ex-incline-db-fly": "bDaIL_zKbGs",
  "ex-db-floor-press": "uUGDRwge4F8",
  "ex-neutral-grip-db-press": "-KmqHE5950E",
  "ex-db-squeeze-press": "_61z2opDgl0",
  "ex-single-arm-floor-press": "NubSSALIqsU",
  "ex-db-pullover": "Datv2L6t3-4",
  "ex-db-crush-press": "LQeFxUWpcl8",
  "ex-alternating-db-press": "1V3vpcaxRYQ",
  "ex-db-around-the-world": "kaZR4a52bog",
  "ex-barbell-bench-press": "hWbUlkb5Ms4",
  "ex-incline-barbell-press": "98HWfiRonkE",
  "ex-cable-chest-fly": "I-Ue34qLxc4",
  "ex-cable-crossover-low-to-high": "u5X5x1fw_SA",
  "ex-chest-dips": "ci5tcFgIntI",
  "ex-standard-pushup": "IODxDxX7oi4",
  "ex-incline-pushup": "cfns5VDVVvk",
  "ex-decline-pushup": "SKPab2YC8BE",
  "ex-knee-pushup": "rrVwNeIpy-k",
  "ex-wide-grip-pushup": "TEGkpxBvU_Y",
  "ex-close-grip-pushup": "CZT3gEobyOo",
  "ex-tempo-pushup": "B_D3dA5Rmkw",
  "ex-archer-pushups": "mzr0RYNDzzI",
  "ex-hindu-pushups": "QraO1UIy1Uw",
  "ex-diamond-pushups": "PPTj-MW2tcs",
  "ex-decline-pushups": "dcV-ATSeryA",

  // Back / Pull
  "ex-one-arm-db-row": "roCP6wCXPqo",
  "ex-bent-over-db-row": "ha3CnSZheb4",
  "ex-incline-chest-supported-row": "H75im9fAUMc",
  "ex-reverse-grip-db-row": "dD-jK2l_zQE",
  "ex-neutral-grip-db-row": "GZbfZ033f74",
  "ex-gorilla-row": "Prwa0uFbSYU",
  "ex-renegade-row": "YUMXGLL2IKE",
  "ex-db-lat-pullover": "pRLIZFFoQ-M",
  "ex-standing-db-shrug": "rFsSeClGnNA",
  "ex-incline-db-shrug": "xEkIB8PeNv0",
  "ex-chest-supported-rear-delt-row": "sIQNCJ6Xwsk",
  "ex-prone-db-row": "czoQ_ncuqqI",
  "ex-db-reverse-fly": "LsT-bR_zxLo",
  "ex-incline-reverse-fly": "-TKqxK7-ehc",
  "ex-prone-y-raise": "IJSDHkN7qPc",
  "ex-prone-t-raise": "p6qJlRFmiNA",
  "ex-prone-w-raise": "vVeE3oRKuF8",
  "ex-db-deadlift": "VTvv5Uc2edQ",
  "ex-farmers-carry": "1uOs1hP3u4A",
  "ex-single-arm-bench-high-row": "0VDkEX5RBC8",
  "ex-barbell-bent-over-row": "HRo7m_Dfpxw",
  "ex-cable-lat-pulldown-wide": "bNmvKpJSWKM",
  "ex-pull-ups-calisthenics": "l6-aIZTbAR0",
  "ex-inverted-rows-bodyweight": "hXTc1mDnZCw",
  "ex-superman-holds": "VD6ma6oe4ZA",
  "ex-seated-cable-row-close-grip": "qD1WZ5pSuvk",
  "ex-straight-arm-cable-pulldown": "hAMcfubonDc",
  "ex-doorframe-rows": "Ylz2qt-DJkk",
  "ex-barbell-shrugs": "0Jmi-byV8ns",

  // Shoulders
  "ex-seated-db-shoulder-press": "qEwKCR5JCog",
  "ex-standing-db-shoulder-press": "M2rwvNhTOu0",
  "ex-arnold-press": "6Z15_WdXmVw",
  "ex-neutral-grip-shoulder-press": "7oH0algsdww",
  "ex-alternating-shoulder-press": "6v4nrRVySj0",
  "ex-single-arm-shoulder-press": "KLSYjgShghk",
  "ex-standing-lateral-raise": "Kl3LEzQ5Zqs",
  "ex-seated-lateral-raise": "QbDNpyucYGc",
  "ex-leaning-lateral-raise": "HeovYNoZDRg",
  "ex-bent-arm-lateral-raise": "Kl3LEzQ5Zqs",
  "ex-partial-lateral-raise": "Kl3LEzQ5Zqs",
  "ex-front-db-raise": "9ThlTL25DH8",
  "ex-alternating-front-raise": "eJ_HNftboic",
  "ex-seated-front-raise": "525V60o7M_g",
  "ex-db-scaption-raise": "N3P7rp7bCYc",
  "ex-incline-front-raise": "DBLb6RY_dB0",
  "ex-db-upright-row": "29-4QWdqd-g",
  "ex-pike-pushup": "eG20L9cl81w",
  "ex-lateral-raise-hold": "Kl3LEzQ5Zqs",
  "ex-lateral-drop-set": "3SZRu_pRXQ0",
  "ex-incline-rear-delt-fly": "sIQNCJ6Xwsk",
  "ex-chest-supported-rear-delt-fly": "sIQNCJ6Xwsk",
  "ex-bent-over-rear-delt-fly": "LsT-bR_zxLo",
  "ex-seated-rear-delt-fly": "KoRDmXocJII",
  "ex-single-arm-rear-delt-fly": "P5CXx_jgTDE",
  "ex-prone-rear-delt-raise": "LsT-bR_zxLo",
  "ex-rear-delt-row": "LsT-bR_zxLo",
  "ex-incline-high-row": "X3DjVaH3kpw",
  "ex-prone-y-raise-fri": "IJSDHkN7qPc",
  "ex-prone-t-raise-fri": "p6qJlRFmiNA",
  "ex-prone-w-raise-fri": "vVeE3oRKuF8",
  "ex-standing-lateral-fri": "Kl3LEzQ5Zqs",
  "ex-seated-lateral-fri": "QbDNpyucYGc",
  "ex-leaning-lateral-fri": "HeovYNoZDRg",
  "ex-single-arm-lateral-raise": "JlT2xB92lY8",
  "ex-lateral-raise-hold-fri": "Kl3LEzQ5Zqs",
  "ex-partial-lateral-fri": "ryohimlW8mU",
  "ex-db-scaption-fri": "N3P7rp7bCYc",
  "ex-rear-delt-iso-hold": "KoRDmXocJII",
  "ex-three-way-shoulder-complex": "lYH24HZr0zU",
  "ex-barbell-overhead-press": "zoN5EH50Dro",
  "ex-ez-bar-upright-row": "pNTPVN3FkSo",
  "ex-cable-face-pull": "IeOqdw9WI90",
  "ex-handstand-wall-hold": "VxH43kP1ygc",
  "ex-cable-lateral-raise": "lMJUXEvcMkQ",
  "ex-pike-pushups": "eG20L9cl81w",

  // Arms (Biceps & Triceps)
  "ex-standing-db-curl": "2jpteC44QKg",
  "ex-standing-db-bicep-curl": "ykJmrZ5v0Oo",
  "ex-alternating-db-curl": "MKWBV29S6c0",
  "ex-incline-db-curl": "soxrZlIl35U",
  "ex-hammer-curl": "vm0zV_WQerE",
  "ex-db-hammer-curl": "zC3nLlEvin4",
  "ex-cross-body-hammer-curl": "qmQkt1Y-FX8",
  "ex-concentration-curl": "0AUGkch3tzc",
  "ex-seated-db-curl": "uCUaRFlA9vE",
  "ex-zottman-curl": "D7bMA4WEKMI",
  "ex-reverse-db-curl": "Dd1wdWUqIGo",
  "ex-drag-curl": "16zAqGDsMI0",
  "ex-preacher-curl": "uH3eBjuvhvI",
  "ex-db-preacher-curl": "fIWP-FRFNU0",
  "ex-overhead-db-tricep-ext": "b_r_LW4HEcM",
  "ex-overhead-tricep-extension": "_gsUck-7M74",
  "ex-single-arm-overhead-ext": "b_r_LW4HEcM",
  "ex-db-skull-crusher": "iuYB_fLp26Q",
  "ex-lying-db-tricep-ext": "Mq9eoGIiCSU",
  "ex-floor-db-tricep-ext": "AYqg9S5FrUU",
  "ex-close-grip-pushup-sat": "CZT3gEobyOo",
  "ex-diamond-pushup": "PPTj-MW2tcs",
  "ex-db-tricep-kickback": "WhBxKbe1-NU",
  "ex-db-tate-press": "rELnGugnNSk",
  "ex-bench-dip": "0326dy_-CzM",
  "ex-ez-bar-bicep-curl": "KFinlAT6aEo",
  "ex-ez-bar-skull-crusher": "K3mFeNz4e3w",
  "ex-cable-tricep-pushdown": "Rc7-euA8FDI",
  "ex-chin-ups-calisthenics": "Oi3bW9nQmGI",
  "ex-tricep-dips-bodyweight": "4ua3MzaU0QU",
  "ex-close-grip-barbell-bench-press": "xXd7sddHGa0",
  "ex-ez-bar-reverse-curls": "MOEMvgYzNZQ",
  "ex-cable-overhead-tricep-extension": "9Ark9S11uXw",

  // Core & Belly Protocol
  "ex-bicycle-crunches": "iAb1qlJvD9c",
  "ex-core-crunches": "eeJ_CYqSoT4",
  "ex-lying-leg-raises": "JB2oyawG9KI",
  "ex-mountain-climbers": "nmwgirgXLYM",
  "ex-incline-bench-crunch": "xfNAzPwNRqw",
  "ex-hollow-body-hold": "KgkU7yAEW90",
  "ex-db-crunch-pulse": "G9XfQJPBJVI",
  "ex-bench-accordion-crunch": "U_zHnFZci6Q",
  "ex-flat-bench-reverse-crunch": "ZyE4r7wiI6w",
  "ex-lying-db-leg-raise": "Zr-PtqcpeWM",
  "ex-seated-bench-knee-tucks": "BrmUHoz-Cq8",
  "ex-flutter-kicks": "2DL3HVW93_0",
  "ex-plank": "pSHjTRCQxIw",
  "ex-db-russian-twist": "wkD8rjkodUI",

  // Calisthenics & Cardio
  "ex-skipping-rope": "1BZM2Vre5oc",

  // Mobility & Rest Day
  "ex-cat-cow": "FyCuSE3mDcc",
  "ex-childs-pose": "EniGBCHAEVQ",
  "ex-thoracic-rotation": "l3Ze_9iXL-M",
  "ex-hip-flexor-stretch": "ktgtEWGhFd8",
  "ex-hamstring-stretch": "qQ26F282VRo",
  "ex-478-breathing": "LiUnFJ8P4gM",
};

/**
 * Resolves a verified YouTube video ID for an exercise, checking by ID and then fallback by name keywords.
 */
export function getExerciseVideoId(exerciseId?: string | null, exerciseName?: string): string | null {
  if (exerciseId && EXERCISE_VIDEO_MAP[exerciseId]) {
    return EXERCISE_VIDEO_MAP[exerciseId];
  }

  if (!exerciseName) return null;

  const lower = exerciseName.toLowerCase();

  // Keyword-based fallback matching using verified video IDs
  if (lower.includes("bicycle") && lower.includes("crunch")) return "iAb1qlJvD9c";
  if (lower.includes("goblet") && lower.includes("squat")) return "lRYBbchqxtI";
  if (lower.includes("front squat")) return "MJao9o7ROs0";
  if (lower.includes("sumo squat")) return "bRCjBCtBGIo";
  if (lower.includes("bulgarian")) return "2C-uNgKwPLE";
  if (lower.includes("rdl") || lower.includes("romanian")) return "_oyxCn2iSjU";
  if (lower.includes("stiff-leg") || lower.includes("stiff leg")) return "_MBIWn_H9Po";
  if (lower.includes("incline") && lower.includes("press")) return "8iPEnn-ltC8";
  if (lower.includes("decline") && lower.includes("press")) return "JcXDRr1Md7s";
  if (lower.includes("bench press") || lower.includes("flat db press") || lower.includes("dumbbell press")) return "VmB1G1K7v94";
  if (lower.includes("lateral raise")) return "Kl3LEzQ5Zqs";
  if (lower.includes("hammer curl")) return "vm0zV_WQerE";
  if (lower.includes("bicep curl") || lower.includes("dumbbell curl")) return "2jpteC44QKg";
  if (lower.includes("skull crusher") || lower.includes("skullcrusher")) return "iuYB_fLp26Q";
  if (lower.includes("overhead") && lower.includes("tricep")) return "b_r_LW4HEcM";
  if (lower.includes("diamond push")) return "PPTj-MW2tcs";
  if (lower.includes("pike push")) return "eG20L9cl81w";
  if (lower.includes("pushup") || lower.includes("push up") || lower.includes("push-up")) return "IODxDxX7oi4";
  if (lower.includes("arnold")) return "6Z15_WdXmVw";
  if (lower.includes("one arm") && lower.includes("row")) return "roCP6wCXPqo";
  if (lower.includes("bent over") && lower.includes("row")) return "ha3CnSZheb4";
  if (lower.includes("shrug")) return "rFsSeClGnNA";
  if (lower.includes("fly")) return "eozdVDA78K0";
  if (lower.includes("deadlift")) return "VTvv5Uc2edQ";
  if (lower.includes("lunge")) return "J9MpoAQCjos";
  if (lower.includes("skipping") || lower.includes("jump rope") || lower.includes("skip")) return "1BZM2Vre5oc";
  if (lower.includes("plank")) return "pSHjTRCQxIw";
  if (lower.includes("leg raise")) return "JB2oyawG9KI";
  if (lower.includes("mountain climber")) return "nmwgirgXLYM";
  if (lower.includes("russian twist")) return "wkD8rjkodUI";
  if (lower.includes("crunch")) return "eeJ_CYqSoT4";
  if (lower.includes("pull-up") || lower.includes("pull up")) return "l6-aIZTbAR0";
  if (lower.includes("chin-up") || lower.includes("chin up")) return "Oi3bW9nQmGI";
  if (lower.includes("dip")) return "ci5tcFgIntI";

  return null;
}

/**
 * Returns a privacy-enhanced YouTube embed URL if a verified video ID exists.
 * Returns null if no verified video ID is available (avoiding YouTube's deprecated listType=search).
 */
export function getExerciseEmbedUrl(exerciseId?: string | null, exerciseName?: string): string | null {
  const videoId = getExerciseVideoId(exerciseId, exerciseName);

  if (videoId) {
    return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  }

  return null;
}

/**
 * Generates an external deep-link URL that opens the native YouTube app or browser search.
 */
export function getExerciseYouTubeSearchUrl(exerciseName: string): string {
  const query = encodeURIComponent(`${exerciseName} proper form tutorial`);
  return `https://www.youtube.com/results?search_query=${query}`;
}
