import type { ReactNode } from 'react';
import styles from './card.module.css';

export function Card({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
    return (
        <section className={styles.card}>
            <div className={styles.head}>
                <h2 className={styles.title}>{title}</h2>
                {meta && <span className={styles.meta}>{meta}</span>}
            </div>
            {children}
        </section>
    );
}

export function CardMessage({ children }: { children: ReactNode }) {
    return <p className={styles.message}>{children}</p>;
}
