import assert from 'node:assert/strict';
import { test } from 'node:test';

// 데이터 계산(교습비 쪼개기·시세·소식·나이스 응답 바꾸기). SDK를 쓰지 않아 데이터 저장소에서도 그대로 돈다.
import { classifyFees, gradeOf, parseFeeText, subjectOf } from '../src/lib/fee.ts';
import { academyPrice, formatWon, marketStats } from '../src/lib/market.ts';
import { parseIndexFile, parseRegionFile } from '../src/lib/region.ts';
import type { Academy, RegionFile } from '../src/lib/region.ts';
import { buildEvents, cleanPhone, extractDong, looksBroken, pausedSince, shapeAcademy, shapeSchool, zoneOfAddress } from '../src/lib/shape.ts';
import { percentileOf, positionWord, priceStats } from '../src/lib/stats.ts';

function academy(n: string, over: Partial<Academy> = {}): Academy {
  return { n, m: `학원${n}`, k: 1, f: '입시.검정 및 보습', c: '보습', l: '', p: '', q: 9, e: '20200101', h: '', a: '서울특별시 강남구 어딘가 1', d: '개포동', t: '', ...over };
}

// ---------- 완료 기준 3: 교습비 글 쪼개기 ----------

test('교습비 글을 항목으로 나눈다', () => {
  assert.deepEqual(parseFeeText('수학(초등):150000, 수학(중등):207000, 수학(고등A):390000'), [
    { name: '수학(초등)', won: 150000 },
    { name: '수학(중등)', won: 207000 },
    { name: '수학(고등A)', won: 390000 },
  ]);
  const classified = classifyFees('수학(초등):150000, 수학(중등):207000, 수학(고등A):390000', '');
  assert.deepEqual(
    classified.map((item) => [item.subject, item.grade, item.won]),
    [
      ['math', 'ele', 150000],
      ['math', 'mid', 207000],
      ['math', 'high', 390000],
    ],
  );
});

test('빈 글, 공백 한 칸, 0원은 항목이 없다', () => {
  assert.deepEqual(parseFeeText(''), []);
  assert.deepEqual(parseFeeText(' '), []);
  assert.deepEqual(parseFeeText(null), []);
  assert.deepEqual(parseFeeText('리코더:0, 우쿨렐라:0'), []);
});

test('과정명 안의 쉼표는 자르지 않는다', () => {
  assert.deepEqual(parseFeeText('독서논술(초,중등)1:150000, 비문학독해:100000'), [
    { name: '독서논술(초,중등)1', won: 150000 },
    { name: '비문학독해', won: 100000 },
  ]);
});

test('과목과 학년을 정한다', () => {
  assert.equal(subjectOf('초등수학저학년'), 'math');
  assert.equal(subjectOf('Essay 레벨1'), 'eng');
  assert.equal(subjectOf('피아노초급'), 'music');
  assert.equal(gradeOf('초등수학저학년'), 'ele');
  assert.equal(gradeOf('초등수학(고학년)'), 'ele');
  assert.equal(gradeOf('수학(중)1'), 'mid');
  assert.equal(gradeOf('고등Level1'), 'high');
  assert.equal(gradeOf('피아노(중급)'), null, '중급은 학년이 아니다');
  assert.equal(gradeOf('고급미술'), null);
  assert.equal(gradeOf('영어(초중고)'), null, '여러 학년이 섞이면 모른다');
  assert.equal(gradeOf('중고등미술'), null);
  assert.equal(gradeOf('영어초'), 'ele');
});

test('특강·방학·범위 밖 금액은 시세에서 뺀다', () => {
  const items = classifyFees('중등수학:300000, 방학특강:880000, 수학13:10000, 수학14:15, 진학상담7:3150000', '');
  assert.deepEqual(items.map((i) => i.won), [300000, 10000]);
});

test('항목 이름에 과목이 없으면 교습과정 이름, 그다음 분야를 쓴다', () => {
  assert.equal(classifyFees('초등A:180000', '수학')[0].subject, 'math');
  assert.equal(classifyFees('초급1:80000', null, 'art')[0].subject, 'art');
  assert.equal(classifyFees('초급1:80000', null).length, 0);
});

// ---------- 완료 기준 2·4: 시세와 내 위치 ----------

const SIX = [200000, 250000, 300000, 310000, 400000, 600000];

test('학원 6곳이면 중간값 30.5만 원과 가운데 절반 구간', () => {
  const academies = SIX.map((won, i) => academy(String(i), { p: `중등수학:${won}` }));
  const { stats, count } = marketStats(academies, 'math', 'mid');
  assert.equal(count, 6);
  assert.ok(stats);
  assert.equal(stats.median, 305000);
  assert.equal(formatWon(stats.median), '30.5만 원');
  assert.equal(stats.q1, 262500);
  assert.equal(stats.q3, 377500);
  assert.equal(stats.n, 6);
});

