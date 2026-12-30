import {
  Activity,
  AlarmClock,
  Apple,
  Bath,
  BedDouble,
  Bike,
  BookOpen,
  Brain,
  BriefcaseBusiness,
  Code2,
  Coffee,
  Droplets,
  Dumbbell,
  Flame,
  Flower2,
  Footprints,
  Glasses,
  GlassWater,
  GraduationCap,
  Guitar,
  HandHeart,
  Headphones,
  HeartPulse,
  Languages,
  Laptop,
  Leaf,
  LightbulbOff,
  MoonStar,
  Mountain,
  Music,
  NotebookPen,
  Palette,
  PencilLine,
  PersonStanding,
  PhoneOff,
  Pill,
  Salad,
  ScrollText,
  ShowerHead,
  Smile,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Timer,
  Trophy,
  Users,
  Utensils,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { HABIT_ICONS, type Habit, type HabitIcon } from './model';

export const habitIconMap: Record<HabitIcon, LucideIcon> = {
  activity: Activity,
  book: BookOpen,
  brain: Brain,
  briefcase: BriefcaseBusiness,
  code: Code2,
  droplet: Droplets,
  dumbbell: Dumbbell,
  footprints: Footprints,
  heart: HeartPulse,
  leaf: Leaf,
  moon: MoonStar,
  pencil: PencilLine,
  sun: Sun,
  users: Users,
};

/**
 * Icons added after the first fourteen. A habit keeps one of the first fourteen
 * in `icon` as well, because copies of Daymark older than these icons only
 * accept those and would refuse the whole habit list otherwise. They show the
 * `icon` one; this version shows the glyph.
 */
const EXTRA_GLYPHS = {
  sunrise: { icon: Sunrise, label: 'Sunrise', fallback: 'sun' },
  sunset: { icon: Sunset, label: 'Sunset', fallback: 'sun' },
  alarm: { icon: AlarmClock, label: 'Alarm', fallback: 'sun' },
  glass: { icon: GlassWater, label: 'Glass of water', fallback: 'droplet' },
  snowflake: { icon: Snowflake, label: 'Cold', fallback: 'droplet' },
  shower: { icon: ShowerHead, label: 'Shower', fallback: 'droplet' },
  bath: { icon: Bath, label: 'Bath', fallback: 'droplet' },
  waves: { icon: Waves, label: 'Swim', fallback: 'droplet' },
  pill: { icon: Pill, label: 'Pill', fallback: 'heart' },
  coffee: { icon: Coffee, label: 'Coffee', fallback: 'sun' },
  salad: { icon: Salad, label: 'Salad', fallback: 'leaf' },
  apple: { icon: Apple, label: 'Apple', fallback: 'leaf' },
  utensils: { icon: Utensils, label: 'Meal', fallback: 'heart' },
  flame: { icon: Flame, label: 'Flame', fallback: 'activity' },
  zap: { icon: Zap, label: 'Energy', fallback: 'activity' },
  bike: { icon: Bike, label: 'Bike', fallback: 'activity' },
  stretch: { icon: PersonStanding, label: 'Stretch', fallback: 'activity' },
  mountain: { icon: Mountain, label: 'Hike', fallback: 'footprints' },
  trophy: { icon: Trophy, label: 'Trophy', fallback: 'activity' },
  flower: { icon: Flower2, label: 'Flower', fallback: 'leaf' },
  wind: { icon: Wind, label: 'Breath', fallback: 'leaf' },
  sprout: { icon: Sprout, label: 'Sprout', fallback: 'leaf' },
  sparkles: { icon: Sparkles, label: 'Sparkles', fallback: 'brain' },
  smile: { icon: Smile, label: 'Smile', fallback: 'heart' },
  'hand-heart': { icon: HandHeart, label: 'Prayer', fallback: 'heart' },
  scroll: { icon: ScrollText, label: 'Scripture', fallback: 'book' },
  glasses: { icon: Glasses, label: 'Reading glasses', fallback: 'book' },
  notebook: { icon: NotebookPen, label: 'Journal', fallback: 'pencil' },
  graduation: { icon: GraduationCap, label: 'Study', fallback: 'book' },
  languages: { icon: Languages, label: 'Language', fallback: 'brain' },
  laptop: { icon: Laptop, label: 'Laptop', fallback: 'code' },
  timer: { icon: Timer, label: 'Timer', fallback: 'briefcase' },
  target: { icon: Target, label: 'Target', fallback: 'briefcase' },
  headphones: { icon: Headphones, label: 'Headphones', fallback: 'brain' },
  music: { icon: Music, label: 'Music', fallback: 'heart' },
  palette: { icon: Palette, label: 'Art', fallback: 'pencil' },
  guitar: { icon: Guitar, label: 'Guitar', fallback: 'pencil' },
  'phone-off': { icon: PhoneOff, label: 'Phone away', fallback: 'brain' },
  'lights-out': { icon: LightbulbOff, label: 'Lights out', fallback: 'moon' },
  bed: { icon: BedDouble, label: 'Bed', fallback: 'moon' },
} satisfies Record<string, { icon: LucideIcon; label: string; fallback: HabitIcon }>;

export type ExtraGlyph = keyof typeof EXTRA_GLYPHS;
export type HabitGlyphId = HabitIcon | ExtraGlyph;

const LEGACY_LABELS: Record<HabitIcon, string> = {
  activity: 'Pulse',
  book: 'Book',
  brain: 'Brain',
  briefcase: 'Work',
  code: 'Code',
  droplet: 'Water',
  dumbbell: 'Weights',
  footprints: 'Walk',
  heart: 'Heart',
  leaf: 'Leaf',
  moon: 'Moon',
  pencil: 'Pencil',
  sun: 'Sun',
  users: 'People',
};

export const EXTRA_GLYPH_IDS = Object.keys(EXTRA_GLYPHS) as ExtraGlyph[];

/** The picker's order: the first fourteen, then the newer ones. */
export const ALL_GLYPHS: HabitGlyphId[] = [...HABIT_ICONS, ...EXTRA_GLYPH_IDS];

export function isExtraGlyph(value: unknown): value is ExtraGlyph {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EXTRA_GLYPHS, value);
}

