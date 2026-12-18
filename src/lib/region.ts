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
  /** 0 = 학원, 1 = 교습소, 2 = 체육시설(구청 인허가 자료: 태권도장·수영장 등) */
  k: 0 | 1 | 2;
  /** 분야(예: 입시.검정 및 보습, 예능(대)). 체육시설이면 업종 이름(체육도장업, 수영장업 …) */
  f: string;
  /** 교습과정(예: 보습, 음악). 체육시설이면 종목(태권도, 유도 …), 없으면 빈 글 */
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
  /** 도로명 주소. 예전 파일에는 없다 */
  a?: string;
  /** 전화번호(쓸 만한 것만) */
  t?: string;
  /** 설립: 공립·사립·국립 */
  f?: string;
  /** 남녀공학·남·여 */
  c?: string;
  y?: number;
  x?: number;
}

/** 유치원 한 곳(유치원알리미 정보공시) */
export interface Kinder {
  /** 유치원 코드(유치원알리미 kindercode). 공시 화면 주소에 쓴다 */
  i: string;
  m: string;
  /** 설립 유형: 공립(병설), 공립(단설), 사립(법인), 사립(사인) */
  f: string;
  a: string;
  t: string;
  /** 운영 시간 글. 예: 07시30분~19시30분 */
  o: string;
  /** 개원일 YYYYMMDD */
  e: string;
  /** 반 수: [만3세, 만4세, 만5세, 혼합, 특수] */
  c: [number, number, number, number, number];
  /** 다니는 아이 수(현원): 같은 순서 */
  p: [number, number, number, number, number];
  /** 인가 정원. 모르면 0 */
  q: number;
  /** 통학차량 운행 대수. 운행 안 함 0, 모르면 -1 */
  b: number;
  /** 급식 운영 방식(직영, 공동, 위탁 …). 모르면 빈 글 */
  l: string;
  /** 방과후 과정 반 수. 모르면 -1 */
  k: number;
  /** 공시 차수 YYYYT(예: 20262 = 2026년 2차) */
  w: string;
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
  /** 유치원. 예전 파일이나 받지 못한 동네는 빈 배열 */
  kg: Kinder[];
  /**
   * 체육시설(행정안전부 지방행정 인허가 자료). 학원과 같은 모양이고 k 는 2.
   * 예전 앱이 학원으로 잘못 읽지 않게 ac 와 따로 둔다. 예전 파일이나 받지 못한 동네는 빈 배열
   */
  sp: Academy[];
}

