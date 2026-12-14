import { regionId } from './region.ts';
import type { Academy, AcademyEvent, RegionFile, School, SchoolGrade } from './region.ts';

/**
 * 나이스 응답 한 줄을 앱 파일 형식으로 바꾸고, 지난 파일과 비교해 소식을 만든다.
 * 데이터 스크립트가 쓰지만 날짜를 인자로 받는 순수 함수라 테스트로 확인한다.
 */

type Row = Record<string, unknown>;

function s(row: Row, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

/** "(대치동, 우성아파트)", "(개포동)" 같은 상세 주소 괄호에서 법정동·읍·면을 뽑는다 */
export function extractDong(detail: string): string {
  const groups = detail.match(/\(([^()]*)\)/g) ?? [];
  for (const group of groups) {
    const first = group.slice(1, -1).split(',')[0].trim();
    if (/^[가-힣]+[0-9]*(동|읍|면|가|리)$/.test(first) && !/(호|층|관|상가|아파트|빌딩|타운|센터)$/.test(first)) {
      return first;
    }
  }
  return '';
}

/** 전화번호가 쓸 만한지. 0000이나 0 하나로 채운 값, 숫자가 모자란 값은 버린다 */
export function cleanPhone(raw: string): string {
  const tel = raw.trim();
  const digits = tel.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 11) return '';
  if (/^0+$/.test(digits) || /0000-?0000$/.test(tel) || /^0{2,}/.test(digits)) return '';
  if (!/^0\d/.test(digits)) return '';
  return tel;
}

/**
 * 오늘(YYYYMMDD) 휴원 중인지. 휴원 시작일이 오늘 이전이고 끝날짜가 오늘 이후이거나 비어 있어야 한다.
 * 끝날짜가 빈칸인데 시작이 1년보다 오래됐으면 오래된 기록으로 보고 휴원으로 치지 않는다.
 */
export function pausedSince(begin: string, end: string, today: string): string {
  const b = begin.trim();
  const e = end.trim();
  if (!/^\d{8}$/.test(b) || b > today) return '';
  if (/^\d{8}$/.test(e)) return e >= today ? b : '';
  return Number(today) - Number(b) <= 10000 ? b : '';
}

export function shapeAcademy(row: Row, today: string): Academy | null {
  const n = s(row, 'ACA_ASNUM');
  const m = s(row, 'ACA_NM');
  if (!n || !m) return null;
  const status = s(row, 'REG_STTUS_NM');
  if (status && status !== '개원' && status !== '휴원') return null;
  const detail = s(row, 'FA_RDNDA');
  const address = `${s(row, 'FA_RDNMA')} ${detail.replace(/^,\s*/, '')}`.trim();
  const total = Number(s(row, 'TOFOR_SMTOT'));
  return {
    n,
    m,
    k: s(row, 'ACA_INSTI_SC_NM') === '교습소' ? 1 : 0,
    f: s(row, 'REALM_SC_NM'),
    c: s(row, 'LE_CRSE_NM'),
    l: s(row, 'LE_CRSE_LIST_NM'),
    p: s(row, 'PSNBY_THCC_CNTNT'),
    q: Number.isFinite(total) && total > 0 ? total : 0,
    e: s(row, 'ESTBL_YMD'),
    h: status === '휴원' ? s(row, 'CAA_BEGIN_YMD') || today : pausedSince(s(row, 'CAA_BEGIN_YMD'), s(row, 'CAA_END_YMD'), today),
    a: address,
    d: extractDong(detail),
    t: cleanPhone(s(row, 'FA_TELNO')),
  };
}

const SCHOOL_KINDS: Record<string, SchoolGrade> = { 초등학교: 'e', 중학교: 'm', 고등학교: 'h' };

export function shapeSchool(row: Row): School | null {
  const g = SCHOOL_KINDS[s(row, 'SCHUL_KND_SC_NM')];
  const i = s(row, 'SD_SCHUL_CODE');
  const m = s(row, 'SCHUL_NM');
  if (!g || !i || !m || m.startsWith('(가칭)')) return null;
  return { i, m, g, d: extractDong(s(row, 'ORG_RDNDA')) };
}

