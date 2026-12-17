/** 정렬된 배열의 분위수(선형 보간). p는 0~1 */
export function quantile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values: readonly number[]): number {
  return quantile([...values].sort((a, b) => a - b), 0.5);
}

export interface PriceStats {
  /** 학원 수 */
  n: number;
  median: number;
  /** 가운데 절반 구간 */
  q1: number;
  q3: number;
  min: number;
  max: number;
  /** 정렬된 학원별 값(분포 막대에 쓴다) */
  values: number[];
}

/** 시세를 내는 최소 학원 수 */
export const MIN_ACADEMIES = 5;

/** 학원별 값으로 시세를 낸다. 학원이 MIN_ACADEMIES보다 적으면 null */
export function priceStats(perAcademy: readonly number[]): PriceStats | null {
  if (perAcademy.length < MIN_ACADEMIES) return null;
  const values = [...perAcademy].sort((a, b) => a - b);
  return {
    n: values.length,
    median: quantile(values, 0.5),
    q1: quantile(values, 0.25),
    q3: quantile(values, 0.75),
    min: values[0],
    max: values[values.length - 1],
    values,
  };
}

/**
 * 내 금액이 아래에서 몇 %쯤인지. (나보다 낮은 학원 수 + 같은 학원 수의 절반) ÷ 전체.
 * 0~100 정수로 돌려준다.
 */
export function percentileOf(values: readonly number[], mine: number): number {
  if (values.length === 0) return 0;
  let below = 0;
  let same = 0;
  for (const value of values) {
    if (value < mine) below += 1;
    else if (value === mine) same += 1;
  }
  return Math.round(((below + same / 2) / values.length) * 100);
}

/** 백분위를 말로. 단정하지 않고 "편"까지만 쓴다 */
export function positionWord(percent: number): '낮은 편' | '가운데쯤' | '높은 편' {
  if (percent < 34) return '낮은 편';
  if (percent > 66) return '높은 편';
  return '가운데쯤';
}

/** 내 금액보다 낮은 곳과 같은 곳의 수 */
export function countAround(values: readonly number[], mine: number): { below: number; same: number } {
  let below = 0;
  let same = 0;
  for (const value of values) {
    if (value < mine) below += 1;
    else if (value === mine) same += 1;
  }
  return { below, same };
}

/** 중간값과 견준 차이. 5천 원보다 작게 차이 나면 같다고 본다 */
export function compareToMedian(won: number, median: number): { kind: 'same' | 'higher' | 'lower'; diff: number } {
  const diff = Math.abs(won - median);
  if (diff < 5_000) return { kind: 'same', diff: 0 };
  return { kind: won > median ? 'higher' : 'lower', diff };
}
