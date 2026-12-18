import { useState, type FormEvent } from 'react';
import { useDnfSearch, useDnfServers } from '../../api';
import { Link } from './Link';
import { DNF_TEXT, dnfErrorText } from './texts';
import styles from './dnf.module.css';

export function Search() {
    const servers = useDnfServers();
    const [server, setServer] = useState('all');
    const [text, setText] = useState('');
    const [query, setQuery] = useState<{ name: string; server: string } | null>(null);
    const result = useDnfSearch(query?.name ?? null, query?.server ?? 'all');

    const submit = (e: FormEvent) => {
        e.preventDefault();
        const name = text.trim();
        if (name !== '') setQuery({ name, server });
    };

    return (
        <>
            <Link to="/" className={styles.back}>
                {DNF_TEXT.homeBack}
            </Link>
            <form className={styles.searchForm} onSubmit={submit}>
                <select className={styles.select} aria-label={DNF_TEXT.serverLabel} value={server} onChange={(e) => setServer(e.target.value)}>
                    <option value="all">{DNF_TEXT.serverAll}</option>
                    {servers.state === 'ready' &&
                        servers.data.items.map((s) => (
                            <option key={s.serverId} value={s.serverId}>
                                {s.serverName}
                            </option>
                        ))}
                </select>
                <input className={styles.input} value={text} onChange={(e) => setText(e.target.value)} placeholder={DNF_TEXT.namePlaceholder} maxLength={12} />
                <button type="submit" className={styles.submit}>
                    {DNF_TEXT.submit}
                </button>
            </form>
            {servers.state === 'error' && <p className={styles.message}>{dnfErrorText(servers.status, servers.reason)}</p>}
            {result.state === 'loading' && <p className={styles.message}>{DNF_TEXT.searching}</p>}
            {result.state === 'error' && <p className={styles.message}>{dnfErrorText(result.status, result.reason)}</p>}
            {result.state === 'ready' && result.data.items.length === 0 && <p className={styles.message}>{DNF_TEXT.noResult}</p>}
            {result.state === 'ready' && result.data.items.length > 0 && (
                <ul className={styles.results}>
                    {result.data.items.map((c) => (
                        <li key={`${c.serverId}/${c.characterId}`}>
                            <Link to={`/dnf/${c.serverId}/${c.characterId}`} className={styles.result}>
                                <span className={styles.resultName}>{c.characterName}</span>
                                <span className={styles.resultMeta}>
                                    {c.serverName} · Lv.{c.level} · {c.jobGrowName}
                                    {c.fame !== null && ` · ${DNF_TEXT.fame} ${c.fame.toLocaleString('ko-KR')}`}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
}
