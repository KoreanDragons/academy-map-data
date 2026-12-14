/**
 * 데이터 파일 형식. 데이터 스크립트(data-pipeline)가 만들고 앱이 읽는다.
 * 칸 이름을 짧게 둔 것은 강남구처럼 학원이 수천 곳인 동네 파일을 작게 하려는 것이다.
 */

/** 학원 한 곳 */
export interface Academy {
  /** 학원 지정번호(나이스 ACA_ASNUM). 비교·관심 저장의 키 */
  n: string;
  /** 이름 */
  m: string;
  /** 1 = 교습소, 0 = 학원 */
  k: 0 | 1;
  /** 분야(예: 입시.검정 및 보습, 예능(대)) */
  f: string;
  /** 교습과정(예: 보습, 음악) */
  c: string;
  /** 교습과정 목록 이름(예: 수학1(초등1~2)). 없으면 빈 글 */
  l: string;
  /** 등록 교습비 글. 없으면 빈 글 */
  p: string;
  /** 정원 합계. 모르면 0 */
  q: number;
  /** 개원일 YYYYMMDD */
  e: string;
  /** 지금 휴원 중이면 휴원 시작일 YYYYMMDD, 아니면 빈 글 */
  h: string;
  /** 도로명 주소(상세 포함) */
  a: string;
  /** 법정동(읍·면). 못 뽑았으면 빈 글 */
  d: string;
  /** 전화번호. 비었거나 0000 같은 값이면 빈 글 */
  t: string;
  /** 위도·경도(소수 5자리). 좌표가 없으면 없음 */
  y?: number;
  x?: number;
}

export type SchoolGrade = 'e' | 'm' | 'h';

export interface School {
  /** 학교 코드(나이스 SD_SCHUL_CODE) */
  i: string;
  m: string;
  g: SchoolGrade;
  d: string;
  y?: number;
  x?: number;
}

export type EventType = 'new' | 'pause' | 'gone';

/** 동네 학원 소식 한 건 */
export interface AcademyEvent {
  /** 알게 된 날(데이터를 만든 날) YYYY-MM-DD. base가 'estbl'이면 개원일 */
  w: string;
  t: EventType;
  n: string;
  m: string;
  d: string;
}

export interface RegionFile {
  v: 1;
  /** 동네 id */
  id: string;
  /** 시·도 짧은 이름(서울, 경기 …) */
  s: string;
  /** 시군구 이름 */
  name: string;
  /** 데이터 기준일 YYYY-MM-DD */
  date: string;
  ac: Academy[];
  sc: School[];
  ev: AcademyEvent[];
  /** 소식을 어떻게 만들었는지: diff = 지난 파일과 비교, estbl = 비교할 파일이 없어 최근 개원일로 */
  evBase: 'diff' | 'estbl';
}

export interface RegionEntry {
  /** 동네 id */
  i: string;
  /** 시·도 짧은 이름 */
  s: string;
  /** 시군구 이름 */
  n: string;
  /** 학원 수 */
  a: number;
}

export interface IndexFile {
  v: 1;
  date: string;
  regions: RegionEntry[];
}

// ---------- 읽기 검사 ----------
// 받은 파일이 깨졌거나 예전 형식이면 null 을 돌려준다. 칸 하나하나가 틀린 학원은 빼고 나머지를 쓴다.

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function coord(value: unknown, lo: number, hi: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi ? value : undefined;
}

function parseAcademy(raw: unknown): Academy | null {
  if (!isObj(raw)) return null;
  const n = str(raw.n);
  const m = str(raw.m);
  if (!n || !m) return null;
  const academy: Academy = {
    n,
    m,
    k: raw.k === 1 ? 1 : 0,
    f: str(raw.f),
    c: str(raw.c),
    l: str(raw.l),
    p: str(raw.p),
    q: typeof raw.q === 'number' && raw.q >= 0 ? Math.round(raw.q) : 0,
    e: str(raw.e),
    h: str(raw.h),
    a: str(raw.a),
    d: str(raw.d),
    t: str(raw.t),
  };
  const y = coord(raw.y, 33, 39);
  const x = coord(raw.x, 124, 132);
  if (y !== undefined && x !== undefined) {
    academy.y = y;
    academy.x = x;
  }
  return academy;
}

