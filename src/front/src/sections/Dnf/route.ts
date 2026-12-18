import { useEffect, useState } from 'react';

export type Route = { page: 'home' } | { page: 'dnf-search' } | { page: 'dnf-character'; serverId: string; characterId: string };

const CHARACTER_PATH = /^\/dnf\/([^/]+)\/([^/]+)\/?$/;

export function parseRoute(pathname: string): Route {
    const character = CHARACTER_PATH.exec(pathname);
    if (character) return { page: 'dnf-character', serverId: decodeURIComponent(character[1]!), characterId: decodeURIComponent(character[2]!) };
    if (pathname === '/dnf' || pathname === '/dnf/') return { page: 'dnf-search' };
    return { page: 'home' };
}

export function navigate(path: string): void {
    history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo(0, 0);
}

export function useRoute(): Route {
    const [path, setPath] = useState(location.pathname);
    useEffect(() => {
        const onPop = () => setPath(location.pathname);
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, []);
    return parseRoute(path);
}
