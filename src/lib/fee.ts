import { EXCLUDE_WORDS, SUBJECTS } from '../content/subjects.ts';
import type { GradeId, SubjectId } from '../content/subjects.ts';

/** 교습비 글의 한 항목. 예: "수학(중등):207000" → { name: '수학(중등)', won: 207000 } */
export interface FeeItem {
  name: string;
  won: number;
}

/** 시세에 넣는 금액 범위(원). 밖의 값은 적기 실수나 회당 금액일 가능성이 커서 뺀다 */
export const MIN_WON = 10_000;
export const MAX_WON = 5_000_000;

/**
 * 나이스 교습비 글 "과정명:금액, 과정명:금액"을 항목으로 나눈다.
 * 과정명 안에 쉼표가 있을 수 있어("독서논술(초,중등)1:150000") 금액 바로 앞의 쉼표에서만 자른다.
 * 금액이 숫자가 아니거나 0원인 항목은 버린다.
 */
export function parseFeeText(text: string | null | undefined): FeeItem[] {
  if (!text || !text.trim()) return [];
  const items: FeeItem[] = [];
  const re = /\s*([^:]+?)\s*:\s*([\d,]+)\s*(?:,|$)/g;
  // 쉼표가 금액 자릿수 구분에도 쓰일 수 있어 먼저 "숫자,숫자3자리"를 붙여 둔다
  const normalized = text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  let match: RegExpExecArray | null;
  while ((match = re.exec(normalized)) !== null) {
    const name = match[1].replace(/^[,\s]+/, '').trim();
    const won = Number(match[2].replace(/,/g, ''));
    if (!name || !Number.isFinite(won) || won <= 0) continue;
    items.push({ name, won });
  }
  return items;
}

/** 이름에서 과목을 정한다. 못 정하면 null */
export function subjectOf(name: string): SubjectId | null {
  const lower = name.toLowerCase();
  for (const subject of SUBJECTS) {
    if (subject.words.some((word) => lower.includes(word))) return subject.id;
  }
  return null;
}

/** 이름에서 학년을 정한다. 둘 이상이 섞여 있거나("초중고") 못 정하면 null */
export function gradeOf(name: string): GradeId | null {
  // 초급·중급·고급은 수준이지 학년이 아니다("피아노(중급)")
  const s = name.replace(/\s/g, '').replace(/[초중고]급/g, '');
  const found = new Set<GradeId>();
  if (/초등|초[1-6](?![0-9])|\(초|초[A-Za-z]|초저|초고|저학년|고학년|초$/.test(s)) found.add('ele');
  if (/중등|중학|중[1-3](?![0-9])|\(중|중[A-Za-z]|중$/.test(s)) found.add('mid');
  if (/고등|고교|고[1-3](?![0-9])|\(고|고[A-Za-z]|수능|고$/.test(s)) found.add('high');
  // "초중고", "초,중,고"처럼 함께 적힌 것
  if (/초[,·.]?중[,·.]?고/.test(s)) return null;
  if (/초[,·.]?중/.test(s)) return null;
  if (/중[,·.]?고/.test(s) && !/중고등/.test(s)) return null;
  if (/중고등/.test(s)) return null;
  // "고학년"은 초등이므로 고등으로 세지 않는다
  if (found.has('ele') && found.has('high') && /고학년/.test(s) && !/고등|고교|수능/.test(s)) found.delete('high');
  return found.size === 1 ? [...found][0] : null;
}

export interface Classified {
  subject: SubjectId;
  grade: GradeId | null;
  won: number;
}

/**
 * 학원 하나의 교습비 항목을 과목·학년으로 나눈다.
 * 항목 이름으로 과목이 안 나오면 교습과정 이름(courseName)을, 그래도 안 나오면 분야(fallbackSubject)를 쓴다.
 * 특강·방학·교재처럼 정기 교습비가 아닌 항목과 범위 밖 금액은 뺀다.
 */
export function classifyFees(
  text: string | null | undefined,
  courseName: string | null | undefined,
  fallbackSubject: SubjectId | null = null,
): Classified[] {
  const course = courseName ?? '';
  const out: Classified[] = [];
  for (const item of parseFeeText(text)) {
    if (EXCLUDE_WORDS.some((word) => item.name.includes(word))) continue;
    if (item.won < MIN_WON || item.won > MAX_WON) continue;
    const subject = subjectOf(item.name) ?? subjectOf(course) ?? fallbackSubject;
    if (!subject) continue;
    out.push({ subject, grade: gradeOf(item.name) ?? gradeOf(course), won: item.won });
  }
  return out;
}

/** 분야 이름(나이스 REALM/교습과정)으로 짐작하는 과목. 예능의 음악·미술처럼 분명한 것만 */
export function subjectFromCourse(crse: string | null | undefined): SubjectId | null {
  if (!crse) return null;
  if (crse.includes('음악')) return 'music';
  if (crse.includes('미술')) return 'art';
  if (crse.includes('무용') || crse.includes('체육')) return 'sport';
  if (crse.includes('논술')) return null; // "보습·논술"은 과목을 가리지 않는다
  return null;
}
