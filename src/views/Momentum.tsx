import {
  AlertCircle,
  Check,
  Flame,
  Gift,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { SLOT_LABELS } from '../day-slots';
import { HabitGlyph } from '../icons';
import { isPopOn, playPop, savePop } from '../lists/chime';
import type { PointsSettings } from '../model';
import {
  GOAL_PRESETS,
  MAX_SHIELDS,
  countdownToMidnight,
  liveCombo,
  streakAtRisk,
  type DayScore,
  type Momentum,
} from '../points';
import type { RoutineGroup } from '../routine';
import { Dialog, themeHabitColor } from '../ui';

function Ring({ pct, complete }: { pct: number; complete: boolean }) {
  const radius = 31;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, pct)) / 100) * circumference;
  return (
    <div className={complete ? 'hud-ring is-complete' : 'hud-ring'} role="img" aria-label={`${pct} percent of today done`}>
      <svg viewBox="0 0 76 76" aria-hidden="true">
        <circle className="hud-ring-track" cx="38" cy="38" r={radius} />
        <circle className="hud-ring-fill" cx="38" cy="38" r={radius} strokeDasharray={circumference} strokeDashoffset={offset} />
      </svg>
      <strong aria-hidden="true">{pct}%</strong>
    </div>
  );
}

/** The top of Today: how much is done, the goal, the streak and, when points are on, the level. */
export function MomentumHud({ momentum, settings, now, onOpen }: {
  momentum: Momentum;
  settings: PointsSettings;
  now: Date;
  onOpen: () => void;
}) {
  const { today, streak, shields, level } = momentum;
  const perfect = today.total > 0 && today.done === today.total;
  const atRisk = streakAtRisk(today, now);
  const combo = settings.on ? liveCombo(today, now.getTime()) : 0;
  const toGoal = Math.max(0, Math.ceil((settings.goalPct / 100) * today.total) - today.done);

  return (
    <section className={`momentum-hud${perfect ? ' is-perfect' : ''}${atRisk ? ' is-at-risk' : ''}`} aria-label="Today’s progress">
      <div className="hud-primary">
        <Ring pct={today.pct} complete={perfect} />
        <div className="hud-summary">
          <div className="hud-headline">
            <strong>{perfect ? 'Everything done' : `${today.done} of ${today.total} done`}</strong>
            <span>
              {perfect
                ? 'A perfect day'
                : today.goalMet
                  ? `Goal of ${settings.goalPct}% met`
                  : atRisk
                    ? countdownToMidnight(now)
                    : `${toGoal} more to reach ${settings.goalPct}%`}
            </span>
          </div>
          {settings.on && (
            <div className="hud-level-row">
              <span className="level-pill"><Trophy aria-hidden="true" /> Level {level.level}</span>
              <div className="xp-bar" role="progressbar" aria-label="Points toward the next level" aria-valuemin={0} aria-valuemax={level.nextLevelXp} aria-valuenow={level.currentXp}>
                <span style={{ width: `${level.progressPct}%` }} />
              </div>
              <span className="xp-label">{today.xp} points today</span>
            </div>
          )}
        </div>
        <button type="button" className="icon-button hud-settings" onClick={onOpen} aria-label="Streak and daily goal settings">
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </div>

      <div className="hud-badges">
        <button type="button" className={`hud-chip is-streak${atRisk ? ' is-pulsing' : ''}`} onClick={onOpen}>
          <Flame aria-hidden="true" />
          <span>{streak > 0 ? <><strong>{streak}</strong> day streak{atRisk ? ', at risk' : ''}</> : 'Start a streak'}</span>
        </button>
        {settings.on && (
          <button type="button" className="hud-chip is-shield" onClick={onOpen} title="A shield covers a missed day">
            <Shield aria-hidden="true" />
            <span><strong>{shields}</strong> of {MAX_SHIELDS} shields</span>
          </button>
        )}
        {combo >= 2 && (
          <span className="hud-chip is-combo">
            <Zap aria-hidden="true" />
            <span><strong>{combo}×</strong> combo</span>
          </span>
        )}
        {today.partsCleared.map((part) => (
          <span className="hud-chip is-cleared" key={part}>
            <Check aria-hidden="true" />
            <span>{SLOT_LABELS[part]} cleared</span>
          </span>
        ))}
      </div>

      {(settings.reward || settings.penalty) && (
        <button type="button" className="stake-strip" onClick={onOpen}>
          {settings.reward && (
            <span className="stake is-reward"><Gift aria-hidden="true" /> At {settings.goalPct}%: {settings.reward}</span>
          )}
          {settings.penalty && (
            <span className="stake is-penalty"><AlertCircle aria-hidden="true" /> If not: {settings.penalty}</span>
          )}
        </button>
      )}
    </section>
  );
}

