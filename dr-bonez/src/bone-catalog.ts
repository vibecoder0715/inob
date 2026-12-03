// Single source of truth for Dr. Bonez's anatomy: the 15 clickable parts, extra regions, focus
// views, and the quiz bank. Pure data and pure helpers (no DOM, no clock).

export type PartCategory = "bone" | "joint" | "ligament" | "tendon";

export const PART_IDS = [
  "skull", "spine", "ribcage", "pelvis", "humerus", "radius_ulna", "hand", "femur", "tibia_fibula", "foot",
  "knee_joint", "knee_ligament", "patellar_tendon", "achilles_tendon", "shoulder_ligament",
] as const;
export type AnatomyPartId = (typeof PART_IDS)[number];

export const FOCUS_VIEW_IDS = ["front", "back", "skull", "spine", "hand", "foot", "knee"] as const;
export type FocusViewId = (typeof FOCUS_VIEW_IDS)[number];

export interface BonePartInfo {
  id: AnatomyPartId;
  label: string;
  category: PartCategory;
  boneCount?: string;
  focusView: FocusViewId;
  /** Lowercase words and phrases for offline matching (typed or spoken). */
  keywords: string[];
  /** Plain spoken facts, each at most 180 characters. */
  facts: string[];
  /** Spoken when the part pops out of the body. */
  detachQuip: string;
}

