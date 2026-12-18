import { Character } from './Character';
import { Search } from './Search';
import type { Route } from './route';
import { DNF_TEXT } from './texts';
import styles from './dnf.module.css';

export function DnfPage({ route }: { route: Extract<Route, { page: 'dnf-search' | 'dnf-character' }> }) {
    return (
        <>
            <h1 className={styles.pageTitle}>{DNF_TEXT.pageTitle}</h1>
            <main className={styles.main}>
                {route.page === 'dnf-search' ? <Search /> : <Character serverId={route.serverId} characterId={route.characterId} />}
            </main>
            <footer className={styles.footer}>{DNF_TEXT.source}</footer>
        </>
    );
}
