import { GRADES, SUBJECTS, SUBJECT_CHIPS } from '../content/subjects.ts';
import type { GradeId, SubjectId } from '../content/subjects.ts';
import { classifyFees, parseFeeText, subjectFromCourse } from './fee.ts';
import type { Academy } from './region.ts';
import { median, priceStats } from './stats.ts';
import type { PriceStats } from './stats.ts';

/** 학년 'all'은 학년을 가리지 않는다(학년을 모르는 항목도 들어간다) */
export type GradeFilter = GradeId | 'all';

/**
 * 학원 한 곳이 이 과목·학년에 적어 둔 금액의 중간값. 해당 항목이 없으면 null.
 * 한 학원이 같은 과목에 금액을 여러 개 두어도 하나로 쳐서, 항목이 많은 학원이 시세를 끌고 가지 않게 한다.
 */
export function academyPrice(academy: Academy, subject: SubjectId, grade: GradeFilter): number | null {
  const items = classifyFees(academy.p, academy.l, subjectFromCourse(academy.c)).filter(
    (item) => item.subject === subject && (grade === 'all' || item.grade === grade),
  );
  if (items.length === 0) return null;
  return median(items.map((item) => item.won));
}

export interface MarketRow {
  academy: Academy;
  price: number;
}

/** 시세에 들어가는 학원과 각 금액. 휴원 중인 곳은 뺀다 */
export function marketRows(academies: readonly Academy[], subject: SubjectId, grade: GradeFilter): MarketRow[] {
  const rows: MarketRow[] = [];
  for (const academy of academies) {
    if (academy.h) continue;
    const price = academyPrice(academy, subject, grade);
    if (price !== null) rows.push({ academy, price });
  }
  return rows;
}

export function marketStats(academies: readonly Academy[], subject: SubjectId, grade: GradeFilter): {
  stats: PriceStats | null;
  count: number;
} {
  const rows = marketRows(academies, subject, grade);
  return { stats: priceStats(rows.map((row) => row.price)), count: rows.length };
}

/** 학원 화면의 교습비 줄. match 는 고른 과목·학년 시세에 들어가는 줄 */
export interface FeeRow {
  name: string;
  won: number;
  match: boolean;
}

/** 학원 교습비를 줄마다 나누고, 고른 과목·학년에 들어가는 줄을 표시한다(시세 계산과 같은 규칙) */
export function feeRows(academy: Academy, subject: SubjectId, grade: GradeFilter): FeeRow[] {
  const fallback = subjectFromCourse(academy.c);
  return parseFeeText(academy.p).map((item) => {
    const [classified] = classifyFees(`${item.name}:${item.won}`, academy.l, fallback);
    const match = Boolean(classified && classified.subject === subject && (grade === 'all' || classified.grade === grade));
    return { name: item.name, won: item.won, match };
  });
}

/** 학원 한 곳과 견줄 동네 시세: 그 동에 공개한 곳이 충분하면 동, 아니면 시·군·구 전체 */
export function localMarket(
  academies: readonly Academy[],
  dong: string,
  regionName: string,
  subject: SubjectId,
  grade: GradeFilter,
): { place: string; median: number; n: number } | null {
  if (dong) {
    const { stats } = marketStats(
      academies.filter((a) => a.d === dong),
      subject,
      grade,
    );
    if (stats) return { place: dong, median: stats.median, n: stats.n };
  }
  const { stats } = marketStats(academies, subject, grade);
  return stats ? { place: regionName, median: stats.median, n: stats.n } : null;
}

/** 시·도 전체 시세 한 칸: [학원 수, 중간값, 25%, 75%] */
export type SummaryCell = [number, number, number, number];

/** 과목·학년 조합마다 시세를 낸다. 키는 "과목-학년"(storage.feeKey 와 같다). 시세를 못 내는 조합은 빠진다 */
export function marketSummary(academies: readonly Academy[]): Record<string, SummaryCell> {
  const out: Record<string, SummaryCell> = {};
  for (const subject of SUBJECT_CHIPS) {
    for (const grade of [...GRADES.map((g) => g.id), 'all'] as GradeFilter[]) {
      const { stats } = marketStats(academies, subject, grade);
      if (stats) out[`${subject}-${grade}`] = [stats.n, Math.round(stats.median), Math.round(stats.q1), Math.round(stats.q3)];
    }
  }
  return out;
}

/** 금액을 "30.5만 원"처럼. 만 원 아래 한 자리까지 */
export function formatWon(won: number): string {
  const man = won / 10_000;
  const rounded = Math.round(man * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}만 원`;
}

/** 과목 낱말 말고도 그 과목을 가르친다고 볼 말. "영수학원"·"국영수"는 영어·수학(·국어), "어학원"·"실용외국어"는 영어 */
const EXTRA_HINTS: Partial<Record<SubjectId, readonly string[]>> = {
  math: ['영수'],
  eng: ['영수', '어학원', '외국어'],
  kor: ['국영수'],
};

/** 교습과정 목록의 분류 이름. "보습·논술"은 과목을 가리지 않고 "독서실"은 공부방이라 과목 낱말로 보지 않는다 */
const GENERIC_COURSE = /보습·논술|보습|진학상담지도|독서실(\([^)]*\))?/g;

/** 글에 이 과목 낱말이 있는지. "수학논술"은 수학이기도 하고 논술이기도 하다(목록 거르기는 첫 과목만 고르지 않는다) */
function hasSubjectWord(text: string, subject: SubjectId): boolean {
  if (!text) return false;
  // "외국어" 안의 "국어"는 국어가 아니다
  const lower = (subject === 'kor' ? text.replace(/외국어/g, ' ') : text).toLowerCase();
  const words = [...(SUBJECTS.find((s) => s.id === subject)?.words ?? []), ...(EXTRA_HINTS[subject] ?? [])];
  return words.some((word) => lower.includes(word));
}

/**
 * 이 학원이 고른 과목을 가르치는지: 이름, 교습과정 목록, 교습비 항목, 분야 가운데 하나에 그 과목이 드러나면 그렇다고 본다.
 * 보습학원처럼 과목이 어디에도 안 드러나면 빠진다(화면에 그렇게 밝힌다).
 */
export function teachesSubject(academy: Academy, subject: SubjectId): boolean {
  // 체육시설(태권도장·수영장 등)은 운동에만 든다
  if (academy.k === 2) return subject === 'sport';
  const course = academy.l.replace(GENERIC_COURSE, ' ');
  const name = academy.m.replace(/독서실/g, ' ');
  if (hasSubjectWord(name, subject) || hasSubjectWord(course, subject)) return true;
  if (subjectFromCourse(academy.c) === subject) return true;
  return classifyFees(academy.p, course, subjectFromCourse(academy.c)).some((item) => item.subject === subject);
}

/** 이름순 정렬에 쓰는 이름: "(주)", "㈜", "주식회사"를 빼서 회사 표시가 맨 앞으로 몰리지 않게 한다 */
export function sortName(name: string): string {
  return name.replace(/\((주|유|사|재|합)\)|[㈜㈲]|주식회사|유한회사/g, '').replace(/\s+/g, ' ').trim();
}

const collator = new Intl.Collator('ko');

/** 학원을 회사 표시를 뺀 이름순으로 */
export function byName(academies: readonly Academy[]): Academy[] {
  return academies
    .map((academy) => ({ academy, key: sortName(academy.m) }))
    .sort((a, b) => collator.compare(a.key, b.key))
    .map((row) => row.academy);
}