export const PARTS: Readonly<Record<AnatomyPartId, BonePartInfo>> = {
  skull: {
    id: "skull", label: "Skull", category: "bone", boneCount: "22 skull bones", focusView: "skull",
    keywords: ["skull", "cranium", "head", "jaw", "mandible", "face bones", "brain case"],
    facts: [
      "Hehehe gaga! My skull has 22 bones: 8 cranial bones guard the brain and 14 facial bones shape my handsome face.",
      "The mandible, my jaw bone, is the only skull bone that moves. Click-clack, that is how I talk!",
      "Baby skulls have soft spots called fontanelles. The bones fuse together as you grow up.",
    ],
    detachQuip: "Hehehe! I can still see you without my head. Probably. Put it back soon!",
  },
  spine: {
    id: "spine", label: "Spine", category: "bone", boneCount: "33 segments, 26 adult bones", focusView: "spine",
    keywords: ["spine", "backbone", "vertebra", "vertebrae", "vertebral column", "spinal", "sacrum", "coccyx", "tailbone", "back bone"],
    facts: [
      "Your spine starts as 33 vertebral segments and fuses into 26 adult bones: 7 cervical, 12 thoracic, 5 lumbar, the sacrum, and the coccyx.",
      "Squishy discs sit between the vertebrae like little cushions, so my backbone can bend and twist. Rattle me ribs!",
      "The spinal column protects the spinal cord, the body's main message cable to the brain.",
    ],
    detachQuip: "Whoa, no backbone! Now I really am a pushover. Hehehe!",
  },
  ribcage: {
    id: "ribcage", label: "Ribcage", category: "bone", boneCount: "24 ribs + sternum", focusView: "front",
    keywords: ["rib", "ribs", "ribcage", "rib cage", "sternum", "breastbone", "chest", "thorax", "cartilage"],
    facts: [
      "Rattle me ribs! You have 24 ribs, 12 pairs, plus the sternum, your breastbone, right in the middle.",
      "The ribcage is a bony shield for the heart and lungs. It even moves up and out every time you breathe in.",
      "Rubbery costal cartilage links most ribs to the sternum, so the cage can flex like a springy basket.",
    ],
    detachQuip: "My ribcage is out! Careful, it tickles. Hehehe gaga!",
  },
  pelvis: {
    id: "pelvis", label: "Pelvis", category: "bone", boneCount: "2 hip bones", focusView: "front",
    keywords: ["pelvis", "pelvic", "hip", "hips", "hip bone", "os coxae", "ilium", "ischium", "pubis"],
    facts: [
      "The pelvis is made of 2 hip bones, each called an os coxae, joined to the sacrum at the back.",
      "Each hip bone starts as 3 bones, the ilium, ischium, and pubis, which fuse together as you grow.",
      "The pelvis carries the weight of your upper body down into your legs. Strong stuff!",
    ],
    detachQuip: "Hehehe! Without my pelvis I cannot do the hula. Put it back!",
  },
  humerus: {
    id: "humerus", label: "Humerus", category: "bone", boneCount: "1 per arm", focusView: "front",
    keywords: ["humerus", "upper arm", "funny bone", "arm bone"],
    facts: [
      "The humerus is your upper arm bone. It runs from the shoulder to the elbow.",
      "The funny bone is not a bone at all! It is the ulnar nerve sliding past the humerus at the elbow. Hehehe, how humerus!",
    ],
    detachQuip: "My humerus is out. That is not very funny. Okay, it is a little funny!",
  },
  radius_ulna: {
    id: "radius_ulna", label: "Radius and Ulna", category: "bone", boneCount: "2 per forearm", focusView: "front",
    keywords: ["radius", "ulna", "forearm", "lower arm", "elbow"],
    facts: [
      "Your forearm has 2 bones: the radius on the thumb side and the ulna on the pinky side.",
      "The radius rolls around the ulna when you turn your palm up and down. Click-clack, try it!",
    ],
    detachQuip: "Forearm away! Now I can wave from across the room. Hehehe!",
  },
  hand: {
    id: "hand", label: "Hand", category: "bone", boneCount: "27 bones per hand", focusView: "hand",
    keywords: ["hand", "hands", "finger", "fingers", "carpal", "carpals", "metacarpal", "metacarpals", "phalanges", "phalanx", "wrist", "thumb", "knuckle"],
    facts: [
      "Each hand has 27 bones: 8 carpals in the wrist, 5 metacarpals in the palm, and 14 phalanges in the fingers.",
      "Your thumb has 2 phalanges and every other finger has 3. That adds up to 14 per hand!",
      "Hehehe gaga! Your two hands together hold 54 bones, more than a quarter of all your bones.",
    ],
    detachQuip: "Give me a hand! No really, give it back. Hehehe!",
  },
  femur: {
    id: "femur", label: "Femur", category: "bone", boneCount: "1 per thigh", focusView: "front",
    keywords: ["femur", "thigh", "thigh bone", "thighbone", "longest bone", "strongest bone"],
    facts: [
      "The femur, your thigh bone, is the longest and strongest bone in your body.",
      "The ball at the top of the femur fits into the hip socket, making a ball-and-socket joint.",
    ],
    detachQuip: "Hehehe! Hey, put my femur back before I wobble!",
  },
  tibia_fibula: {
    id: "tibia_fibula", label: "Tibia and Fibula", category: "bone", boneCount: "2 per lower leg", focusView: "front",
    keywords: ["tibia", "fibula", "shin", "shin bone", "lower leg", "calf bone"],
    facts: [
      "The tibia is your big shin bone and carries most of your weight. The thin fibula runs beside it.",
      "That bump on the inside of your ankle is the end of the tibia. The outside bump is the fibula.",
    ],
    detachQuip: "My shins are out! Now nobody can kick them. Hehehe!",
  },
  foot: {
    id: "foot", label: "Foot", category: "bone", boneCount: "26 bones per foot", focusView: "foot",
    keywords: ["foot", "feet", "toe", "toes", "tarsal", "tarsals", "metatarsal", "metatarsals", "heel", "ankle", "calcaneus"],
    facts: [
      "Each foot has 26 bones: 7 tarsals, 5 metatarsals, and 14 phalanges in the toes.",
      "The calcaneus is your heel bone, the biggest bone in the foot. The Achilles tendon pulls on it.",
      "Click-clack! Your feet arch like a bridge, which spreads out your weight when you walk.",
    ],
    detachQuip: "Hehehe! Now I really have one foot out the door!",
  },
  knee_joint: {
    id: "knee_joint", label: "Knee Joint", category: "joint", focusView: "knee",
    keywords: ["knee", "knees", "knee joint", "kneecap", "patella", "meniscus", "menisci", "hinge joint", "joint", "joints"],
    facts: [
      "The knee is a hinge joint where the femur meets the tibia. The patella, your kneecap, guards the front.",
      "Two rubbery menisci sit inside the knee like shock absorbers between the femur and the tibia.",
      "A joint is where two bones meet. Some joints hinge, some swivel, and some are fused tight.",
    ],
    detachQuip: "Knee joint popped out! Hehehe, that is why I do not skip leg day.",
  },
  knee_ligament: {
    id: "knee_ligament", label: "Knee Ligaments", category: "ligament", focusView: "knee",
    keywords: ["ligament", "ligaments", "acl", "pcl", "mcl", "lcl", "cruciate", "collateral", "knee ligament", "bone to bone"],
    facts: [
      "Hehehe gaga! Ligaments connect bone to bone. Your knee ligaments tie the femur to the tibia.",
      "The knee has 4 main ligaments: the ACL and PCL cross inside, and the MCL and LCL brace the sides.",
      "Ligaments are tough bands that keep joints from wobbling too far. Bone to bone, remember that!",
    ],
    detachQuip: "Ligaments out! Now my bones have nobody holding hands. Hehehe!",
  },
  patellar_tendon: {
    id: "patellar_tendon", label: "Patellar Tendon", category: "tendon", focusView: "knee",
    keywords: ["patellar tendon", "quadriceps tendon", "quad tendon", "tendon", "tendons", "muscle to bone", "kneecap tendon"],
    facts: [
      "Tendons connect muscle to bone. The quadriceps tendon pulls on the kneecap, and the patellar tendon ties it to the tibia.",
      "When your thigh muscle pulls, the tendons tug the tibia and your knee kicks straight. Hehehe, kick!",
      "Tendon is muscle to bone, ligament is bone to bone. Tendon tugs, ligament holds!",
    ],
    detachQuip: "Patellar tendon out! My kneecap is floating around like a lost hockey puck. Hehehe!",
  },
  achilles_tendon: {
    id: "achilles_tendon", label: "Achilles Tendon", category: "tendon", focusView: "foot",
    keywords: ["achilles", "achilles tendon", "calcaneal tendon", "heel cord", "calf", "strongest tendon"],
    facts: [
      "The Achilles tendon is the strongest tendon in the body. It connects the calf muscles to the heel bone.",
      "Every time you tiptoe or jump, the Achilles tendon pulls up on your calcaneus. Hehehe, boing!",
    ],
    detachQuip: "My Achilles tendon is out! That truly is my weak spot. Hehehe!",
  },
  shoulder_ligament: {
    id: "shoulder_ligament", label: "Shoulder Ligaments", category: "ligament", focusView: "front",
    keywords: ["shoulder", "shoulders", "shoulder joint", "glenohumeral", "shoulder ligament", "ball and socket", "ball-and-socket"],
    facts: [
      "The shoulder is a ball-and-socket joint. The ball of the humerus sits in a shallow socket on the shoulder blade.",
      "Glenohumeral ligaments connect bone to bone and help hold the shoulder ball in its socket.",
      "Your shoulder is the most mobile joint in your body. Windmill those arms! Hehehe gaga!",
    ],
    detachQuip: "Shoulder ligaments out! Now my arm feels very loose. Hehehe!",
  },
};

