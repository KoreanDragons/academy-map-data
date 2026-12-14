import { GRADES, SUBJECT_CHIPS } from '../content/subjects.ts';
import type { GradeId, SubjectId } from '../content/subjects.ts';
import { classifyFees, subjectFromCourse } from './fee.ts';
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