/** 학교 급식·학사일정(동네마다 따로 둔 파일 d/<id>.json) */
export interface DailyFile {
  v: 1;
  id: string;
  /** 만든 날 YYYY-MM-DD */
  date: string;
  /** 학교 코드 → [[YYYYMMDD, 메뉴 목록]] (중식) */
  meal: Record<string, [string, string[]][]>;
  /** 학교 코드 → [[시작 YYYYMMDD, 끝 YYYYMMDD, 행사 이름]] */
  cal: Record<string, [string, string, string][]>;
  /**
   * 학교 코드 → 학년마다 [월, 화, 수, 목, 금] 마지막 교시(나이스 시간표, 최근 30일 1반 기준에서 가장 흔한 값).
   * 0 은 그 요일 자료 없음. 예전 파일에는 없다
   */
  tt: Record<string, number[][]>;
  /** 학교 코드 → 쉬는 날 [[시작, 끝, 이름]](방학·재량휴업일·공휴일). 예전 파일에는 없다 */
  off: Record<string, [string, string, string][]>;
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

function parseAcademy(raw: unknown, sport = false): Academy | null {
  if (!isObj(raw)) return null;
  const n = str(raw.n);
  const m = str(raw.m);
  if (!n || !m) return null;
  const academy: Academy = {
    n,
    m,
    k: sport ? 2 : raw.k === 1 ? 1 : 0,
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
  for (const key of ['a', 't', 'f', 'c'] as const) {
    const value = str(raw[key]);
    if (value) school[key] = value;
  }
  const y = coord(raw.y, 33, 39);
  const x = coord(raw.x, 124, 132);
  if (y !== undefined && x !== undefined) {
    school.y = y;
    school.x = x;
  }
  return school;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function five(value: unknown): [number, number, number, number, number] {
  const arr = Array.isArray(value) ? value : [];
  return [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.round(num(arr[i])))) as [number, number, number, number, number];
}

function parseKinder(raw: unknown): Kinder | null {
  if (!isObj(raw)) return null;
  const i = str(raw.i);
  const m = str(raw.m);
  if (!i || !m) return null;
  const kinder: Kinder = {
    i,
    m,
    f: str(raw.f),
    a: str(raw.a),
    t: str(raw.t),
    o: str(raw.o),
    e: str(raw.e),
    c: five(raw.c),
    p: five(raw.p),
    q: Math.max(0, Math.round(num(raw.q))),
    b: Math.round(num(raw.b, -1)),
    l: str(raw.l),
    k: Math.round(num(raw.k, -1)),
    w: str(raw.w),
  };
  const y = coord(raw.y, 33, 39);
  const x = coord(raw.x, 124, 132);
  if (y !== undefined && x !== undefined) {
    kinder.y = y;
    kinder.x = x;
  }
  return kinder;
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
    ac: list(raw.ac, (item) => parseAcademy(item)),
    sc: list(raw.sc, parseSchool),
    ev: list(raw.ev, parseEvent),
    evBase: raw.evBase === 'diff' ? 'diff' : 'estbl',
    kg: list(raw.kg, parseKinder),
    sp: list(raw.sp, (item) => parseAcademy(item, true)),
  };
}

/**
 * 앱이 쓰는 모양으로 연다: 체육시설(sp)을 학원 목록(ac)에 이름순으로 섞는다.
 * 그러면 찾기·관심 저장·시간표에 넣기가 학원과 똑같이 된다. 데이터 스크립트는 parseRegionFile 을 쓴다(ac 만 비교한다).
 */
export function openRegionFile(raw: unknown): RegionFile | null {
  const file = parseRegionFile(raw);
  if (!file || file.sp.length === 0) return file;
  return { ...file, ac: [...file.ac, ...file.sp].sort((a, b) => a.m.localeCompare(b.m, 'ko')) };
}

const YMD = /^\d{8}$/;

/** 급식·학사일정 파일. 틀린 줄은 빼고 읽는다 */
export function parseDailyFile(raw: unknown): DailyFile | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const id = str(raw.id);
  const date = str(raw.date);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const meal: DailyFile['meal'] = {};
  if (isObj(raw.meal)) {
    for (const [code, days] of Object.entries(raw.meal)) {
      const rows = list(days, (day): [string, string[]] | null => {
        if (!Array.isArray(day) || !YMD.test(str(day[0])) || !Array.isArray(day[1])) return null;
        const dishes = day[1].filter((d): d is string => typeof d === 'string' && d.length > 0);
        return dishes.length > 0 ? [str(day[0]), dishes] : null;
      });
      if (rows.length > 0) meal[code] = rows;
    }
  }
  const cal: DailyFile['cal'] = {};
  if (isObj(raw.cal)) {
    for (const [code, events] of Object.entries(raw.cal)) {
      const rows = list(events, (event): [string, string, string] | null => {
        if (!Array.isArray(event) || !YMD.test(str(event[0])) || !YMD.test(str(event[1])) || !str(event[2])) return null;
        return [str(event[0]), str(event[1]), str(event[2])];
      });
      if (rows.length > 0) cal[code] = rows;
    }
  }
  const tt: DailyFile['tt'] = {};
  if (isObj(raw.tt)) {
    for (const [code, grades] of Object.entries(raw.tt)) {
      if (!Array.isArray(grades) || grades.length === 0 || grades.length > 6) continue;
      const ok = grades.every(
        (week) => Array.isArray(week) && week.length === 5 && week.every((p) => Number.isInteger(p) && p >= 0 && p <= 10),
      );
      if (ok) tt[code] = grades as number[][];
    }
  }
  const off: DailyFile['off'] = {};
  if (isObj(raw.off)) {
    for (const [code, ranges] of Object.entries(raw.off)) {
      const rows = list(ranges, (range): [string, string, string] | null => {
        if (!Array.isArray(range) || !YMD.test(str(range[0])) || !YMD.test(str(range[1])) || !str(range[2])) return null;
        return [str(range[0]), str(range[1]), str(range[2])];
      });
      if (rows.length > 0) off[code] = rows;
    }
  }
  return { v: 1, id, date, meal, cal, tt, off };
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
