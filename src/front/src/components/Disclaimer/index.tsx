import styles from './style.module.css';

export function Disclaimer() {
    return (
        <footer className={styles.footer}>
            <p>League of Legends 관련 내용은 Riot Games의 공식 콘텐츠가 아니며 Riot Games의 승인을 받지 않았습니다.</p>
            <p>
                메이플스토리 데이터 출처:{' '}
                <a href="https://openapi.nexon.com" target="_blank" rel="noreferrer">
                    NEXON Open API
                </a>
            </p>
        </footer>
    );
}
