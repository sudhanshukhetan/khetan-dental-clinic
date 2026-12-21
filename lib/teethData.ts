export const TYPE: Record<number, any> = {
  1: {
    n: "Central incisor",
    s: "i",
    fn: "Cuts food and shapes the smile and speech (especially 'f', 'v', 's' sounds).",
    ero: ["7–8 yrs", "6–7 yrs"],
    roots: ["1 root", "1 root"],
    iss: ["trauma", "decay", "disc", "gum", "crowd"],
    extra:
      "Upper central incisors are the most visible teeth and the ones most often hurt in falls and sports. Lower centrals are the smallest teeth and often become crowded.",
  },
  2: {
    n: "Lateral incisor",
    s: "i",
    fn: "Assists the central incisor in cutting and guides the jaw when you move sideways.",
    ero: ["8–9 yrs", "7–8 yrs"],
    roots: ["1 root", "1 root"],
    iss: ["decay", "trauma", "crowd", "gum", "disc"],
    extra:
      "Upper laterals are sometimes small, peg-shaped or missing from birth. They have a thin root and curved tip, which matters if a root canal is needed.",
  },
  3: {
    n: "Canine (eye tooth)",
    s: "c",
    fn: "Tears food and guides the bite. It has the longest root and anchors the shape of the arch.",
    ero: ["11–12 yrs", "9–10 yrs"],
    roots: ["1 long root", "1 long root"],
    iss: ["impact", "wear", "gum", "decay", "crowd"],
    extra:
      "Upper canines erupt late and are the second most commonly impacted teeth after wisdom teeth. Their strong root makes them valuable to keep.",
  },
  4: {
    n: "First premolar",
    s: "p",
    fn: "Holds and crushes food between the canines and molars.",
    ero: ["10–11 yrs", "10–12 yrs"],
    roots: ["1–2 roots (often 2)", "1 root"],
    iss: ["decay", "crack", "abras", "gum", "pulp"],
    extra:
      "First premolars are sometimes removed to create space during orthodontic treatment. Notches near the gumline (abrasion) are common here.",
  },
  5: {
    n: "Second premolar",
    s: "p",
    fn: "Crushes food and supports the first molar.",
    ero: ["10–12 yrs", "11–12 yrs"],
    roots: ["1 root", "1 root"],
    iss: ["decay", "crack", "gum", "pulp", "abras"],
    extra:
      "Often has a deep groove pattern that traps food. A cracked cusp is common when a large old filling is present.",
  },
  6: {
    n: "First molar (6-year molar)",
    s: "m",
    fn: "The main grinding tooth. It guides the bite and sets the position of the other teeth.",
    ero: ["6–7 yrs", "6–7 yrs"],
    roots: ["3 roots", "2 roots"],
    iss: ["decay", "pulp", "abscess", "crack", "gum", "missing"],
    extra:
      "The first permanent tooth to appear, behind the baby teeth, so many parents mistake it for a milk tooth. Deep pits and grooves make it the tooth most often needing fillings and root canals.",
  },
  7: {
    n: "Second molar (12-year molar)",
    s: "m",
    fn: "Grinds food together with the first molar.",
    ero: ["11–13 yrs", "11–13 yrs"],
    roots: ["3 roots (can fuse)", "2 roots"],
    iss: ["decay", "pulp", "abscess", "gum", "crack"],
    extra:
      "Hard to brush because it sits far back. It can also be damaged by an impacted wisdom tooth pressing against it.",
  },
  8: {
    n: "Third molar (wisdom tooth)",
    s: "m",
    fn: "Extra grinding tooth. Many people lack space for it, so it may stay hidden or erupt at an angle.",
    ero: ["17–25 yrs", "17–25 yrs"],
    roots: ["Variable (1–4)", "Variable (1–3)"],
    iss: ["impact", "peri", "decay", "cyst", "crowd"],
    extra:
      "Most commonly impacted tooth. Removal is not needed for every wisdom tooth, but is advised when it causes infection, decay, pain or damages the tooth in front.",
  },
};

