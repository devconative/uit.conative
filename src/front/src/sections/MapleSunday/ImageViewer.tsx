import { useEffect, useRef } from 'react';
import styles from './style.module.css';

const IMAGE_ALT = '썬데이 메이플 공지 이미지';

/** 공지 이미지를 전체 화면으로 세로로 이어 보여 주는 모달. 닫기 버튼·Esc·배경(이미지 바깥) 클릭으로 닫히고, 열려 있는 동안 본문 스크롤을 잠근다. */
export function ImageViewer({ images, onClose }: { images: string[]; onClose: () => void }) {
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
        };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            className={styles.viewer}
            aria-label={IMAGE_ALT}
            onClose={onClose}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <button type="button" className={styles.close} onClick={onClose}>
                닫기
            </button>
            {images.map((src) => (
                <img key={src} className={styles.viewerImage} src={src} alt={IMAGE_ALT} referrerPolicy="no-referrer" />
            ))}
        </dialog>
    );
}
