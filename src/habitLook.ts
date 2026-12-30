import { glyphFields, type HabitGlyphId } from './icons';
import { HABIT_COLORS, type Habit, type TimeSlot } from './model';

const LIME = HABIT_COLORS[0];
const VIOLET = HABIT_COLORS[1];
const CORAL = HABIT_COLORS[2];
const CYAN = HABIT_COLORS[3];
const GOLD = HABIT_COLORS[4];
const PINK = HABIT_COLORS[5];
const MINT = HABIT_COLORS[6];
const BLUE = HABIT_COLORS[7];

interface LookRule {
  match: RegExp;
  /** The first is the usual one. The others stand in when a routine already uses it. */
  glyphs: HabitGlyphId[];
  color: string;
  category: string;
}

/** Checked in order, so the more particular words come first ("cold shower" before "shower"). */
const RULES: LookRule[] = [
  { match: /\b(cold (shower|plunge|bath)|ice bath|cold exposure)\b/, glyphs: ['snowflake', 'shower'], color: BLUE, category: 'Recovery' },
  { match: /\b(water|hydrat\w*|electrolytes?)\b/, glyphs: ['glass', 'droplet'], color: CYAN, category: 'Health' },
  { match: /\b(creatine|vitamins?|supplements?|pills?|meds|medicine|magnesium|omega|fish oil)\b/, glyphs: ['pill'], color: PINK, category: 'Health' },
  { match: /\b(sun ?light|sunshine|sunrise|morning light|sun)\b/, glyphs: ['sunrise', 'sun'], color: GOLD, category: 'Health' },
  { match: /\b(mantras?|affirmations?|chant\w*|visuali[sz]\w*)\b/, glyphs: ['sparkles'], color: VIOLET, category: 'Mind' },
  { match: /\b(yoga nidra|nsdr|power nap|nap)\b/, glyphs: ['moon', 'bed'], color: VIOLET, category: 'Recovery' },
  { match: /\b(lights? (out|off)|screens? off)\b/, glyphs: ['lights-out', 'moon'], color: VIOLET, category: 'Recovery' },
  { match: /\b(sleep|bed ?time|bed|wind down)\b/, glyphs: ['bed', 'moon'], color: VIOLET, category: 'Recovery' },
  { match: /\b(cardio|hiit|zone 2|heart rate)\b/, glyphs: ['heart', 'flame'], color: CORAL, category: 'Movement' },
  { match: /\b(run|running|jog\w*|sprints?)\b/, glyphs: ['activity', 'zap'], color: CORAL, category: 'Movement' },
  { match: /\b(work ?outs?|gym|lift\w*|weights?|strength|push-?ups?|pull-?ups?|squats?|bench|deadlifts?|planks?|abs|core)\b/, glyphs: ['dumbbell', 'trophy'], color: CORAL, category: 'Movement' },
  { match: /\b(bike|biking|cycl\w*|spin)\b/, glyphs: ['bike'], color: LIME, category: 'Movement' },
  { match: /\b(swim\w*|laps)\b/, glyphs: ['waves'], color: CYAN, category: 'Movement' },
  { match: /\b(hike|hiking|climb\w*)\b/, glyphs: ['mountain'], color: MINT, category: 'Movement' },
  { match: /\b(walk\w*|steps|stroll)\b/, glyphs: ['footprints', 'mountain'], color: MINT, category: 'Movement' },
  { match: /\b(yoga|stretch\w*|mobility|foam roll\w*|flexibility)\b/, glyphs: ['stretch', 'flower'], color: MINT, category: 'Movement' },
  { match: /\b(meditat\w*|mindful\w*|sit still)\b/, glyphs: ['flower', 'leaf'], color: MINT, category: 'Mind' },
  { match: /\b(breath\w*|pranayama|box breathing)\b/, glyphs: ['wind', 'leaf'], color: CYAN, category: 'Mind' },
  { match: /\b(journal\w*|diary|morning pages|reflect\w*)\b/, glyphs: ['notebook', 'pencil'], color: GOLD, category: 'Mind' },
  { match: /\b(gratitude|grateful|thank\w*)\b/, glyphs: ['hand-heart', 'smile'], color: PINK, category: 'Mind' },
  { match: /\b(religious|scripture|bible|gita|quran|torah|sutras?|devotional|spiritual)\b/, glyphs: ['scroll', 'hand-heart'], color: GOLD, category: 'Mind' },
  { match: /\b(pray\w*|church|mosque|temple|puja|namaz|worship)\b/, glyphs: ['hand-heart', 'scroll'], color: GOLD, category: 'Mind' },
  { match: /\b(read\w*|books?|pages|novel|kindle)\b/, glyphs: ['book', 'glasses'], color: BLUE, category: 'Mind' },
  { match: /\b(study\w*|class\w*|homework|lectures?|course\w*|exam|flash ?cards?)\b/, glyphs: ['graduation', 'book'], color: BLUE, category: 'Craft' },
  { match: /\b(code|coding|leetcode|program\w*|ship)\b/, glyphs: ['code', 'laptop'], color: LIME, category: 'Craft' },
  { match: /\b(deep work|focus\w*|pomodoro)\b/, glyphs: ['target', 'timer'], color: LIME, category: 'Craft' },
  { match: /\b(work|research|project|emails?|inbox)\b/, glyphs: ['laptop', 'briefcase', 'timer'], color: LIME, category: 'Craft' },
  { match: /\b(phone|screen time|social media|instagram|tiktok|doom ?scroll\w*|youtube)\b/, glyphs: ['phone-off'], color: PINK, category: 'Mind' },
  { match: /\b(coffee|tea|matcha)\b/, glyphs: ['coffee'], color: GOLD, category: 'Health' },
  { match: /\b(salad|veg\w*|fruits?|greens)\b/, glyphs: ['salad', 'apple'], color: MINT, category: 'Health' },
  { match: /\b(breakfast|lunch|dinner|meals?|eat\w*|protein|cook\w*|fast\w*)\b/, glyphs: ['utensils', 'apple'], color: CORAL, category: 'Health' },
  { match: /\b(guitar)\b/, glyphs: ['guitar', 'music'], color: PINK, category: 'Craft' },
  { match: /\b(music|piano|sing\w*|instrument|practice)\b/, glyphs: ['music', 'headphones'], color: PINK, category: 'Craft' },
  { match: /\b(podcast|audiobook|listen\w*)\b/, glyphs: ['headphones'], color: VIOLET, category: 'Mind' },
  { match: /\b(spanish|french|hindi|german|japanese|language|duolingo|vocab\w*)\b/, glyphs: ['languages'], color: CYAN, category: 'Craft' },
  { match: /\b(draw\w*|paint\w*|sketch\w*|art|design)\b/, glyphs: ['palette', 'pencil'], color: PINK, category: 'Craft' },
  { match: /\b(write|writing|blog|essay)\b/, glyphs: ['pencil', 'notebook'], color: GOLD, category: 'Craft' },
  { match: /\b(call|family|friends?|mom|dad|parents|text back)\b/, glyphs: ['users', 'smile'], color: PINK, category: 'Relationships' },
  { match: /\b(teeth|floss\w*|skin ?care|brush)\b/, glyphs: ['smile', 'sparkles'], color: CYAN, category: 'Health' },
  { match: /\b(wake|alarm|get up)\b/, glyphs: ['alarm', 'sunrise'], color: GOLD, category: 'Health' },
  { match: /\b(shower|bath)\b/, glyphs: ['shower', 'bath'], color: CYAN, category: 'Health' },
  { match: /\b(plan\w*|review|goals?)\b/, glyphs: ['target', 'notebook'], color: LIME, category: 'Craft' },
];

