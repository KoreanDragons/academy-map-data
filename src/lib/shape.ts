import { regionId } from './region.ts';
import { tmToLatLon } from './tm.ts';
import type { Academy, AcademyEvent, Kinder, RegionFile, School, SchoolGrade } from './region.ts';

/**
 * 나이스 응답 한 줄을 앱 파일 형식으로 바꾸고, 지난 파일과 비교해 소식을 만든다.
 * 데이터 스크립트가 쓰지만 날짜를 인자로 받는 순수 함수라 테스트로 확인한다.
 */

type Row = Record<string, unknown>;

function s(row: Row, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

/** 건물 이름에 붙는 말. 이 말이 든 "○○동"은 건물의 동(棟)이지 법정동이 아니다 */
const BUILDING_WORDS = /(상가|아파트|빌딩|빌라|맨션|타운|타워|센터|프라자|플라자|오피스텔|메디컬|판매|시설|건축물|복합|근생)/;
/** 건물 동 이름(가동·나동·A동·B동) */
const BLOCK_NAMES = new Set(['가동', '나동', '에이동', '비동', '씨동', '디동']);

function isDongName(word: string): boolean {
  // "○가"는 "종로1가"처럼 숫자가 붙은 것만, "○리"는 네 글자까지만(건물 이름 "○○밸리" 등을 거른다)
  if (!/^[가-힣]+[0-9]*(동|읍|면)$/.test(word) && !/^[가-힣]+[0-9]+가$/.test(word) && !/^[가-힣]{1,3}[0-9]*리$/.test(word)) return false;
  if (/(호|층|관)$/.test(word) || /[0-9]{3,}동$/.test(word) || BUILDING_WORDS.test(word) || BLOCK_NAMES.has(word)) return false;
  // "(정면)", "(후면)", "(동쪽방면)"은 건물의 어느 쪽인지다
  if (/^[정전후측좌우앞뒤]면$/.test(word) || /방면$/.test(word)) return false;
  return true;
}

/** 맨 바깥 괄호 묶음마다, 쉼표로 나눈 칸들(안쪽 괄호는 칸 안에 그대로 둔다) */
function topLevelGroups(detail: string): string[][] {
  const groups: string[][] = [];
  let depth = 0;
  let parts: string[] = [];
  let current = '';
  for (const ch of detail) {
    if (ch === '(') {
      depth += 1;
      if (depth === 1) {
        parts = [];
        current = '';
        continue;
      }
    } else if (ch === ')') {
      if (depth === 0) continue;
      depth -= 1;
      if (depth === 0) {
        parts.push(current);
        groups.push(parts);
        continue;
      }
    } else if (ch === ',' && depth === 1) {
      parts.push(current);
      current = '';
      continue;
    }
    if (depth > 0) current += ch;
  }
  return groups;
}

/**
 * "(대치동, 우성아파트)", "(개포동)" 같은 상세 주소 괄호에서 법정동·읍·면을 뽑는다.
 * 나이스 상세 주소는 맨 끝 괄호에 "(법정동, 건물 이름)"을 둔다. 그래서 맨 끝 괄호를 먼저 보고, 없으면 앞 괄호를 본다.
 * 칸마다 첫 낱말이 동 이름인지 보고, 건물 이름("상가동", "○○아파트상가1동")과 방향("정면")은 건너뛴다.
 * 예: "2층 일부(정면)(대치동)", "(청실상가동, 대치동)", "(행당동, ○○아파트(상가1동))" → 대치동, 대치동, 행당동
 */
export function extractDong(detail: string): string {
  const groups = topLevelGroups(detail);
  const ordered = groups.length > 1 ? [groups[groups.length - 1], ...groups.slice(0, -1)] : groups;
  for (const parts of ordered) {
    for (const part of parts) {
      const word = part.trim().split(/[\s(]/)[0] ?? '';
      if (isDongName(word)) return word;
    }
  }
  // 괄호 짝이 안 맞는 주소("2층일부(201호 (우동)")는 첫 괄호 뒤 조각을 뒤에서부터 본다
  const pieces = detail.split(/[(),]/).slice(1).reverse();
  for (const piece of pieces) {
    const word = piece.trim().split(/\s/)[0] ?? '';
    if (isDongName(word)) return word;
  }
  return '';
}

/** 전화번호가 쓸 만한지. 0000이나 0 하나로 채운 값("02-000-0000"처럼 국번 뒤가 모두 0인 값 포함), 숫자가 모자란 값은 버린다 */
export function cleanPhone(raw: string): string {
  const tel = raw.trim();
  const digits = tel.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 11) return '';
  if (/^0+$/.test(digits) || /0000-?0000$/.test(tel) || /^0{2,}/.test(digits) || /0{7}$/.test(digits)) return '';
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

// ---------- 체육시설(행정안전부 지방행정 인허가 자료) ----------

/** 받는 업종: [공공데이터포털 서비스 이름, 업종 이름]. 업종 이름이 동네 파일의 f 로 들어간다 */
// 무도학원업(dance_academies)은 어른 사교춤 학원이라 넣지 않는다(2026-12-18 실제 자료 확인).
export const SPORT_SERVICES: readonly (readonly [string, string])[] = [
  ['martial_arts_dojo', '체육도장업'],
  ['swimming_pools', '수영장업'],
  ['comprehensive_sports_facilities', '종합체육시설업'],
  ['ice_rinks', '빙상장업'],
  ['horse_riding', '승마장업'],
];

function ymdDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  return /^\d{8}$/.test(digits) ? digits : '';
}

/** 지번 주소("충청북도 청주시 상당구 용정동 1135")에서 동·읍·면을 뽑는다 */
function dongOfLot(lot: string): string {
  return lot.trim().split(/\s+/).slice(1).find((word) => isDongName(word)) ?? '';
}

/** 종목 칸이 빈 도장은 이름에서 종목을 짐작한다("○○복싱" → 권투). 못 찾으면 빈 글 */
const SPORT_NAME_WORDS: readonly (readonly [string, string])[] = [
  ['태권도', '태권도'], ['합기도', '합기도'], ['검도', '검도'], ['유도', '유도'], ['복싱', '권투'], ['권투', '권투'],
  ['레슬링', '레슬링'], ['우슈', '우슈'], ['주짓수', '주짓수'],
];
function sportFromName(name: string): string {
  return SPORT_NAME_WORDS.find(([word]) => name.includes(word))?.[1] ?? '';
}

/**
 * 시설 하나를 가리키는 값. 관리번호(MNG_NO)는 자치단체 안에서만 하나뿐이라(전국 100줄에 서로 다른 값 21개, 2026-12-18)
 * 자치단체 코드를 앞에 붙인다. 관리번호가 없으면 빈 글자.
 */
export function sportKey(row: Row): string {
  const no = s(row, 'MNG_NO');
  const group = s(row, 'OPN_ATMY_GRP_CD');
  return no && group ? `${group}-${no}` : no;
}

/**
 * 인허가 자료 한 줄 → 학원과 같은 모양(k = 2). 영업 중(01)과 휴업(02)만 쓴다.
 * 교습비·정원은 이 자료에 없다. 좌표는 EPSG:5174 를 위도·경도로 바꿔 넣는다(없는 곳도 많다).
 */
export function shapeSport(row: Row, kind: string, today: string): Academy | null {
  const n = sportKey(row);
  // 이름 끝의 "(32)" 같은 관리 번호는 뗀다
  const m = s(row, 'BPLC_NM').replace(/\s+/g, ' ').replace(/\s*\(\d+\)$/, '').trim();
  const status = s(row, 'SALS_STTS_CD');
  if (!n || !m || (status !== '01' && status !== '02')) return null;
  const road = s(row, 'ROAD_NM_ADDR');
  const lot = s(row, 'LOTNO_ADDR');
  const a = road || lot;
  if (!a) return null;
  const sport: Academy = {
    n,
    m,
    k: 2,
    f: kind,
    c: s(row, 'BZSTAT_SE_NM') || sportFromName(m),
    l: '',
    p: '',
    q: 0,
    e: ymdDigits(s(row, 'LCPMT_YMD')),
    h: status === '02' ? ymdDigits(s(row, 'TCBIZ_BGNG_YMD')) || today : '',
    a,
    d: extractDong(road) || dongOfLot(lot),
    t: cleanPhone(s(row, 'TELNO')),
  };
  const point = tmToLatLon(Number(s(row, 'CRD_INFO_X')), Number(s(row, 'CRD_INFO_Y')));
  if (point) [sport.y, sport.x] = point;
  return sport;
}

const SCHOOL_KINDS: Record<string, SchoolGrade> = { 초등학교: 'e', 중학교: 'm', 고등학교: 'h' };

export function shapeSchool(row: Row): School | null {
  const g = SCHOOL_KINDS[s(row, 'SCHUL_KND_SC_NM')];
  const i = s(row, 'SD_SCHUL_CODE');
  const m = s(row, 'SCHUL_NM');
  if (!g || !i || !m || m.startsWith('(가칭)')) return null;
  const school: School = { i, m, g, d: extractDong(s(row, 'ORG_RDNDA')) };
  const address = s(row, 'ORG_RDNMA');
  const tel = cleanPhone(s(row, 'ORG_TELNO'));
  const fond = s(row, 'FOND_SC_NM');
  const coedu = s(row, 'COEDU_SC_NM').replace('남여공학', '남녀공학');
  if (address) school.a = address;
  if (tel) school.t = tel;
  if (fond) school.f = fond;
  if (coedu) school.c = coedu;
  return school;
}

// ---------- 유치원(유치원알리미 공시) ----------

function n(row: Row | undefined, key: string): number {
  if (!row) return 0;
  const value = Number(s(row, key));
  return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

/** 유치원알리미 시도 이름 → 앱의 시·도 짧은 이름. 모르는 이름이면 빈 글 */
export function sidoShort(name: string): string {
  const pairs: [string, string][] = [
    ['서울', '서울'], ['부산', '부산'], ['대구', '대구'], ['인천', '인천'], ['광주', '광주'], ['대전', '대전'], ['울산', '울산'],
    ['세종', '세종'], ['경기', '경기'], ['강원', '강원'], ['충청북', '충북'], ['충북', '충북'], ['충청남', '충남'], ['충남', '충남'],
    ['전라북', '전북'], ['전북', '전북'], ['전라남', '전남'], ['전남', '전남'], ['경상북', '경북'], ['경북', '경북'],
    ['경상남', '경남'], ['경남', '경남'], ['제주', '제주'],
  ];
  const t = name.trim();
  return pairs.find(([head]) => t.startsWith(head))?.[1] ?? '';
}

/**
 * 체육시설 주소가 들어갈 수 있는 시·도 짧은 이름들.
 * 2026년에 합쳐진 "전남광주통합특별시"는 광주·전남 둘 다 본다(앱의 동네는 교육청 기준이라 둘이 나뉘어 있고, 시군구 이름은 서로 겹치지 않는다).
 */
export function sidoCandidates(address: string): string[] {
  const t = address.trim();
  if (t.startsWith('전남광주')) return ['광주', '전남'];
  const one = sidoShort(t);
  return one ? [one] : [];
}

/** 유치원알리미 "시도시군구코드" 표(HTML)에서 [시·도 짧은 이름, 시도코드, 시군구 이름, 시군구코드] 줄을 뽑는다 */
export function parseSggTable(html: string): { sido: string; sidoCode: string; sgg: string; sggCode: string }[] {
  const cells = [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').trim());
  const out: { sido: string; sidoCode: string; sgg: string; sggCode: string }[] = [];
  for (let i = 0; i + 3 < cells.length; i += 4) {
    const [sidoName, sidoCode, sgg, sggCode] = cells.slice(i, i + 4);
    const sido = sidoShort(sidoName);
    if (sido && /^\d{2}$/.test(sidoCode) && /^\d{5}$/.test(sggCode)) out.push({ sido, sidoCode, sgg, sggCode });
  }
  return out;
}

/** 공시 차수(YYYYT)를 반년 단위 수로: 20262 → 2026*2+1 */
function timingIndex(w: string): number {
  return /^\d{5}$/.test(w) ? Number(w.slice(0, 4)) * 2 + (Number(w[4]) - 1) : -1;
}

/**
 * 가장 최근 공시보다 1년 넘게 묵은 유치원은 문을 닫았거나 공시를 멈춘 곳일 수 있어 뺀다.
 * latest 는 같은 응답에서 가장 큰 공시 차수.
 */
export function isRecentDisclosure(w: string, latest: string): boolean {
  const a = timingIndex(w);
  const b = timingIndex(latest);
  return a >= 0 && b >= 0 && b - a <= 2;
}

/** 유치원알리미 일반현황 한 줄과(있으면) 통학차량·급식·방과후 줄을 앱 형식으로 */
export function shapeKinder(basic: Row, extra: { bus?: Row; meal?: Row; after?: Row } = {}): Kinder | null {
  const i = s(basic, 'kindercode');
  const m = s(basic, 'kindername');
  if (!i || !m) return null;
  const kinder: Kinder = {
    i,
    m,
    f: s(basic, 'establish'),
    a: s(basic, 'addr'),
    t: cleanPhone(s(basic, 'telno')),
    o: s(basic, 'opertime'),
    e: /^\d{8}$/.test(s(basic, 'odate')) ? s(basic, 'odate') : '',
    c: [n(basic, 'clcnt3'), n(basic, 'clcnt4'), n(basic, 'clcnt5'), n(basic, 'mixclcnt'), n(basic, 'shclcnt')],
    p: [n(basic, 'ppcnt3'), n(basic, 'ppcnt4'), n(basic, 'ppcnt5'), n(basic, 'mixppcnt'), n(basic, 'shppcnt')],
    q: n(basic, 'prmstfcnt'),
    b: extra.bus ? (s(extra.bus, 'vhcl_oprn_yn') === 'Y' ? Math.max(1, n(extra.bus, 'opra_vhcnt')) : 0) : -1,
    l: extra.meal ? s(extra.meal, 'mlsr_oprn_way_tp_cd') : '',
    k: extra.after ? n(extra.after, 'inor_clcnt') + n(extra.after, 'pm_rrgn_clcnt') : -1,
    w: s(basic, 'pbnttmng'),
  };
  const y = Math.round(Number(s(basic, 'lttdcdnt')) * 1e5) / 1e5;
  const x = Math.round(Number(s(basic, 'lngtcdnt')) * 1e5) / 1e5;
  if (y >= 33 && y <= 39 && x >= 124 && x <= 132) {
    kinder.y = y;
    kinder.x = x;
  }
  return kinder;
}

// ---------- 급식·학사일정(나이스) ----------

/** 날짜 YYYY-MM-DD 에 days 를 더한 YYYYMMDD */
function addDaysYmd(date: string, days: number): string {
  const t = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
}

/** 급식을 받는 기간: 이번 주 월요일부터 다음 주 금요일까지(YYYYMMDD). date는 오늘 YYYY-MM-DD */
export function mealWindow(date: string): [string, string] {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = 일
  const toMonday = day === 0 ? -6 : 1 - day;
  return [addDaysYmd(date, toMonday), addDaysYmd(date, toMonday + 11)];
}

/** 학사일정을 받는 기간: 오늘부터 60일 */
export function calendarWindow(date: string): [string, string] {
  return [addDaysYmd(date, 0), addDaysYmd(date, 60)];
}

/** 급식 메뉴 글 "칼슘찹쌀밥 <br/>굴미역국 (5.6.18)" → ["칼슘찹쌀밥", "굴미역국"]. 알레르기 번호와 [행사] 표시는 뺀다 */
export function cleanDishes(text: string): string[] {
  return text
    .split(/<br\s*\/?>/i)
    .map((dish) =>
      dish
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\(\s*[\d.,\s]+\)/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[\d.]+$/g, '')
        .trim(),
    )
    .filter((dish) => dish.length > 0 && dish.length <= 40);
}

/** 나이스 급식 응답 → [[YYYYMMDD, 메뉴]] 중식만, 날짜순 */
export function mealDays(rows: readonly Row[]): [string, string[]][] {
  const out: [string, string[]][] = [];
  for (const row of rows) {
    if (s(row, 'MMEAL_SC_NM') !== '중식') continue;
    const ymd = s(row, 'MLSV_YMD');
    const dishes = cleanDishes(s(row, 'DDISH_NM'));
    if (/^\d{8}$/.test(ymd) && dishes.length > 0) out.push([ymd, dishes]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

function gapDays(fromYmd: string, toYmd: string): number {
  const p = (v: string) => Date.parse(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}T00:00:00Z`);
  return Math.round((p(toYmd) - p(fromYmd)) / 86_400_000);
}

/** 학사일정 응답 → [[시작, 끝, 이름]]. 토요휴업일과 공휴일은 빼고, 날마다 적힌 같은 행사(방학 등)는 한 줄로 묶는다 */
export function calendarRanges(rows: readonly Row[], max = 12): [string, string, string][] {
  const days = rows
    .map((row) => ({ ymd: s(row, 'AA_YMD'), name: s(row, 'EVENT_NM').replace(/\s+/g, ' '), kind: s(row, 'SBTR_DD_SC_NM') }))
    .filter((d) => /^\d{8}$/.test(d.ymd) && d.name && d.name !== '토요휴업일' && d.kind !== '공휴일')
    .sort((a, b) => (a.ymd < b.ymd ? -1 : a.ymd > b.ymd ? 1 : 0));
  const out: [string, string, string][] = [];
  const open = new Map<string, [string, string, string]>();
  for (const d of days) {
    const last = open.get(d.name);
    if (last && gapDays(last[1], d.ymd) <= 3) {
      last[1] = d.ymd;
      continue;
    }
    const range: [string, string, string] = [d.ymd, d.ymd, d.name];
    open.set(d.name, range);
    out.push(range);
  }
  return out.slice(0, max);
}

/**
 * 학사일정 응답 → 학교 쉬는 날 [[시작, 끝, 이름]](휴업일·공휴일. 토요휴업일은 빼고, 이어진 같은 이름은 한 줄로).
 * 앱이 그날 시간표에서 학교 칸을 빼는 데 쓴다
 */
export function offRanges(rows: readonly Row[], max = 20): [string, string, string][] {
  const days = rows
    .map((row) => ({ ymd: s(row, 'AA_YMD'), name: s(row, 'EVENT_NM').replace(/\s+/g, ' '), kind: s(row, 'SBTR_DD_SC_NM') }))
    .filter((d) => /^\d{8}$/.test(d.ymd) && d.name && d.name !== '토요휴업일' && (d.kind === '휴업일' || d.kind === '공휴일'))
    .sort((a, b) => (a.ymd < b.ymd ? -1 : a.ymd > b.ymd ? 1 : 0));
  const out: [string, string, string][] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (last && last[2] === d.name && gapDays(last[1], d.ymd) <= 3) {
      last[1] = d.ymd;
      continue;
    }
    if (last && last[1] >= d.ymd) continue; // 같은 날 다른 이름(예: 방학 중 공휴일)은 앞 줄에 맡긴다
    out.push([d.ymd, d.ymd, d.name]);
  }
  return out.slice(0, max);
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
 * - 지난 파일이 없거나, 최근 8주 동안 달라진 곳이 하나도 없으면 개원일이 RECENT_OPEN_DAYS 안인 곳을 new 로 넣고 base를 estbl 로 둔다
 * - 같은 날 다시 돌리면 그날 이미 찾은 소식을 지우지 않는다
 * date는 오늘 YYYY-MM-DD.
 */
export function buildEvents(
  prev: RegionFile | null,
  current: readonly Academy[],
  date: string,
): { ev: AcademyEvent[]; evBase: 'diff' | 'estbl' } {
  const recentOpenings = () => {
    const ev: AcademyEvent[] = [];
    for (const academy of current) {
      if (!/^\d{8}$/.test(academy.e)) continue;
      const opened = ymdDash(academy.e);
      const age = daysBetween(opened, date);
      if (age >= 0 && age <= RECENT_OPEN_DAYS) ev.push({ w: opened, t: 'new', n: academy.n, m: academy.m, d: academy.d });
    }
    ev.sort((a, b) => (a.w < b.w ? 1 : a.w > b.w ? -1 : a.m.localeCompare(b.m)));
    return { ev, evBase: 'estbl' as const };
  };
  if (!prev) return recentOpenings();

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
  // 같은 날 다시 돌리면 지난 파일도 오늘 것이라 비교 결과가 비어 버린다.
  // 그때는 오늘 이미 찾은 소식을 그대로 두고, 새로 찾은 것만 겹치지 않게 더한다.
  const sameDay = prev.date === date;
  // 첫 비교 전에 "최근 개원"으로 넣어 둔 소식은 비교 소식과 섞이지 않게 버린다
  const kept =
    prev.evBase === 'diff'
      ? prev.ev.filter((event) => (sameDay || event.w !== date) && daysBetween(event.w, date) <= EVENT_KEEP_DAYS)
      : [];
  const seen = new Set(kept.map((event) => `${event.w}|${event.t}|${event.n}`));
  const added = fresh.filter((event) => !seen.has(`${event.w}|${event.t}|${event.n}`));
  // 8주 동안 달라진 곳이 하나도 없으면(나이스 자료가 아직 안 바뀐 주 등) 빈 화면 대신 최근 개원을 보여 준다
  if (added.length === 0 && kept.length === 0) return recentOpenings();
  const order: Record<string, number> = { new: 0, pause: 1, gone: 2 };
  added.sort((a, b) => order[a.t] - order[b.t] || a.m.localeCompare(b.m));
  const ev = [...added, ...kept];
  ev.sort((a, b) => (a.w < b.w ? 1 : a.w > b.w ? -1 : order[a.t] - order[b.t] || a.m.localeCompare(b.m)));
  return { ev, evBase: 'diff' };
}

// ---------- 학교 시간표(나이스) ----------

/** 학교 시간표를 보는 기간: 어제까지 30일(시험·행사 날이 섞여도 가장 흔한 값을 고르려고 넉넉히 본다) */
export function timetableWindow(date: string): [string, string] {
  return [addDaysYmd(date, -30), addDaysYmd(date, -1)];
}

/** 학교급별 나이스 시간표 서비스 이름 */
export function timetableService(g: SchoolGrade): string {
  return g === 'e' ? 'elsTimetable' : g === 'm' ? 'misTimetable' : 'hisTimetable';
}

/**
 * 시간표 응답(한 반, 여러 날) → 학년마다 [월, 화, 수, 목, 금] 마지막 교시.
 * 날마다 가장 늦은 교시를 보고, 요일마다 가장 자주 나온 값을 고른다(같으면 큰 값: 시험 날은 짧다).
 * 그 요일 자료가 없으면 0. 자료가 하나도 없으면 null(방학 등)
 */
export function gradePeriods(rows: readonly Row[]): number[][] | null {
  const perDay = new Map<string, number>(); // "학년|날짜" → 마지막 교시
  for (const row of rows) {
    const grade = Number(s(row, 'GRADE'));
    const ymd = s(row, 'ALL_TI_YMD');
    const period = Number(s(row, 'PERIO'));
    if (!Number.isInteger(grade) || grade < 1 || grade > 6 || !/^\d{8}$/.test(ymd)) continue;
    if (!Number.isInteger(period) || period < 1 || period > 10) continue;
    const key = `${grade}|${ymd}`;
    perDay.set(key, Math.max(perDay.get(key) ?? 0, period));
  }
  if (perDay.size === 0) return null;
  const counts = new Map<string, Map<number, number>>(); // "학년|요일" → 교시 → 날 수
  let maxGrade = 0;
  for (const [key, period] of perDay) {
    const [grade, ymd] = key.split('|');
    const weekday = new Date(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T00:00:00Z`).getUTCDay();
    if (weekday < 1 || weekday > 5) continue;
    maxGrade = Math.max(maxGrade, Number(grade));
    const slot = `${grade}|${weekday}`;
    if (!counts.has(slot)) counts.set(slot, new Map());
    const map = counts.get(slot)!;
    map.set(period, (map.get(period) ?? 0) + 1);
  }
  if (maxGrade === 0) return null;
  const out: number[][] = [];
  for (let grade = 1; grade <= maxGrade; grade += 1) {
    const week: number[] = [];
    for (let weekday = 1; weekday <= 5; weekday += 1) {
      const map = counts.get(`${grade}|${weekday}`);
      let best = 0;
      let bestCount = 0;
      for (const [period, count] of map ?? []) {
        if (count > bestCount || (count === bestCount && period > best)) {
          best = period;
          bestCount = count;
        }
      }
      week.push(best);
    }
    out.push(week);
  }
  return out;
}

/** 지난 파일에 비해 학원 수가 이만큼보다 많이 줄면 받기 오류로 보고 비교하지 않는다 */
export const MAX_DROP_RATIO = 0.1;

export function looksBroken(prevCount: number, nowCount: number): boolean {
  return prevCount >= 20 && nowCount < prevCount * (1 - MAX_DROP_RATIO);
}

export { regionId };
