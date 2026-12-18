import { Link } from './Link';
import { DNF_TEXT } from './texts';
import styles from './dnf.module.css';

export function DnfHomeLink() {
    return (
        <Link to="/dnf" className={styles.homeLink}>
            <span className={styles.homeLinkTitle}>{DNF_TEXT.homeLink}</span>
            <span className={styles.homeLinkHint}>{DNF_TEXT.homeLinkHint}</span>
        </Link>
    );
}