/** Clickable regions of the model that are not one of the 15 parts: a fact and a highlight. */
export const EXTRA_REGIONS: Readonly<Record<string, { label: string; facts: string[] }>> = {
  shoulder_girdle: {
    label: "Shoulder Girdle",
    facts: [
      "That is my shoulder girdle: the collarbone, or clavicle, in front and the shoulder blade, or scapula, behind.",
      "The clavicle is the bone that braces your shoulder out to the side. Hehehe, it is very collar-ful!",
    ],
  },
  muscles: {
    label: "Muscles",
    facts: [
      "Those red bands are muscles. Muscles pull on bones through tendons, and tendons connect muscle to bone.",
      "Muscles can only pull, never push. That is why they work in pairs, like biceps and triceps. Hehehe!",
    ],
  },
  ligaments: {
    label: "Ligaments",
    facts: [
      "Those white straps are ligaments. Ligaments connect bone to bone and keep every joint snug.",
    ],
  },
};

export type RegionId = AnatomyPartId | keyof typeof EXTRA_REGIONS;

const PART_SET: ReadonlySet<string> = new Set(PART_IDS);
export const isPartId = (s: string): s is AnatomyPartId => PART_SET.has(s);

/**
 * The anatomical region a model mesh belongs to. The left side keeps the canonical name, other
 * pieces are named `<part>__<detail>` (e.g. `hand__r`, `muscles__thigh_l`). Unknown names give null.
 */