export function PointsDialog({ momentum, settings, onSave, onClose }: {
  momentum: Momentum;
  settings: PointsSettings;
  onSave: (settings: PointsSettings) => void;
  onClose: () => void;
}) {
  const [goalPct, setGoalPct] = useState(settings.goalPct);
  const [reward, setReward] = useState(settings.reward);
  const [penalty, setPenalty] = useState(settings.penalty);
  const [on, setOn] = useState(settings.on);
  const [sound, setSound] = useState(isPopOn);

  return (
    <Dialog title="Streak and daily goal" narrow onClose={onClose}>
      <form
        className="points-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          savePop(sound);
          onSave({ ...settings, on, goalPct, reward: reward.trim().slice(0, 120), penalty: penalty.trim().slice(0, 120) });
          onClose();
        }}
      >
        <div className="points-tiles">
          <div className="points-tile is-streak">
            <Flame aria-hidden="true" />
            <strong>{momentum.streak} day streak</strong>
            <span>Longest {momentum.best}</span>
          </div>
          {on && (
            <>
              <div className="points-tile is-level">
                <Trophy aria-hidden="true" />
                <strong>Level {momentum.level.level}</strong>
                <span>{momentum.level.currentXp} of {momentum.level.nextLevelXp} to the next</span>
              </div>
              <div className="points-tile is-shield">
                <Shield aria-hidden="true" />
                <strong>{momentum.shields} of {MAX_SHIELDS}</strong>
                <span>shields left</span>
              </div>
            </>
          )}
        </div>

        <fieldset>
          <legend>Daily goal</legend>
          <div className="goal-presets" role="group" aria-label="Daily goal">
            {GOAL_PRESETS.map((pct) => (
              <button type="button" key={pct} className={goalPct === pct ? 'selected' : ''} aria-pressed={goalPct === pct} onClick={() => setGoalPct(pct)}>
                {pct}%
              </button>
            ))}
          </div>
          <p className="points-note">
            Finish {goalPct}% of the day’s habits and tasks to keep the streak going.
            {on ? ' A missed day uses a shield instead of ending the streak. Finishing everything earns one back.' : ''}
          </p>
        </fieldset>

        <label className="field">
          <span>Reward for reaching it</span>
          <input value={reward} maxLength={120} placeholder="An episode tonight" onChange={(event) => setReward(event.target.value)} />
        </label>
        <label className="field">
          <span>If I miss it</span>
          <input value={penalty} maxLength={120} placeholder="No scrolling tomorrow morning" onChange={(event) => setPenalty(event.target.value)} />
        </label>

        <button type="button" className={on ? 'setting-row is-on' : 'setting-row'} aria-pressed={on} onClick={() => setOn(!on)}>
          <Trophy aria-hidden="true" />
          <span><strong>Points and levels</strong><small>{on ? 'On. 10 for a habit, more for combos and cleared parts of the day' : 'Off'}</small></span>
        </button>
        <button type="button" className={sound ? 'setting-row is-on' : 'setting-row'} aria-pressed={sound} onClick={() => setSound(!sound)}>
          {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          <span><strong>Sound</strong><small>{sound ? 'On when you check something off, on this device' : 'Off on this device'}</small></span>
        </button>

        <footer>
          <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button-primary"><Check aria-hidden="true" /> Save</button>
        </footer>
      </form>
    </Dialog>
  );
}

