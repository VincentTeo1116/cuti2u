// Travel-style quiz bank (R32). 20 forced-choice questions on 7 taste axes, about places AND food.
// Option value -1 = the first pole of the axis, +1 = the second (see AXES in quizcore.js). The UI shuffles the two options and adds "Either / not sure" (0).
// This is a TASTE profile used only to nudge ranking. It is not a psychological test and makes no such claim (real MBTI is a trademark and not reliable).
// Texts are English keys: the UI renders them through t() and public/lang/*.js hold the translations.
const o = (text, v) => ({ text, v });

export const BANK = [
  { id: "p1", axis: "pace", kind: "place", q: "Your ideal day trip looks like...", opts: [o("One or two places, with plenty of time to linger", -1), o("As many sights as I can fit in", 1)] },
  { id: "p2", axis: "pace", kind: "place", q: "Your mornings on holiday are for...", opts: [o("A slow start and a long breakfast", -1), o("An early start to beat the crowds", 1)] },
  { id: "p3", axis: "pace", kind: "food", q: "On a food trail you would rather...", opts: [o("Sit down and enjoy one great meal", -1), o("Hop between stalls and try a bit of everything", 1)] },

  { id: "s1", axis: "social", kind: "place", q: "You would rather spend the evening...", opts: [o("In a quiet spot with a view", -1), o("In a buzzing night market", 1)] },
  { id: "s2", axis: "social", kind: "place", q: "Which sounds more like you?", opts: [o("Peaceful temples and gardens", -1), o("Busy markets and street life", 1)] },
  { id: "s3", axis: "social", kind: "food", q: "For dinner you would pick...", opts: [o("A calm, cosy cafe", -1), o("A loud, crowded hawker centre", 1)] },

  { id: "n1", axis: "nature", kind: "place", q: "Given a free afternoon you would choose...", opts: [o("A museum or a heritage walk", -1), o("A trail, a beach or a waterfall", 1)] },
  { id: "n2", axis: "nature", kind: "place", q: "Your best holiday photo is of...", opts: [o("Old shophouses and colourful temples", -1), o("Rainforest, islands and sunsets", 1)] },
  { id: "n3", axis: "nature", kind: "place", q: "You would rather learn about...", opts: [o("How history shaped a place", -1), o("The wildlife and landscapes around it", 1)] },

  { id: "a1", axis: "adventure", kind: "place", q: "Your style of exploring is...", opts: [o("Comfortable and well organised", -1), o("Off the beaten path, with surprises", 1)] },
  { id: "a2", axis: "adventure", kind: "place", q: "When it rains you would...", opts: [o("Switch to an air-conditioned indoor plan", -1), o("Grab a raincoat and carry on", 1)] },
  { id: "a3", axis: "adventure", kind: "place", q: "Which activity sounds better?", opts: [o("A relaxed boat ride or a spa", -1), o("Hiking, diving or caving", 1)] },

  { id: "m1", axis: "spend", kind: "food", q: "A great meal is...", opts: [o("Delicious and cheap", -1), o("Worth paying more for a special place", 1)] },
  { id: "m2", axis: "spend", kind: "place", q: "On holiday you would rather spend on...", opts: [o("Saving money so the trip lasts longer", -1), o("Comfort and unique experiences", 1)] },
  { id: "m3", axis: "spend", kind: "food", q: "Which would you pick for lunch?", opts: [o("A roadside stall", -1), o("A nice restaurant with a view", 1)] },

  { id: "f1", axis: "food", kind: "food", q: "A dish on the menu you cannot pronounce...", opts: [o("I will stick to what I know", -1), o("Order it!", 1)] },
  { id: "f2", axis: "food", kind: "food", q: "Unusual local specialities, like durian or fermented dishes...", opts: [o("No, thanks", -1), o("Yes, I will try them", 1)] },
  { id: "f3", axis: "food", kind: "food", q: "Breakfast while travelling should be...", opts: [o("Something familiar, like toast and eggs", -1), o("What the locals eat, like nasi lemak", 1)] },

  { id: "l1", axis: "plan", kind: "place", q: "Before a trip you...", opts: [o("Plan each day and book ahead", -1), o("Book the flight and see what happens", 1)] },
  { id: "l2", axis: "plan", kind: "place", q: "With a free hour in a new town you...", opts: [o("Check the map for the best spot", -1), o("Just wander", 1)] },
];