test('학원 4곳이면 시세를 내지 않는다', () => {
  const academies = SIX.slice(0, 4).map((won, i) => academy(String(i), { p: `중등수학:${won}` }));
  assert.equal(marketStats(academies, 'math', 'mid').stats, null);
  assert.equal(priceStats([1, 2, 3, 4]), null);
});

test('내 학원비 35만 원은 6곳 중 아래에서 약 67%', () => {
  assert.equal(percentileOf(SIX, 350000), 67);
  assert.equal(positionWord(67), '높은 편');
  assert.equal(positionWord(50), '가운데쯤');
  assert.equal(percentileOf(SIX, 300000), 42, '같은 값은 절반만 센다');
});

test('한 학원의 여러 금액은 중간값 하나로, 휴원 학원은 빼고', () => {
  const a = academy('1', { p: '수학1:400000, 수학2:600000, 수학3:450000, 고등수학:999000', l: '중등수학' });
  assert.equal(academyPrice(a, 'math', 'mid'), 450000);
  const academies = [...SIX.map((won, i) => academy(String(i), { p: `중등수학:${won}` })), academy('p', { p: '중등수학:900000', h: '20261201' })];
  assert.equal(marketStats(academies, 'math', 'mid').count, 6);
});

// ---------- 완료 기준 5: 소식 ----------

function region(ac: Academy[], over: Partial<RegionFile> = {}): RegionFile {
  return { v: 1, id: 'B10-00000000', s: '서울', name: '강남구', date: '2026-12-07', ac, sc: [], ev: [], evBase: 'diff', ...over };
}

test('지난주와 비교해 새로 생김·쉬기 시작·목록에서 빠짐', () => {
  const prev = region([academy('1'), academy('2'), academy('3')]);
  const now = [academy('1'), academy('2', { h: '20261210' }), academy('4')];
  const { ev, evBase } = buildEvents(prev, now, '2026-12-14');
  assert.equal(evBase, 'diff');
  assert.deepEqual(
    ev.map((e) => [e.t, e.n, e.w]),
    [
      ['new', '4', '2026-12-14'],
      ['pause', '2', '2026-12-14'],
      ['gone', '3', '2026-12-14'],
    ],
  );
});

test('지난 소식은 8주 남기고, 같은 날 다시 돌려도 겹치지 않는다', () => {
  const prev = region([academy('1')], {
    ev: [
      { w: '2026-12-07', t: 'new', n: '9', m: 'a', d: '' },
      { w: '2026-10-01', t: 'new', n: '8', m: 'b', d: '' },
      { w: '2026-12-14', t: 'gone', n: '7', m: 'c', d: '' },
    ],
  });
  const { ev } = buildEvents(prev, [academy('1')], '2026-12-14');
  assert.deepEqual(ev.map((e) => e.n), ['9']);
});

test('지난 파일이 없으면 최근 90일 개원을 소식으로', () => {
  const now = [academy('1', { e: '20261201' }), academy('2', { e: '20260801' }), academy('3', { e: '20261115' })];
  const { ev, evBase } = buildEvents(null, now, '2026-12-14');
  assert.equal(evBase, 'estbl');
  assert.deepEqual(ev.map((e) => [e.n, e.w]), [
    ['1', '2026-12-01'],
    ['3', '2026-11-15'],
  ]);
});

test('첫 비교 때는 최근 개원 소식을 버린다', () => {
  const prev = region([academy('1')], { evBase: 'estbl', ev: [{ w: '2026-12-01', t: 'new', n: '1', m: 'x', d: '' }] });
  assert.deepEqual(buildEvents(prev, [academy('1')], '2026-12-14').ev, []);
});

test('학원 수가 10% 넘게 줄면 받기 오류로 본다', () => {
  assert.equal(looksBroken(1000, 850), true);
  assert.equal(looksBroken(1000, 950), false);
  assert.equal(looksBroken(10, 0), false);
});

// ---------- 나이스 응답 바꾸기 ----------

test('상세 주소에서 동을 뽑는다', () => {
  assert.equal(extractDong(', 3층 301호 (개포동, 삼성빌딩)'), '개포동');
  assert.equal(extractDong('(대치동) 2층 217호'), '대치동');
  assert.equal(extractDong(', 1층 (압량읍)'), '압량읍');
  assert.equal(extractDong('508호'), '');
  assert.equal(extractDong(', 1층 (우측)'), '');
  assert.equal(extractDong('(종로1가, 어딘가)'), '종로1가');
});

