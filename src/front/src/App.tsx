import { Disclaimer } from './components/Disclaimer';
import { LolPatch } from './sections/LolPatch';
import { MapleSunday } from './sections/MapleSunday';
import { DnfPage } from './sections/Dnf';
import { DnfHomeLink } from './sections/Dnf/HomeLink';
import { useRoute } from './sections/Dnf/route';
import styles from './style.module.css';

export function App() {
    const route = useRoute();
    if (route.page !== 'home') {
        return (
            <div className={styles.page}>
                <DnfPage route={route} />
            </div>
        );
    }
    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <h1 className={styles.title}>UIT 연구실 정보</h1>
            </header>
            <main className={styles.main}>
                <LolPatch />
                <MapleSunday />
                <DnfHomeLink />
            </main>
            <Disclaimer />
        </div>
    );
}