export function regionOf(meshName: string | null | undefined): RegionId | null {
  if (!meshName) return null;
  const base = meshName.split("__")[0]!.replace(/\.\d+$/, "");
  if (isPartId(base)) return base;
  if (base in EXTRA_REGIONS) return base as RegionId;
  return null;
}

/** Every mesh of one region, in the order the model lists them. */
export function meshesOf(region: RegionId, modelParts: readonly string[]): string[] {
  return modelParts.filter((p) => regionOf(p) === region);
}

/**
 * Armature bones that share a part's name. The scanner lists them as parts, but moving one moves
 * everything it carries (the "spine" bone holds the whole upper body: that is how a pulled-out
 * spine took his head and arms with it), so they are never highlighted, faded, or popped out.
 */
export const RIG_BONES: ReadonlySet<string> = new Set(["spine"]);
/** Parts whose canonical name is a rig bone pop out this mesh instead. */
const DETACH_MESH: Partial<Record<AnatomyPartId, string>> = { spine: "spine__lumbar" };

/** The one mesh that pops out for a part: the canonical (left) mesh when present. */
export function detachMeshOf(part: AnatomyPartId, modelParts: readonly string[]): string | null {
  const special = DETACH_MESH[part];
  if (special && modelParts.includes(special)) return special;
  return modelParts.includes(part) && !RIG_BONES.has(part) ? part : meshesOf(part, modelParts).find((m) => !RIG_BONES.has(m)) ?? null;
}

/** The mesh to pull out when the student grabs `hit` on the model (the side they grabbed). */
export function grabMeshOf(part: AnatomyPartId, hit: string | null, modelParts: readonly string[]): string | null {
  if (hit && !RIG_BONES.has(hit) && regionOf(hit) === part && modelParts.includes(hit)) return hit;
  return detachMeshOf(part, modelParts);
}

export function labelOf(region: RegionId): string {
  return isPartId(region) ? PARTS[region].label : EXTRA_REGIONS[region]!.label;
}

export function factsOf(region: RegionId): string[] {
  return isPartId(region) ? PARTS[region].facts : EXTRA_REGIONS[region]!.facts;
}

/** Opacity category of a mesh, for the layer modes. */
export type LayerCategory = "bone" | "joint" | "ligament" | "tendon" | "muscle";
export function layerCategoryOf(meshName: string): LayerCategory {
  const r = regionOf(meshName);
  if (r === "muscles") return "muscle";
  if (r === "ligaments") return "ligament";
  if (r && isPartId(r)) return PARTS[r].category;
  return "bone";
}