export const ISS: Record<string, any> = {
  decay: {
    n: "Tooth decay (cavity)",
    w: "Bacteria turn sugar into acid that dissolves enamel, then dentin.",
    sy: [
      "White or brown spots",
      "Sensitivity to sweet, hot or cold",
      "Visible hole or food stuck repeatedly",
      "Pain when biting",
    ],
    tx: [
      "Early: fluoride and better brushing",
      "Cavity: filling (GIC or composite)",
      "Deep: root canal and crown",
    ],
    f: "₹500 – ₹1,000 (filling)",
  },
  pulp: {
    n: "Pulpitis (nerve inflammation)",
    w: "Decay or a crack reaches the pulp (the nerve and blood vessels inside).",
    sy: [
      "Severe throbbing pain, often worse at night",
      "Lingering pain after hot or cold",
      "Pain that wakes you from sleep",
    ],
    tx: [
      "Root canal treatment to clean and seal the canals",
      "Crown afterwards to protect the tooth",
    ],
    f: "₹3,000 (molar RCT)",
  },
  abscess: {
    n: "Dental abscess",
    w: "A pocket of pus at the root tip or gum from untreated deep infection.",
    sy: [
      "Swelling of gum or face",
      "Pimple-like bump on the gum",
      "Bad taste, pain on biting",
      "Fever in spreading cases",
    ],
    tx: [
      "Drain the infection and start antibiotics if advised",
      "Root canal to save the tooth, or extraction if it cannot be saved",
    ],
    f: "RCT ₹3,000 or extraction ₹500 – ₹800",
  },
  crack: {
    n: "Cracked or fractured tooth",
    w: "Chewing hard food, grinding or large old fillings can crack a cusp or the whole tooth.",
    sy: [
      "Sharp pain on release of a bite",
      "Sensitivity to cold",
      "Rough edge felt by the tongue",
    ],
    tx: [
      "Small chip: composite repair",
      "Large crack: root canal and crown",
      "Split to the root: extraction",
    ],
    f: "₹500 – ₹1,000 (repair)",
  },
  trauma: {
    n: "Injury and fracture",
    w: "A knock or fall can chip, loosen or move the front teeth.",
    sy: [
      "Chipped edge",
      "Loose or displaced tooth",
      "Bleeding gum",
      "Darkening over weeks",
    ],
    tx: [
      "See a dentist the same day",
      "Composite build-up for chips",
      "Root canal if the nerve is damaged",
    ],
    f: "₹500 – ₹1,000 (build-up)",
  },
  gum: {
    n: "Gum disease (gingivitis / periodontitis)",
    w: "Plaque and tartar inflame the gums, and later destroy the bone around the tooth.",
    sy: [
      "Bleeding gums when brushing",
      "Bad breath",
      "Receding gums, loose teeth",
      "Swollen, red gums",
    ],
    tx: [
      "Ultrasonic scaling and polishing",
      "Deeper cleaning for advanced cases",
      "Better home care and regular recalls",
    ],
    f: "₹1,500 – ₹2,000 (scaling)",
  },
  impact: {
    n: "Impaction",
    w: "The tooth is blocked by bone, gum or neighbouring teeth and cannot erupt properly.",
    sy: [
      "Tooth missing from the arch at the expected age",
      "Pain or swelling at the back of the jaw (wisdom)",
      "Neighbouring teeth drifting or crowded",
      "Often found only on an X-ray",
    ],
    tx: [
      "Monitoring if no problem",
      "Surgical removal for an impacted wisdom tooth",
      "Exposure and orthodontic guidance for an impacted canine",
    ],
    f: "₹5,000 – ₹6,000 (impaction); ₹1,200 (surgical extraction)",
  },
  peri: {
    n: "Pericoronitis",
    w: "Infection of the gum flap partly covering a wisdom tooth where food and bacteria get trapped.",
    sy: [
      "Painful swollen gum behind the last tooth",
      "Difficulty opening the mouth",
      "Bad taste, sometimes fever",
    ],
    tx: [
      "Cleaning and irrigation, antibiotics if advised",
      "Removal of the wisdom tooth if it keeps returning",
    ],
    f: "₹300 consult + treatment as advised",
  },
  cyst: {
    n: "Cyst or damage to neighbour",
    w: "An impacted wisdom tooth can press on the second molar or, rarely, form a fluid-filled cyst around it.",
    sy: [
      "Gradual swelling of the jaw",
      "Decay on the back of the second molar",
      "Usually painless early on",
    ],
    tx: ["X-ray (OPG) to assess", "Surgical removal of the tooth and cyst"],
    f: "₹5,000 – ₹6,000 (impaction)",
  },
  crowd: {
    n: "Crowding and malalignment",
    w: "Not enough jaw space makes teeth overlap or rotate, trapping plaque.",
    sy: [
      "Overlapping or twisted teeth",
      "Difficult to clean, repeated decay or gum problems",
      "Bite problems",
    ],
    tx: [
      "Assessment for braces or aligners",
      "Extraction or space creation in selected cases",
    ],
    f: "Varies by case (orthodontics)",
  },
  disc: {
    n: "Staining and discoloration",
    w: "Tea, coffee, tobacco, fluorosis or a dead nerve can darken a tooth.",
    sy: [
      "Yellow, brown or grey colour",
      "A single tooth turning dark after injury",
    ],
    tx: [
      "Scaling to remove surface stains",
      "Tooth whitening for even shade",
      "Root canal for a dead dark tooth",
    ],
    f: "₹2,000 (whitening); ₹1,500 – ₹2,000 (scaling)",
  },
  wear: {
    n: "Wear and chipping",
    w: "Grinding at night or a deep bite wears down pointed tips.",
    sy: [
      "Flattened or short tooth tip",
      "Sensitivity",
      "Jaw or muscle ache in the morning",
    ],
    tx: ["Composite re-shaping", "Night guard advice"],
    f: "₹500 – ₹1,000 (restoration)",
  },
  abras: {
    n: "Notching at the gumline (abrasion)",
    w: "Hard brushing or acid wear creates V-shaped notches near the gum.",
    sy: ["Sensitivity to cold air or water", "Visible groove at the gumline"],
    tx: [
      "Soft brush and gentle technique",
      "GIC or composite filling to cover the notch",
    ],
    f: "₹500 – ₹1,000",
  },
  missing: {
    n: "Early loss of the tooth",
    w: "Losing this tooth early makes neighbours tilt and the opposite tooth over-erupt, changing the bite.",
    sy: ["Gap, food packing", "Bite feels uneven"],
    tx: [
      "Dental implant",
      "Fixed bridge (FPD)",
      "Removable partial denture (RPD)",
    ],
    f: "Implants vary by case",
  },
};

export const uni = (f: number) => {
  const q = Math.floor(f / 10),
    n = f % 10;
  return q === 1 ? 9 - n : q === 2 ? 8 + n : q === 3 ? 25 - n : 24 + n;
};