/* Confetti and the points that float up when something is checked off. */

type Tier = 'normal' | 'combo' | 'section' | 'perfect';

interface Burst {
  id: number;
  x: number;
  y: number;
  label: string;
  tier: Tier;
}

const PIECES = 12;
const BIG_PIECES = 22;
const PIECE_COLORS = ['--habit-lime', '--habit-cyan', '--habit-gold', '--habit-coral', '--habit-pink', '--habit-violet'];

function pieceStyle(index: number, total: number, spread: number): CSSProperties {
  const angle = (Math.PI * 2 * index) / total + (index % 2 === 0 ? -0.14 : 0.14);
  const distance = spread * (0.72 + ((index * 37) % 10) / 18);
  return {
    '--dx': `${Math.round(Math.cos(angle) * distance)}px`,
    '--dy': `${Math.round(Math.sin(angle) * distance - 18)}px`,
    '--rot': `${((index * 67) % 240) - 120}deg`,
    '--piece': `var(${PIECE_COLORS[index % PIECE_COLORS.length]})`,
  } as CSSProperties;
}

function describeGain(before: DayScore, after: DayScore, pointsOn: boolean, streak: number, levelUp?: number): { label: string; tier: Tier } {
  const gained = after.xp - before.xp;
  const plus = pointsOn ? ` +${gained}` : '';
  if (after.perfect && !before.perfect) return { label: `Perfect day!${plus}`, tier: 'perfect' };
  if (pointsOn && levelUp) return { label: `Level ${levelUp}!${plus}`, tier: 'perfect' };
  if (after.goalMet && !before.goalMet) return { label: `Goal met, ${streak} day streak${plus}`, tier: 'section' };
  const cleared = after.partsCleared.find((part) => !before.partsCleared.includes(part));
  if (cleared) return { label: `${SLOT_LABELS[cleared]} cleared!${plus}`, tier: 'section' };
  if (after.combo >= 2) return { label: pointsOn ? `${after.combo}× combo +${gained}` : `${after.combo} in a row`, tier: 'combo' };
  return { label: pointsOn ? `+${gained}` : '', tier: 'normal' };
}

/**
 * Watches today's score. When it goes up right after a tap, it sends up a
 * burst from the button that was tapped. Wrap the page in `onClickCapture`.
 */
export function useCelebrations(today: DayScore | null, pointsOn: boolean, streak: number, level: number) {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const lastTap = useRef<{ x: number; y: number; at: number } | null>(null);
  const previous = useRef<DayScore | null>(today);
  const previousLevel = useRef(level);
  const count = useRef(0);
  const timers = useRef(new Set<number>());

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  const onClickCapture = useCallback((event: MouseEvent<HTMLElement>) => {
    const button = (event.target as HTMLElement).closest('button');
    if (!button) return;
    const rect = button.getBoundingClientRect();
    lastTap.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, at: Date.now() };
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = today;
    const levelBefore = previousLevel.current;
    previousLevel.current = level;
    const tap = lastTap.current;
    if (!before || !today || before.dateKey !== today.dateKey || !tap || Date.now() - tap.at > 1500) return;
    if (today.done <= before.done) return;
    lastTap.current = null;
    const { label, tier } = describeGain(before, today, pointsOn, streak, level > levelBefore ? level : undefined);
    if (isPopOn()) playPop(tier);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    count.current += 1;
    const burst = { id: count.current, x: tap.x, y: tap.y, label, tier };
    if (reduced && !label) return;
    setBursts((current) => [...current.slice(-4), burst]);
    const timeout = window.setTimeout(() => {
      timers.current.delete(timeout);
      setBursts((current) => current.filter((item) => item.id !== burst.id));
    }, tier === 'section' || tier === 'perfect' ? 1500 : 1100);
    timers.current.add(timeout);
  }, [today, pointsOn, streak, level]);

  return { bursts, onClickCapture };
}