// ---------------------------------------------------------------- focus views
export interface Callout {
  part: AnatomyPartId;
  title: string;
  detail: string;
  /** Where the pin touches the part, as fractions of its on-screen box (default: the center). */
  anchor?: { x: number; y: number };
}
export interface FocusView {
  id: FocusViewId;
  label: string;
  /** Turn the skeleton around its vertical axis (radians). */
  rotationY: number;
  /**
   * Camera framing, measured live from the model: the region to frame, how much of the view
   * height it should fill, and the camera's orbit around it (degrees). null frames the whole body.
   */
  frame: { region: AnatomyPartId; fill: number; yaw: number; pitch: number; side?: "l" | "r" } | null;
  callouts?: Callout[];
  spoken: string;
}

export const FOCUS_VIEWS: Readonly<Record<FocusViewId, FocusView>> = {
  front: { id: "front", label: "Full Front", rotationY: 0, frame: null, spoken: "Ta-da! The whole bony me, all 206 bones. Hehehe gaga!" },
  back: { id: "back", label: "Back View", rotationY: Math.PI, frame: null, spoken: "Back view! See my spine, my shoulder blades, and the Achilles tendons on my heels." },
  skull: { id: "skull", label: "Skull", rotationY: 0, frame: { region: "skull", fill: 0.62, yaw: -18, pitch: 4 }, spoken: "Skull close-up! 8 cranial bones and 14 facial bones. Do not mind the sunglasses." },
  spine: { id: "spine", label: "Spine", rotationY: Math.PI, frame: { region: "spine", fill: 0.9, yaw: 0, pitch: 0 }, spoken: "My spine! 33 segments at birth, 26 bones in grown-ups. Rattle me ribs!" },
  hand: { id: "hand", label: "Hand", rotationY: 0, frame: { region: "hand", fill: 0.55, yaw: 0, pitch: 8, side: "l" }, spoken: "My hand: 8 carpals, 5 metacarpals, and 14 phalanges. 27 bones! Hehehe!" },
  foot: { id: "foot", label: "Foot", rotationY: 0, frame: { region: "foot", fill: 0.5, yaw: -35, pitch: 22, side: "l" }, spoken: "My foot: 7 tarsals, 5 metatarsals, and 14 phalanges. 26 bones! Peek at the Achilles tendon on the heel." },
  knee: {
    id: "knee", label: "Joint: Knee", rotationY: 0,
    frame: { region: "knee_joint", fill: 0.42, yaw: -28, pitch: 6, side: "l" },
    callouts: [
      // the collateral strap on the near side of the knee, and the tendon band below the kneecap
      { part: "knee_ligament", title: "Ligament", detail: "Bone to Bone", anchor: { x: 0.1, y: 0.3 } },
      { part: "patellar_tendon", title: "Tendon", detail: "Muscle to Bone", anchor: { x: 0.5, y: 0.8 } },
    ],
    spoken: "Hehehe gaga! This is tendon and ligament! Tendon connects muscle to bone, while ligament connects bone to bone!",
  },
};

// ---------------------------------------------------------------- quiz bank
export interface QuizQuestion {
  id: string;
  prompt: string;
  expectedPart: AnatomyPartId;
  /** Lowercase words or phrases that count as a correct typed or spoken answer. */
  acceptedKeywords: string[];
  offlineTip: string;
}

