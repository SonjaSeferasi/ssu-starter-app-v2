import Link from 'next/link';
import { Star } from 'lucide-react';
import type { GameCard } from '../../lib/game-room-cards';
import styles from './game-room.module.css';

export function GameCardView({ card }: { card: GameCard }) {
  return <article className={`${styles.explorerCard} ${card.key === 'dormspace' ? styles.dormCard : ''}`} aria-labelledby={`${card.key}-title`}>
    {card.image && <img className={styles.explorerImage} src={card.image} alt="" width={720} height={405} />}
    <div className={styles.explorerContent}>
      <span className={styles.featuredBadge}><Star size={14} aria-hidden="true" />{card.key === 'explorer' ? 'Featured adventure' : 'Your campus corner'}</span>
      <h3 id={`${card.key}-title`}>{card.name}</h3>
      <p>{card.description}</p>
      <Link href={card.href} className={styles.gameAction}>{card.action}</Link>
    </div>
  </article>;
}
