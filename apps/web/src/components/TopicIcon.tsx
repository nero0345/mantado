// Project symbols (D-166): lucide drawings for the keys in TOPIC_ICONS, the mark shown wherever a
// project appears, and the picker in the project dialog.
import type { LucideIcon } from 'lucide-react';
import {
  Baby, BookOpen, Briefcase, Camera, Car, Dumbbell, Gift, GraduationCap, Heart, House, Laptop, Music, PartyPopper,
  PawPrint, Plane, ShoppingCart, SprayCan, Sprout, Star, Stethoscope, Sun, Utensils, Wallet, Wrench,
} from 'lucide-react';
import { t, TOPIC_ICONS, type TopicIcon } from '@family-tasks/shared';
import { ColorDot } from './common.tsx';
import { shownColor } from '../lib/format.ts';

const DRAWINGS: Record<TopicIcon, LucideIcon> = {
  home: House, cart: ShoppingCart, work: Briefcase, travel: Plane, garden: Sprout, school: GraduationCap,
  book: BookOpen, heart: Heart, health: Stethoscope, car: Car, tools: Wrench, gift: Gift, pet: PawPrint,
  baby: Baby, sport: Dumbbell, money: Wallet, food: Utensils, party: PartyPopper, music: Music,
  camera: Camera, computer: Laptop, cleaning: SprayCan, sun: Sun, star: Star,
};

export function topicIconLabel(key: TopicIcon): string {
  const labels: Record<TopicIcon, string> = {
    home: t('Zuhause'), cart: t('Einkauf'), work: t('Arbeit'), travel: t('Reisen'), garden: t('Garten'),
    school: t('Schule'), book: t('Lesen'), heart: t('Herz'), health: t('Gesundheit'), car: t('Auto'),
    tools: t('Werkzeug'), gift: t('Geschenk'), pet: t('Haustier'), baby: t('Kinder'), sport: t('Sport'),
    money: t('Finanzen'), food: t('Essen'), party: t('Feier'), music: t('Musik'), camera: t('Fotos'),
    computer: t('Computer'), cleaning: t('Putzen'), sun: t('Sonne'), star: t('Stern'),
  };
  return labels[key];
}

/** The project's symbol in its colour, or its colour dot. `size` is the dot; the symbol is a bit larger. */
export function TopicMark({ topic, size = 10 }: { topic: { icon?: string | null; color: string | null }; size?: number }) {
  const Drawing = topic.icon ? DRAWINGS[topic.icon as TopicIcon] : undefined;
  if (!Drawing) return <ColorDot color={topic.color} size={size} />;
  return <Drawing className="topic-mark" size={size + 6} style={{ color: shownColor(topic.color) }} aria-hidden />;
}

/** Radio group of symbols; the first entry is "none" (only the dot). */
export function TopicIconPicker({ value, color, onChange }: { value: string | null; color: string; onChange: (icon: string | null) => void }) {
  const options: (TopicIcon | null)[] = [null, ...TOPIC_ICONS];
  return (
    <div className="icon-picker" role="radiogroup" aria-label={t('Symbol')}>
      {options.map((key) => {
        const Drawing = key ? DRAWINGS[key] : null;
        const active = key === value;
        return (
          <button
            key={key ?? 'none'}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={key ? topicIconLabel(key) : t('Kein Symbol')}
            title={key ? topicIconLabel(key) : t('Kein Symbol')}
            className={`icon-picker__item${active ? ' is-active' : ''}`}
            style={active ? { background: color, borderColor: color } : undefined}
            onClick={() => onChange(key)}
          >
            {Drawing ? <Drawing size={18} aria-hidden /> : <span className="icon-picker__dot" style={{ background: active ? '#fff' : color }} />}
          </button>
        );
      })}
    </div>
  );
}
