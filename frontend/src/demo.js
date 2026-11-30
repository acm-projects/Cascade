// Demo mode (demo_final branch): the presentation-night hike demo.

/** Any footage given to the Studio: on this branch every upload is the hike demo (only file names are sent) */
export function isDemoFiles(files) {
  return Array.from(files || []).length >= 1;
}

// The prompts typed on stage: they fill the box when it is clicked
export const DEMO_FIND_PROMPT = "Find the clips for a 15-second edit of our hike: the waterfall, each of us on our own (Kashmine, Manila, Abhishri, Sai and Mohammad), writing CASCADE on the rock, our fun moments together, and our one, two, three, Cascade.";
export const DEMO_EDIT_PROMPT = "Make a 15-second cinematic edit of our hike with a warm, nostalgic film look. Keep it clean and minimal: sharp cuts on the beat, small white name captions as each of us appears, candid fun moments, and a big bold title to finish.";
export const DEMO_SONG = "Alive Again";

// The post copy on Export for the demo edit
export const DEMO_POST = {
  name: "A Break to Touch Grass",
  caption: "Taking a break from presentation prep with Cascade. We\u2019re not sure where we are, but we\u2019re out here touching grass and reconnecting with nature. \ud83c\udf3f",
  hashtags: ["#Hiking", "#TouchGrass", "#NatureBreak", "#ReconnectWithNature", "#OutdoorTime", "#PresentationPrep"],
};