export function isHabitGlyph(value: unknown): value is HabitGlyphId {
  return isExtraGlyph(value) || HABIT_ICONS.includes(value as HabitIcon);
}

/** One of the first fourteen, for copies of Daymark that don't know the newer icons. */
export function legacyIconFor(glyph: HabitGlyphId): HabitIcon {
  return isExtraGlyph(glyph) ? EXTRA_GLYPHS[glyph].fallback : glyph;
}

export function glyphLabel(glyph: HabitGlyphId) {
  return isExtraGlyph(glyph) ? EXTRA_GLYPHS[glyph].label : LEGACY_LABELS[glyph];
}

export function glyphOf(habit: Pick<Habit, 'icon' | 'glyph'>): HabitGlyphId {
  return habit.glyph && isHabitGlyph(habit.glyph) ? habit.glyph : habit.icon;
}

/** Both fields for a chosen icon. The glyph is left off when the first fourteen already have it. */
export function glyphFields(glyph: HabitGlyphId): Pick<Habit, 'icon' | 'glyph'> {
  return isExtraGlyph(glyph) ? { icon: legacyIconFor(glyph), glyph } : { icon: glyph, glyph: undefined };
}

export function glyphComponent(glyph: HabitGlyphId): LucideIcon {
  return isExtraGlyph(glyph) ? EXTRA_GLYPHS[glyph].icon : habitIconMap[glyph];
}

export function HabitGlyph({ icon, label }: { icon: HabitGlyphId; label?: string }) {
  const Icon = glyphComponent(icon);
  return <Icon aria-hidden={label ? undefined : true} aria-label={label} />;
}
