import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './dnf.module.css';

interface Shown {
    key: string;
    rect: DOMRect;
    content: ReactNode;
}

interface TipApi {
    shown: Shown | null;
    show(next: Shown | null): void;
}

const TipContext = createContext<TipApi | null>(null);

function useTip(): TipApi {
    const api = useContext(TipContext);
    if (api === null) throw new Error('TipProvider 밖에서 툴팁을 썼어요');
    return api;
}

/** 아이템 칸 바깥을 누르거나 스크롤·크기 변경이 있으면 닫는다(fixed 위치가 어긋나지 않게) */
export function TipProvider({ children }: { children: ReactNode }) {
    const [shown, show] = useState<Shown | null>(null);
    useEffect(() => {
        if (shown === null) return;
        const onDown = (e: PointerEvent) => {
            if ((e.target as Element).closest('[data-tip-trigger], [data-tip-layer]') === null) show(null);
        };
        const close = () => show(null);
        document.addEventListener('pointerdown', onDown);
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            window.removeEventListener('scroll', close, true);
            window.removeEventListener('resize', close);
        };
    }, [shown]);
    return (
        <TipContext.Provider value={{ shown, show }}>
            {children}
            {shown !== null && <TipLayer shown={shown} />}
        </TipContext.Provider>
    );
}

function TipLayer({ shown }: { shown: Shown }) {
    const ref = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
    useLayoutEffect(() => {
        const el = ref.current;
        if (el === null) return;
        const gap = parseFloat(getComputedStyle(el).getPropertyValue('--dnf-tip-gap'));
        const { width, height } = el.getBoundingClientRect();
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const r = shown.rect;
        // 오른쪽에 먼저 두고, 넘치면 왼쪽, 그래도 안 되면 화면 가운데 정렬
        let left = r.right + gap;
        if (left + width > vw - gap) left = r.left - gap - width;
        if (left < gap) left = Math.max(gap, (vw - width) / 2);
        const top = Math.min(Math.max(gap, r.top), Math.max(gap, vh - height - gap));
        setPos({ left, top });
    }, [shown]);
    return createPortal(
        <div ref={ref} className={styles.tip} data-tip-layer style={pos ?? { left: 0, top: 0, visibility: 'hidden' }} role="tooltip">
            {shown.content}
        </div>,
        document.body
    );
}

/** 툴팁을 띄우는 칸. 마우스는 올리면, 터치·키보드는 누르면(다시 누르면 닫힘) */
export function TipTarget({ id, tip, className, children }: { id: string; tip: ReactNode; className?: string; children: ReactNode }) {
    const { shown, show } = useTip();
    const pointer = useRef('');
    const open = (el: HTMLElement) => show({ key: id, rect: el.getBoundingClientRect(), content: tip });
    return (
        <button
            type="button"
            data-tip-trigger
            className={`${styles.tipTarget} ${className ?? ''}`}
            onPointerEnter={(e) => {
                pointer.current = e.pointerType;
                if (e.pointerType === 'mouse') open(e.currentTarget);
            }}
            onPointerDown={(e) => {
                pointer.current = e.pointerType;
            }}
            onPointerLeave={(e) => {
                if (e.pointerType === 'mouse' && shown?.key === id) show(null);
            }}
            onClick={(e) => {
                const type = pointer.current;
                pointer.current = '';
                if (type === 'mouse') return;
                if (shown?.key === id) show(null);
                else open(e.currentTarget);
            }}
        >
            {children}
        </button>
    );
}
