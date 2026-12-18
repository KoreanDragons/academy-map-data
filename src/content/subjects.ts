/**
 * 교습비 항목을 과목·학년으로 나누는 낱말 표. 앱과 데이터 스크립트가 같은 표를 쓴다.
 * 위에서부터 차례로 보고 처음 맞는 과목을 고른다(예: "수학논술"은 수학).
 */

export type SubjectId = 'math' | 'eng' | 'kor' | 'sci' | 'soc' | 'code' | 'music' | 'art' | 'sport' | 'etc';
export type GradeId = 'ele' | 'mid' | 'high';

export interface SubjectDef {
  id: SubjectId;
  label: string;
  /** 항목 이름에 이 낱말이 있으면 이 과목. 영문은 소문자로 비교한다 */
  words: readonly string[];
}

export const SUBJECTS: readonly SubjectDef[] = [
  { id: 'math', label: '수학', words: ['수학', '수리', '연산', '사고력', 'math', '매쓰', '매스'] },
  { id: 'eng', label: '영어', words: ['영어', '영문', '파닉스', '리딩', '토플', '텝스', 'english', 'reading', 'phonics', 'toefl', 'ielts', 'essay'] },
  { id: 'kor', label: '국어·논술', words: ['국어', '논술', '독서', '문해', '글쓰기', '한글', '비문학', '문학'] },
  { id: 'sci', label: '과학', words: ['과학', '물리', '화학', '생명과학', '생물', '지구과학', '실험'] },
  { id: 'soc', label: '사회', words: ['사회', '한국사', '역사', '지리', '경제'] },
  { id: 'code', label: '코딩', words: ['코딩', '프로그래밍', '컴퓨터', '소프트웨어', '로봇', '아두이노', 'coding', 'python', '파이썬'] },
  { id: 'music', label: '음악', words: ['피아노', '바이올린', '첼로', '비올라', '플루트', '기타', '드럼', '우쿨렐레', '성악', '보컬', '음악', '작곡', '청음', '색소폰', '클라리넷'] },
  { id: 'art', label: '미술', words: ['미술', '드로잉', '소묘', '채색', '디자인', '만화', '웹툰', '공예'] },
  // 운동: 학원(무용·체육)과 구청에 신고된 체육시설(태권도장·수영장 등)을 함께 본다
  { id: 'sport', label: '운동', words: ['태권도', '합기도', '검도', '유도', '복싱', '권투', '주짓수', '수영', '축구', '농구', '줄넘기', '체육', '스케이트', '승마', '무용', '발레', '댄스'] },
];

/** 고를 수 있는 과목(시세 칩 순서). etc는 칩에 넣지 않는다 */
export const SUBJECT_CHIPS: readonly SubjectId[] = ['math', 'eng', 'kor', 'sci', 'soc', 'code', 'music', 'art', 'sport'];

export const GRADES: readonly { id: GradeId; label: string }[] = [
  { id: 'ele', label: '초등' },
  { id: 'mid', label: '중등' },
  { id: 'high', label: '고등' },
];

/** 이 낱말이 든 항목은 정기 교습비가 아니라서 시세에서 뺀다 */
export const EXCLUDE_WORDS: readonly string[] = ['특강', '방학', '원데이', '체험', '교재', '컨설팅', '상담', '모의고사', '시험대비', '캠프', '1회', '성인', '일반인', '유아', '유치'];

export function subjectLabel(id: SubjectId): string {
  return SUBJECTS.find((s) => s.id === id)?.label ?? '기타';
}

export function gradeLabel(id: GradeId): string {
  return GRADES.find((g) => g.id === id)?.label ?? '';
}
