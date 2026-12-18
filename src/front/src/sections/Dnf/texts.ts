import type { DnfUnavailableReason } from '@interfaces';

export const DNF_TEXT = {
    pageTitle: '던파 캐릭터 검색',
    homeLink: '던파 캐릭터 검색',
    homeLinkHint: '서버와 이름으로 장비·서약·아바타·크리쳐 보기',
    back: '← 검색으로',
    homeBack: '← 처음으로',
    serverLabel: '서버',
    serverAll: '전체',
    namePlaceholder: '캐릭터 이름',
    submit: '검색',
    searching: '검색하는 중…',
    loading: '불러오는 중…',
    noResult: '일치하는 캐릭터가 없어요',
    fame: '명성',
    adventure: '모험단',
    tabs: { inventory: '인벤토리', oath: '서약', avatar: '아바타', creature: '크리쳐' },
    infoTabs: { equip: '장착 장비 정보', oath: '서약 정보' },
    colName: '장착 장비 이름',
    colInfo: '장비 정보',
    avatarTabs: { avatar: '아바타', clone: '클론 아바타' },
    levelLimit: '레벨제한',
    setPoint: '세트 포인트',
    enchant: '마법부여',
    amplification: '증폭',
    tune: '조율',
    emblem: '엠블렘',
    baseAvatar: '원본 아바타',
    crystalLabel: '서약 결정',
    adjusted: '보정',
    noEquipment: '장착한 장비가 없어요',
    noOath: '장착한 서약이 없어요',
    noAvatar: '장착한 아바타가 없어요',
    noCreature: '장착한 크리쳐가 없어요',
    cloneLabel: '클론',
    notFound: '캐릭터를 찾지 못했어요',
    rateLimited: '잠시 뒤 다시 시도해 주세요',
    maintenance: '던파 점검 중이에요',
    unavailable: '지금은 조회가 안 돼요',
    source: '데이터 출처: 네오플 오픈 API',
    imageAlt: '이미지 없음'
} as const;

export const ARTIFACT_COLOR_NAME: Record<string, string> = { RED: '빨강', BLUE: '파랑', GREEN: '초록' };

export function dnfErrorText(status: number, reason: DnfUnavailableReason | null): string {
    if (status === 404) return DNF_TEXT.notFound;
    if (status === 429) return DNF_TEXT.rateLimited;
    if (status === 503 && reason === 'maintenance') return DNF_TEXT.maintenance;
    return DNF_TEXT.unavailable;
}