test('전화번호는 비었거나 0000이면 버린다', () => {
  assert.equal(cleanPhone('02-0000-0000'), '');
  assert.equal(cleanPhone('000-000-0000'), '');
  assert.equal(cleanPhone('null'), '');
  assert.equal(cleanPhone('02-558-6799'), '02-558-6799');
  assert.equal(cleanPhone('010-5435-5177'), '010-5435-5177');
});

test('휴원은 시작일 이후 끝날짜까지, 끝날짜가 비면 1년 안만', () => {
  assert.equal(pausedSince('20261201', '20270101', '20261214'), '20261201');
  assert.equal(pausedSince('20221017', '20221030', '20261214'), '');
  assert.equal(pausedSince('20260618', '        ', '20261214'), '20260618');
  assert.equal(pausedSince('20100501', '        ', '20261214'), '');
  assert.equal(pausedSince('        ', '99991231', '20261214'), '');
  assert.equal(pausedSince('20270101', '20270201', '20261214'), '');
});

test('나이스 학원 한 줄을 바꾼다', () => {
  const row = {
    ACA_ASNUM: '3000040501',
    ACA_NM: '301아카데미영어교습소',
    ACA_INSTI_SC_NM: '교습소',
    REALM_SC_NM: '입시.검정 및 보습',
    LE_CRSE_NM: '보습',
    LE_CRSE_LIST_NM: '문법 영어',
    PSNBY_THCC_CNTNT: '문법 영어:268000',
    TOFOR_SMTOT: 24,
    ESTBL_YMD: '20211228',
    REG_STTUS_NM: '개원',
    CAA_BEGIN_YMD: '        ',
    CAA_END_YMD: '99991231',
    FA_RDNMA: '서울특별시 강남구 개포로82길 7',
    FA_RDNDA: ', 3층 301호 (개포동, 삼성빌딩)',
    FA_TELNO: '02-0000-0000',
  };
  const shaped = shapeAcademy(row, '20261214');
  assert.ok(shaped);
  assert.equal(shaped.k, 1);
  assert.equal(shaped.d, '개포동');
  assert.equal(shaped.t, '');
  assert.equal(shaped.h, '');
  assert.equal(shaped.q, 24);
  assert.equal(shaped.a, '서울특별시 강남구 개포로82길 7 3층 301호 (개포동, 삼성빌딩)');
  assert.equal(shapeAcademy({ ...row, REG_STTUS_NM: '폐원' }, '20261214'), null);
});

test('학교는 초·중·고만, 가칭은 뺀다', () => {
  assert.deepEqual(shapeSchool({ SD_SCHUL_CODE: '7130106', SCHUL_NM: '가락중학교', SCHUL_KND_SC_NM: '중학교', ORG_RDNDA: '(송파동,가락중학교)' }), {
    i: '7130106',
    m: '가락중학교',
    g: 'm',
    d: '송파동',
  });
  assert.equal(shapeSchool({ SD_SCHUL_CODE: '1', SCHUL_NM: '어느특수학교', SCHUL_KND_SC_NM: '특수학교' }), null);
  assert.equal(shapeSchool({ SD_SCHUL_CODE: '2', SCHUL_NM: '(가칭)서울산빛초등학교', SCHUL_KND_SC_NM: '초등학교' }), null);
});

test('학교 주소로 시군구를 찾는다', () => {
  assert.equal(zoneOfAddress('서울특별시 송파구 송이로 42', ['강남구', '송파구']), '송파구');
  assert.equal(zoneOfAddress('경기도 수원시 장안구 어딘가', ['수원시', '군포시']), '수원시');
  assert.equal(zoneOfAddress('세종특별자치시 어딘가', ['세종시']), '세종시');
  assert.equal(zoneOfAddress('서울특별시 마포구 어딘가', ['강남구', '송파구']), null);
  assert.equal(zoneOfAddress('충청북도 청주시 상당구 어딘가', ['청주시', '상당구', '흥덕구']), '상당구');
});



test('동네 파일은 형식을 검사하고 틀린 학원은 뺀다', () => {
  assert.equal(parseRegionFile({ v: 2 }), null);
  const file = parseRegionFile({ v: 1, id: 'B10-1a2b3c4d', s: '서울', name: '강남구', date: '2026-12-14', ac: [academy('1'), { n: '' }, { ...academy('2'), y: 99, x: 127 }], sc: [], ev: [], evBase: 'diff' });
  assert.ok(file);
  assert.equal(file.ac.length, 2);
  assert.equal(file.ac[1].y, undefined, '범위 밖 좌표는 버린다');
  assert.equal(parseIndexFile({ v: 1, date: '2026-12-14', regions: [] }), null);
  assert.equal(parseIndexFile({ v: 1, date: '2026-12-14', regions: [{ i: 'B10-1a2b3c4d', s: '서울', n: '강남구', a: 3447 }] })?.regions.length, 1);
});