/** For names nothing above matches: an icon for the time of day, in a color the routine hasn't used yet. */
const BY_SLOT: Record<TimeSlot, HabitGlyphId[]> = {
  morning: ['sunrise', 'coffee', 'zap'],
  afternoon: ['sun', 'target', 'zap'],
  evening: ['sunset', 'moon', 'sparkles'],
  anytime: ['sparkles', 'sprout', 'activity'],
};

export interface HabitLook {
  glyph: HabitGlyphId;
  color: string;
  category: string;
}

function words(name: string) {
  return ` ${name.toLowerCase().replace(/[^\p{L}\p{N}+\- ]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
}

/**
 * Picks an icon, a color and a category from a habit's name. `taken` holds the
 * icons a routine already uses, so habits made together each get their own.
 */
export function suggestLook(name: string, slot: TimeSlot = 'anytime', taken: ReadonlySet<HabitGlyphId> = new Set()): HabitLook {
  const text = words(name);
  const rule = RULES.find((candidate) => candidate.match.test(text));
  if (rule) {
    const glyph = rule.glyphs.find((candidate) => !taken.has(candidate)) ?? rule.glyphs[0];
    return { glyph, color: rule.color, category: rule.category };
  }
  const options = BY_SLOT[slot];
  const glyph = options.find((candidate) => !taken.has(candidate)) ?? options[0];
  const color = slot === 'morning' ? GOLD : slot === 'afternoon' ? LIME : slot === 'evening' ? VIOLET : MINT;
  return { glyph, color, category: 'Health' };
}

/** The look as habit fields. */
export function lookFields(look: HabitLook): Pick<Habit, 'icon' | 'glyph' | 'color' | 'category'> {
  return { ...glyphFields(look.glyph), color: look.color, category: look.category };
}