export const QUIZ_BANK: readonly QuizQuestion[] = [
  { id: "q-femur", prompt: "Which is the longest and strongest bone in the body? Click it or say it!", expectedPart: "femur", acceptedKeywords: ["femur", "thigh bone", "thighbone", "thigh"], offlineTip: "It is the femur, your thigh bone. Long, strong, and very handsome." },
  { id: "q-achilles", prompt: "Which tendon connects your calf muscles to your heel bone?", expectedPart: "achilles_tendon", acceptedKeywords: ["achilles", "calcaneal", "heel cord"], offlineTip: "That is the Achilles tendon, the strongest tendon in the body." },
  { id: "q-knee-lig", prompt: "Which structures hold the femur to the tibia, bone to bone, at the knee?", expectedPart: "knee_ligament", acceptedKeywords: ["ligament", "ligaments", "acl", "mcl", "pcl", "lcl", "cruciate", "collateral"], offlineTip: "Knee ligaments! Ligaments connect bone to bone." },
  { id: "q-patellar", prompt: "Which tendon ties the kneecap to the tibia so your thigh muscle can kick?", expectedPart: "patellar_tendon", acceptedKeywords: ["patellar", "patella tendon", "quadriceps tendon", "quad tendon"], offlineTip: "The patellar tendon. Tendons connect muscle to bone." },
  { id: "q-hand", prompt: "Which body part has 27 bones: 8 carpals, 5 metacarpals, and 14 phalanges?", expectedPart: "hand", acceptedKeywords: ["hand", "hands", "fingers"], offlineTip: "The hand! 27 bones in each one." },
  { id: "q-foot", prompt: "Which body part has 26 bones, including the calcaneus heel bone?", expectedPart: "foot", acceptedKeywords: ["foot", "feet", "toes"], offlineTip: "The foot! 26 bones in each one." },
  { id: "q-spine", prompt: "Which part starts as 33 segments and becomes 26 bones in adults?", expectedPart: "spine", acceptedKeywords: ["spine", "backbone", "vertebrae", "vertebral column", "back bone"], offlineTip: "The spine, also called the vertebral column." },
  { id: "q-skull", prompt: "Which bony part protects the brain and holds the only movable bone of the head, the jaw?", expectedPart: "skull", acceptedKeywords: ["skull", "cranium", "head"], offlineTip: "The skull! The mandible is its only movable bone." },
  { id: "q-ribcage", prompt: "Which part has 24 ribs and the sternum, and shields the heart and lungs?", expectedPart: "ribcage", acceptedKeywords: ["ribcage", "rib cage", "ribs", "sternum"], offlineTip: "The ribcage, 12 pairs of ribs plus the sternum." },
  { id: "q-pelvis", prompt: "Which part is made of 2 hip bones that carry your upper body's weight into your legs?", expectedPart: "pelvis", acceptedKeywords: ["pelvis", "hip", "hips", "hip bone", "os coxae"], offlineTip: "The pelvis, also called the pelvic girdle." },
  { id: "q-humerus", prompt: "Which bone runs from your shoulder to your elbow?", expectedPart: "humerus", acceptedKeywords: ["humerus", "upper arm"], offlineTip: "The humerus, your upper arm bone. How humerus!" },
  { id: "q-forearm", prompt: "Which two bones make up your forearm, one on the thumb side and one on the pinky side?", expectedPart: "radius_ulna", acceptedKeywords: ["radius", "ulna", "forearm"], offlineTip: "The radius and the ulna." },
  { id: "q-tibia", prompt: "Which two bones make up your lower leg, with the big shin bone in front?", expectedPart: "tibia_fibula", acceptedKeywords: ["tibia", "fibula", "shin"], offlineTip: "The tibia and the fibula." },
  { id: "q-knee", prompt: "Which hinge joint, with a kneecap in front, is where the femur meets the tibia?", expectedPart: "knee_joint", acceptedKeywords: ["knee", "knee joint", "patella", "kneecap"], offlineTip: "The knee joint, a hinge joint." },
  { id: "q-shoulder", prompt: "Which ball-and-socket joint is held together by glenohumeral ligaments?", expectedPart: "shoulder_ligament", acceptedKeywords: ["shoulder", "glenohumeral"], offlineTip: "The shoulder joint and its ligaments." },
  { id: "q-tendon-def", prompt: "Tendons connect muscle to bone. Find the big tendon at the front of the knee!", expectedPart: "patellar_tendon", acceptedKeywords: ["patellar", "patella tendon", "quadriceps tendon", "knee tendon"], offlineTip: "The patellar tendon, right below the kneecap." },
  { id: "q-ligament-def", prompt: "Ligaments connect bone to bone. Find the ligaments that keep your shoulder ball in its socket!", expectedPart: "shoulder_ligament", acceptedKeywords: ["shoulder", "glenohumeral"], offlineTip: "The shoulder ligaments, the glenohumeral ligaments." },
];

