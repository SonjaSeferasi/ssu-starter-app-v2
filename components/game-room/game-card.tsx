import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { worldExplorerCard } from '../../lib/game-room-cards';
import styles from './game-room.module.css';

export function WorldExplorerCard() {
  const { name, description, action, href, image } = worldExplorerCard;

  return (
    <section className={styles.explorerCard} aria-labelledby="world-explorer-title">
      <img className={styles.explorerImage} src={image} alt="" width={720} height={405} />
      <div className={styles.explorerContent}>
        <h2 id="world-explorer-title">{name}</h2>
        <p>{description}</p>
        <Link href={href} className={styles.gameAction}>
          {action}<ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
