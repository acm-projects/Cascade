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

// Past projects shown on the Projects page (grid and carousel view) next to the real ones. They live only in the
// browser: opening does nothing, and favorite / archive / trash change them here, never on the server.
const DAY = 24 * 60 * 60;
const now = Date.now() / 1000;
export const DEMO_PAST_PROJECTS = [
  { id: "demo-past-1", name: "Got caught playing this", thumbnail_url: "/demo-projects/got-caught-playing-this.jpg", created_at: now - 9 * DAY, updated_at: now - 2 * DAY, clip_count: 9 },
  { id: "demo-past-4", name: "Siblings OR dating", thumbnail_url: "/demo-projects/siblings-or-dating.jpg", created_at: now - 8 * DAY, updated_at: now - 5 * DAY, clip_count: 7 },
  { id: "demo-past-2", name: "Suiiiiii", thumbnail_url: "/demo-projects/suiiiiii.jpg", created_at: now - 16 * DAY, updated_at: now - 11 * DAY, clip_count: 14 },
  { id: "demo-past-5", name: "BTS concert recap", thumbnail_url: "/demo-projects/bts-concert-recap.jpg", created_at: now - 21 * DAY, updated_at: now - 18 * DAY, clip_count: 11 },
  { id: "demo-past-3", name: "Untitled project", thumbnail_url: "/demo-projects/untitled-project.jpg", created_at: now - 30 * DAY, updated_at: now - 25 * DAY, clip_count: 6 },
].map((project) => ({ ...project, past: true }));
// Their order in the Projects carousel, left to right; the newest real project sits after the first two
export const DEMO_RIBBON_ORDER = ["demo-past-5", "demo-past-2", "demo-past-3", "demo-past-1", "demo-past-4"];
