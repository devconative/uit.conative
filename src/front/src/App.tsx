import { Disclaimer } from './components/Disclaimer';
import { LolPatch } from './sections/LolPatch';
import { MapleSunday } from './sections/MapleSunday';
import styles from './style.module.css';

export function App() {
    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <h1 className={styles.title}>UIT 연구실 정보</h1>
            </header>
            <main className={styles.main}>
                <LolPatch />
                <MapleSunday />
            </main>
            <Disclaimer />
        </div>
    );
}