export function CelebrationLayer({ bursts }: { bursts: Burst[] }) {
  if (!bursts.length) return null;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return createPortal(
    <div className="celebration-layer" aria-hidden="true">
      {bursts.map((burst) => {
        const big = burst.tier === 'section' || burst.tier === 'perfect';
        const count = reduced ? 0 : big ? BIG_PIECES : PIECES;
        const spread = burst.tier === 'perfect' ? 115 : burst.tier === 'section' ? 88 : 54;
        const x = Math.max(72, Math.min(window.innerWidth - 72, burst.x));
        const y = Math.max(48, Math.min(window.innerHeight - 48, burst.y));
        return (
          <div key={burst.id} className={`celebration-burst is-${burst.tier}`} style={{ left: `${x}px`, top: `${y}px` }}>
            {Array.from({ length: count }, (_, index) => (
              <span key={index} className={index % 3 === 0 ? 'confetti-piece is-dot' : 'confetti-piece'} style={pieceStyle(index, count, spread)} />
            ))}
            {burst.label && <span className={`points-pop is-${burst.tier}`}>{burst.label}</span>}
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

/* Moving a routine saved as tasks over to habits. */

export function RoutineMoveCard({ groups, onMove, onLater }: {
  groups: RoutineGroup[];
  onMove: (chosen: Set<string>) => void;
  onLater: () => void;
}) {
  const all = groups.flatMap((group) => group.items);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(all.map((item) => item.task.id)));
  const making = all.filter((item) => chosen.has(item.task.id) && !item.existing).length;
  const listNames = [...new Set(groups.map((group) => group.list.title))];

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  }

  return (
    <section className="routine-move" aria-label="Make your routine into habits">
      <div className="routine-move-head">
        <span className="routine-move-icons" aria-hidden="true">
          {all.slice(0, 4).map((item) => (
            <span key={item.task.id} style={{ '--habit-color': themeHabitColor(item.look.color) } as CSSProperties}>
              <HabitGlyph icon={item.look.glyph} />
            </span>
          ))}
        </span>
        <div>
          <h2>Make your routine into habits</h2>
          <p>
            {all.length} {all.length === 1 ? 'thing' : 'things'} from {listNames.slice(0, 3).join(', ')}
            {listNames.length > 3 ? ' and more' : ''} {all.length === 1 ? 'is' : 'are'} saved as tasks.
            Each can be a habit with its own icon, a streak and points.
          </p>
        </div>
      </div>

      {open && (
        <div className="routine-move-list">
          {groups.map((group) => (
            <div key={group.list.id} className="routine-move-group">
              <h3>{group.list.title}</h3>
              <ul>
                {group.items.map((item) => {
                  const picked = chosen.has(item.task.id);
                  return (
                    <li key={item.task.id}>
                      <button
                        type="button"
                        className={picked ? 'routine-move-item is-picked' : 'routine-move-item'}
                        aria-pressed={picked}
                        onClick={() => toggle(item.task.id)}
                        style={{ '--habit-color': themeHabitColor(item.look.color) } as CSSProperties}
                      >
                        <span className="habit-badge"><HabitGlyph icon={item.look.glyph} /></span>
                        <span className="routine-move-copy">
                          <strong>{item.name}</strong>
                          <small>
                            {SLOT_LABELS[item.slot]}
                            {item.existing ? ', already a habit' : ''}
                            {item.checkedToday ? ', done today' : ''}
                          </small>
                        </span>
                        <span className="routine-move-check" aria-hidden="true">{picked && <Check />}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="routine-move-note">
            The tasks go to Archived on the Lists page, so nothing is deleted. Today’s checks carry over.
          </p>
        </div>
      )}

      <div className="routine-move-actions">
        {open ? (
          <button type="button" className="button button-primary" disabled={!chosen.size} onClick={() => onMove(chosen)}>
            <Sparkles aria-hidden="true" /> {making > 0 ? `Make ${making} ${making === 1 ? 'habit' : 'habits'}` : 'Move them'}
          </button>
        ) : (
          <button type="button" className="button button-primary" onClick={() => setOpen(true)}>
            <Sparkles aria-hidden="true" /> See them as habits
          </button>
        )}
        <button type="button" className="button button-secondary" onClick={onLater}>Not now</button>
      </div>
    </section>
  );
}
