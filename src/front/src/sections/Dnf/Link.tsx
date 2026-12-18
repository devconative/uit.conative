import type { MouseEvent, ReactNode } from 'react';
import { navigate } from './route';

/** 같은 사이트 안 이동(새로고침 없이). 새 탭·수정 키 클릭은 브라우저에 맡긴다. */
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
    const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
    };
    return (
        <a href={to} className={className} onClick={onClick}>
            {children}
        </a>
    );
}