function parseSchool(raw: unknown): School | null {
  if (!isObj(raw)) return null;
  const i = str(raw.i);
  const m = str(raw.m);
  const g = raw.g;
  if (!i || !m || (g !== 'e' && g !== 'm' && g !== 'h')) return null;
  const school: School = { i, m, g, d: str(raw.d) };
  const y = coord(raw.y, 33, 39);
  const x = coord(raw.x, 124, 132);
  if (y !== undefined && x !== undefined) {
    school.y = y;
    school.x = x;
  }
  return school;
}

function parseEvent(raw: unknown): AcademyEvent | null {
  if (!isObj(raw)) return null;
  const t = raw.t;
  if (t !== 'new' && t !== 'pause' && t !== 'gone') return null;
  const w = str(raw.w);
  const n = str(raw.n);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w) || !n) return null;
  return { w, t, n, m: str(raw.m), d: str(raw.d) };
}

function list<T>(raw: unknown, parse: (item: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = parse(item);
    if (parsed) out.push(parsed);
  }
  return out;
}

export function parseRegionFile(raw: unknown): RegionFile | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const id = str(raw.id);
  const name = str(raw.name);
  const date = str(raw.date);
  if (!id || !name || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(raw.ac)) return null;
  return {
    v: 1,
    id,
    s: str(raw.s),
    name,
    date,
    ac: list(raw.ac, parseAcademy),
    sc: list(raw.sc, parseSchool),
    ev: list(raw.ev, parseEvent),
    evBase: raw.evBase === 'diff' ? 'diff' : 'estbl',
  };
}

export function parseIndexFile(raw: unknown): IndexFile | null {
  if (!isObj(raw) || raw.v !== 1 || !Array.isArray(raw.regions)) return null;
  const date = str(raw.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const regions = list(raw.regions, (item): RegionEntry | null => {
    if (!isObj(item)) return null;
    const i = str(item.i);
    const n = str(item.n);
    if (!isRegionId(i) || !n) return null;
    return { i, s: str(item.s), n, a: typeof item.a === 'number' ? item.a : 0 };
  });
  return regions.length > 0 ? { v: 1, date, regions } : null;
}

/** 시·도 전체 시세(m.json). cells[시·도][과목-학년] = [학원 수, 중간값, 25%, 75%] */
export interface SidoMarketFile {
  v: 1;
  date: string;
  cells: Record<string, Record<string, [number, number, number, number]>>;
}

export function parseSidoMarket(raw: unknown): SidoMarketFile | null {
  if (!isObj(raw) || raw.v !== 1 || !isObj(raw.cells)) return null;
  const cells: SidoMarketFile['cells'] = {};
  for (const [sido, table] of Object.entries(raw.cells)) {
    if (!isObj(table)) continue;
    const clean: Record<string, [number, number, number, number]> = {};
    for (const [key, cell] of Object.entries(table)) {
      if (Array.isArray(cell) && cell.length === 4 && cell.every((v) => typeof v === 'number' && Number.isFinite(v))) {
        clean[key] = cell as [number, number, number, number];
      }
    }
    cells[sido] = clean;
  }
  return { v: 1, date: str(raw.date), cells };
}

// ---------- 동네 id ----------

/** 동네 id 모양: 교육청 코드 + '-' + 이름 해시 8자리. 예: B10-1a2b3c4d */
export function isRegionId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]\d{2}-[0-9a-f]{8}$/.test(value);
}

/** 이름이 같으면 늘 같은 id가 나온다(FNV-1a 32비트). 공유 링크와 저장된 동네가 데이터가 바뀌어도 이어지게 한다 */
export function regionId(officeCode: string, zoneName: string): string {
  let hash = 0x811c9dc5;
  for (const ch of zoneName) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${officeCode}-${hash.toString(16).padStart(8, '0')}`;
}

/** 교육청 코드 → 시·도 짧은 이름 */
export const OFFICES: Readonly<Record<string, string>> = {
  B10: '서울',
  C10: '부산',
  D10: '대구',
  E10: '인천',
  F10: '광주',
  G10: '대전',
  H10: '울산',
  I10: '세종',
  J10: '경기',
  K10: '강원',
  M10: '충북',
  N10: '충남',
  P10: '전북',
  Q10: '전남',
  R10: '경북',
  S10: '경남',
  T10: '제주',
};