export const QUIZ_LENGTH = 5;

// ---------------------------------------------------------------- knowledge for the AI
// The app shows only the skeleton: everything Dr. Bonez knows reaches the student through his
// speech bubble. These lines go into the AI's prompt ("Things you know right now"), sized to fit
// the prompt budget next to the persona: a one-line reference for every part, plus every fact
// about the structures in focus.
const CATEGORY_WORD: Record<PartCategory, string> = { bone: "bone", joint: "joint", ligament: "ligament (bone to bone)", tendon: "tendon (muscle to bone)" };

export function anatomyReference(): string {
  return PART_IDS.map((id) => {
    const p = PARTS[id];
    return `${p.label} [part:${id}]: ${CATEGORY_WORD[p.category]}${p.boneCount ? `, ${p.boneCount}` : ""}`;
  }).join("; ");
}

/** Prompt context about the anatomy, with full facts for up to two regions in focus. Pure. */
export function anatomyKnowledge(focus: readonly RegionId[] = []): string[] {
  const lines = [
    `Anatomy reference (exact, use these numbers): ${anatomyReference()}.`,
    "Core rules: tendons connect muscle to bone; ligaments connect bone to bone; an adult has 206 bones.",
  ];
  for (const r of [...new Set(focus)].slice(0, 2)) lines.push(`Facts about the ${labelOf(r)}: ${factsOf(r).join(" ")}`);
  return lines;
}

export const LINES = {
  greet: "Hehehe gaga! I am Dr. Bonez. Click any bone, ask me anything, or start a quiz!",
  correct: ["Hehehe gaga! Bone-afide genius!", "Click-clack, correct! You know your bones!", "Rattle me ribs, that is right!", "Correct! You are tibia-lievably good!"],
  wrong: "Oops! Not quite.",
  quizStart: "Quiz time! 5 questions. Click the part on me, pick it in the list, or say it. Hehehe!",
  quizDone: (score: number, total: number) => `Quiz over! You scored ${score} out of ${total}. ${score >= 4 ? "Bone-afide genius!" : score >= 2 ? "Not bad, keep rattling!" : "Practice makes perfect, my friend!"}`,
  quizStopped: "Quiz stopped. Click-clack, back to exploring!",
  quizChange: (label: string, tip: string) => `No problem, no marks lost! The answer was the ${label}. ${tip} Here comes a fresh one!`,
  quizNoFresh: "That was my last fresh question, so we stay with this one. Hehehe!",
  quizRepeatAck: "Of course! Listen closely this time.",
  quizChangeAck: "No problem, let us swap it!",
  hush: "Okay, okay, I will zip my jaw. Hehehe!",
  unclear: "Hmm, I did not catch which part you mean. Click it on me or pick it from the list!",
  allBack: "All my bones are back where they belong. Phew, hehehe!",
  layerAll: "All layers on: bones, joints, ligaments, tendons, and muscles.",
  layerSoft: "X-ray time! Bones fade so the tendons and ligaments glow. Tendon is muscle to bone, ligament is bone to bone!",
  layerBones: "Bones only! Just me and my 206 best friends.",
  tendonVsLigament: "Hehehe gaga! This is tendon and ligament! Tendon connects muscle to bone, while ligament connects bone to bone!",
  boneCount: "An adult human has 206 bones. 27 in each hand and 26 in each foot. That is more than half of them in hands and feet!",
  medical: "Hehehe, I am a skeleton, not a doctor! For aches or injuries, please ask a parent, teacher, or doctor.",
  fallback: "Hehehe gaga! Ask me about bones, joints, ligaments, or tendons. Or click any part of me!",
  aiThinking: "Hmm, let me rattle my brain...",
} as const;