/**
 * 학교 주소("서울특별시 송파구 …", "경기도 수원시 장안구 …")가 어느 시군구 이름에 속하는지.
 * 시군구 이름 목록 중 주소 앞부분 낱말과 같은 것을 고른다. 시군구가 하나뿐인 교육청(세종)은 그것을 준다.
 */
export function zoneOfAddress(address: string, zones: readonly string[]): string | null {
  if (zones.length === 1) return zones[0];
  // 좁은 이름부터 본다: "충청북도 청주시 상당구"는 청주시가 아니라 상당구
  const words = address.trim().split(/\s+/).slice(1, 3).reverse();
  for (const word of words) {
    if (zones.includes(word)) return word;
  }
  return null;
}

/** YYYYMMDD → YYYY-MM-DD */
export function ymdDash(ymd: string): string {
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

/** 소식을 남겨 두는 기간(일) */
export const EVENT_KEEP_DAYS = 56;
/** 비교할 지난 파일이 없을 때 "최근 개원"으로 보는 기간(일) */
export const RECENT_OPEN_DAYS = 90;

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * 지난 파일과 이번 학원 목록을 비교해 소식을 만든다.
 * - 새 번호 → new, 휴원이 새로 생김 → pause, 사라진 번호 → gone(폐원이라고 단정하지 않는다)
 * - 지난 소식은 EVENT_KEEP_DAYS 동안 남긴다
 * - 지난 파일이 없으면 개원일이 RECENT_OPEN_DAYS 안인 곳을 new 로 넣고 base를 estbl 로 둔다
 * date는 오늘 YYYY-MM-DD.
 */
export function buildEvents(
  prev: RegionFile | null,
  current: readonly Academy[],
  date: string,
): { ev: AcademyEvent[]; evBase: 'diff' | 'estbl' } {
  if (!prev) {
    const ev: AcademyEvent[] = [];
    for (const academy of current) {
      if (!/^\d{8}$/.test(academy.e)) continue;
      const opened = ymdDash(academy.e);
      const age = daysBetween(opened, date);
      if (age >= 0 && age <= RECENT_OPEN_DAYS) ev.push({ w: opened, t: 'new', n: academy.n, m: academy.m, d: academy.d });
    }
    ev.sort((a, b) => (a.w < b.w ? 1 : a.w > b.w ? -1 : a.m.localeCompare(b.m)));
    return { ev, evBase: 'estbl' };
  }

  const before = new Map(prev.ac.map((academy) => [academy.n, academy]));
  const now = new Map(current.map((academy) => [academy.n, academy]));
  const fresh: AcademyEvent[] = [];
  for (const academy of current) {
    const old = before.get(academy.n);
    if (!old) fresh.push({ w: date, t: 'new', n: academy.n, m: academy.m, d: academy.d });
    else if (academy.h && !old.h) fresh.push({ w: date, t: 'pause', n: academy.n, m: academy.m, d: academy.d });
  }
  for (const old of prev.ac) {
    if (!now.has(old.n)) fresh.push({ w: date, t: 'gone', n: old.n, m: old.m, d: old.d });
  }
  // 첫 비교 전에 "최근 개원"으로 넣어 둔 소식은 비교 소식과 섞이지 않게 버린다
  const kept = prev.evBase === 'diff' ? prev.ev.filter((event) => event.w !== date && daysBetween(event.w, date) <= EVENT_KEEP_DAYS) : [];
  const order: Record<string, number> = { new: 0, pause: 1, gone: 2 };
  fresh.sort((a, b) => order[a.t] - order[b.t] || a.m.localeCompare(b.m));
  return { ev: [...fresh, ...kept], evBase: 'diff' };
}

/** 지난 파일에 비해 학원 수가 이만큼보다 많이 줄면 받기 오류로 보고 비교하지 않는다 */
export const MAX_DROP_RATIO = 0.1;

export function looksBroken(prevCount: number, nowCount: number): boolean {
  return prevCount >= 20 && nowCount < prevCount * (1 - MAX_DROP_RATIO);
}

export { regionId };
