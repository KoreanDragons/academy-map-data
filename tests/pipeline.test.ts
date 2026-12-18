import assert from 'node:assert/strict';
import { test } from 'node:test';

// 데이터 계산(교습비 쪼개기·시세·소식·나이스 응답 바꾸기). SDK를 쓰지 않아 데이터 저장소에서도 그대로 돈다.
import { classifyFees, gradeOf, parseFeeText, subjectOf } from '../src/lib/fee.ts';
import { academyPrice, formatWon, marketStats } from '../src/lib/market.ts';
import { parseDailyFile, parseIndexFile, parseRegionFile } from '../src/lib/region.ts';
import type { Academy, RegionFile } from '../src/lib/region.ts';
import {
  gradePeriods,
  offRanges,
  timetableService,
  timetableWindow,
  buildEvents,
  calendarRanges,
  cleanDishes,
  cleanPhone,
  extractDong,
  isRecentDisclosure,
  looksBroken,
  mealDays,
  mealWindow,
  parseSggTable,
  pausedSince,
  shapeAcademy,
  shapeKinder,
  shapeSchool,
  zoneOfAddress,
} from '../src/lib/shape.ts';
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

test('첫 비교 때 달라진 곳이 있으면 최근 개원 소식을 버린다', () => {
  const prev = region([academy('1')], { evBase: 'estbl', ev: [{ w: '2026-12-01', t: 'new', n: '1', m: 'x', d: '' }] });
  const { ev, evBase } = buildEvents(prev, [academy('1'), academy('2')], '2026-12-14');
  assert.equal(evBase, 'diff');
  assert.deepEqual(ev.map((e) => [e.t, e.n]), [['new', '2']]);
});

test('8주 동안 달라진 곳이 없으면 0건 대신 최근 개원을 보여 준다', () => {
  const now = [academy('1', { e: '20261201' }), academy('2', { e: '20250101' })];
  const prev = region(now, { evBase: 'estbl' });
  const { ev, evBase } = buildEvents(prev, now, '2026-12-18');
  assert.equal(evBase, 'estbl');
  assert.deepEqual(ev.map((e) => [e.n, e.w]), [['1', '2026-12-01']]);
  // 지난 비교 소식이 8주 넘게 지나 모두 사라져도 같다
  const old = region(now, { evBase: 'diff', ev: [{ w: '2026-09-01', t: 'gone', n: '9', m: 'z', d: '' }] });
  assert.equal(buildEvents(old, now, '2026-12-18').evBase, 'estbl');
});

test('같은 날 다시 돌려도 그날 찾은 소식이 지워지지 않는다', () => {
  const prev = region([academy('1'), academy('4')], {
    date: '2026-12-14',
    ev: [
      { w: '2026-12-14', t: 'new', n: '4', m: '학원4', d: '' },
      { w: '2026-12-07', t: 'gone', n: '9', m: 'a', d: '' },
    ],
  });
  const { ev, evBase } = buildEvents(prev, [academy('1'), academy('4'), academy('5')], '2026-12-14');
  assert.equal(evBase, 'diff');
  assert.deepEqual(ev.map((e) => [e.t, e.n, e.w]), [
    ['new', '4', '2026-12-14'],
    ['new', '5', '2026-12-14'],
    ['gone', '9', '2026-12-07'],
  ]);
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

test('상세 주소의 건물 이름·방향은 동으로 읽지 않는다', () => {
  // 실제 나이스 주소에서 동 목록에 "정면", "상가동", "청실상가동"이 생겼던 것들
  assert.equal(extractDong('2층 일부(정면)(대치동)'), '대치동');
  assert.equal(extractDong('310호(상가동) (봉천동, 벽산블루밍아파트)'), '봉천동');
  assert.equal(extractDong('203-가호 (청실상가동, 대치동)'), '대치동');
  assert.equal(extractDong('상가1동 2층 1209호 (행당동, 서울숲리버뷰자이(상가1동))'), '행당동');
  assert.equal(extractDong('1필지 2층 1호, 5호 (시흥동, 한영상가(나동))'), '시흥동');
  assert.equal(extractDong('108호(호반써밋판교밸리 226동) (고등동, 호반써밋 판교밸리)'), '고등동');
  assert.equal(extractDong('2층(구, 나리미술학원자리) (석전동, 나리미술학원)'), '석전동');
  assert.equal(extractDong('윤중상가 302호(기지리 101-3) (신북면)'), '신북면');
  assert.equal(extractDong('2층 일부(정면)(노고산동 40-41)'), '노고산동');
  assert.equal(extractDong('현대상가 112동(에이동) 204호'), '');
  // 괄호 짝이 안 맞아도 찾는다
  assert.equal(extractDong('2층일부(201호 (우동)'), '우동');
  assert.equal(extractDong('201호 일부((가(,(나)일부)(창천동)'), '창천동');
  // 시골 주소의 리, 숫자가 붙은 가
  assert.equal(extractDong('(하귀1리)'), '하귀1리');
  assert.equal(extractDong('(성수동1가,경동목욕탕(경동빌딩))'), '성수동1가');
});

test('전화번호는 비었거나 0000이면 버린다', () => {
  assert.equal(cleanPhone('02-0000-0000'), '');
  assert.equal(cleanPhone('000-000-0000'), '');
  assert.equal(cleanPhone('null'), '');
  assert.equal(cleanPhone('02-000-0000'), '', '국번 뒤가 모두 0인 가짜 번호');
  assert.equal(cleanPhone('020-000-0000'), '');
  assert.equal(cleanPhone('02-700-0000'), '02-700-0000');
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

// ---------- v2: 학교·유치원 ----------

test('학교 줄에 주소·전화·설립·공학을 담는다', () => {
  const school = shapeSchool({
    SCHUL_KND_SC_NM: '고등학교',
    SD_SCHUL_CODE: '7010057',
    SCHUL_NM: '가락고등학교',
    ORG_RDNMA: '서울특별시 송파구 송이로 42',
    ORG_RDNDA: '(송파동,가락고등학교)',
    ORG_TELNO: '02-416-4658',
    FOND_SC_NM: '공립',
    COEDU_SC_NM: '남여공학',
  });
  assert.deepEqual(school, { i: '7010057', m: '가락고등학교', g: 'h', d: '송파동', a: '서울특별시 송파구 송이로 42', t: '02-416-4658', f: '공립', c: '남녀공학' });
});

test('유치원알리미 줄을 유치원으로 바꾼다', () => {
  const basic = {
    kindercode: 'abc-1',
    kindername: '호수유치원',
    establish: '사립(사인)',
    addr: '대구광역시 동구 팔공로68길 4-5',
    telno: '053-981-6666',
    opertime: '07시00분~19시00분',
    odate: '20130301',
    clcnt3: '0', clcnt4: '0', clcnt5: '1', mixclcnt: '7', shclcnt: '0',
    ppcnt3: '0', ppcnt4: '0', ppcnt5: '21', mixppcnt: '142', shppcnt: '0',
    prmstfcnt: '194',
    pbnttmng: '20262',
    lttdcdnt: '35.9295412712099',
    lngtcdnt: '128.642886058257',
  };
  const kinder = shapeKinder(basic, { bus: { vhcl_oprn_yn: 'Y', opra_vhcnt: '3' }, meal: { mlsr_oprn_way_tp_cd: '직영' }, after: { inor_clcnt: '1', pm_rrgn_clcnt: '4' } });
  assert.deepEqual(kinder, {
    i: 'abc-1', m: '호수유치원', f: '사립(사인)', a: '대구광역시 동구 팔공로68길 4-5', t: '053-981-6666', o: '07시00분~19시00분', e: '20130301',
    c: [0, 0, 1, 7, 0], p: [0, 0, 21, 142, 0], q: 194, b: 3, l: '직영', k: 5, w: '20262', y: 35.92954, x: 128.64289,
  });
  const bare = shapeKinder({ ...basic, telno: '000-000-0000', lttdcdnt: '', lngtcdnt: '' });
  assert.equal(bare?.t, '');
  assert.equal(bare?.b, -1);
  assert.equal(bare?.k, -1);
  assert.equal(bare?.y, undefined);
  assert.equal(shapeKinder({ kindername: '이름만' }), null);
});

test('1년 넘게 묵은 공시는 뺀다', () => {
  assert.equal(isRecentDisclosure('20262', '20262'), true);
  assert.equal(isRecentDisclosure('20252', '20262'), true);
  assert.equal(isRecentDisclosure('20251', '20262'), false);
  assert.equal(isRecentDisclosure('', '20262'), false);
});

test('시도시군구 코드표를 읽는다', () => {
  const html = '<table><tr><td> 서울특별시 </td><td>11</td><td>강남구</td><td>11680</td></tr><tr><td>전북특별자치도</td><td>52</td><td>전주시</td><td>52110</td></tr><tr><td>모름</td><td>99</td><td>x</td><td>99999</td></tr></table>';
  assert.deepEqual(parseSggTable(html), [
    { sido: '서울', sidoCode: '11', sgg: '강남구', sggCode: '11680' },
    { sido: '전북', sidoCode: '52', sgg: '전주시', sggCode: '52110' },
  ]);
});

test('급식 메뉴에서 알레르기 번호와 행사 표시를 뺀다', () => {
  assert.deepEqual(cleanDishes('[12월생일자의날] 칼슘강화찹쌀밥 <br/>굴미역국 (5.6.18)<br/>배추김치 (9)<br/>황금향 [가람-뽑기이벤트] '), ['칼슘강화찹쌀밥', '굴미역국', '배추김치', '황금향']);
  assert.deepEqual(cleanDishes('현미밥<br/>된장국5.6.13.<br/>진미채볶음.  <br/>'), ['현미밥', '된장국', '진미채볶음']);
  assert.deepEqual(
    mealDays([
      { MLSV_YMD: '20261216', MMEAL_SC_NM: '중식', DDISH_NM: '밥<br/>국 (5)' },
      { MLSV_YMD: '20261215', MMEAL_SC_NM: '석식', DDISH_NM: '저녁' },
      { MLSV_YMD: '20261215', MMEAL_SC_NM: '중식', DDISH_NM: '카레' },
    ]),
    [
      ['20261215', ['카레']],
      ['20261216', ['밥', '국']],
    ],
  );
});

test('급식 기간은 이번 주 월요일부터 다음 주 금요일까지', () => {
  assert.deepEqual(mealWindow('2026-12-14'), ['20261214', '20261225']); // 월요일
  assert.deepEqual(mealWindow('2026-12-17'), ['20261214', '20261225']); // 목요일
  assert.deepEqual(mealWindow('2026-12-20'), ['20261214', '20261225']); // 일요일
});

test('학사일정: 토요휴업일·공휴일을 빼고 방학은 한 줄로', () => {
  const rows = [
    { AA_YMD: '20261217', EVENT_NM: '기말고사(1,2)', SBTR_DD_SC_NM: '해당없음' },
    { AA_YMD: '20261219', EVENT_NM: '토요휴업일', SBTR_DD_SC_NM: '휴업일' },
    { AA_YMD: '20261225', EVENT_NM: '성탄절', SBTR_DD_SC_NM: '공휴일' },
    { AA_YMD: '20261231', EVENT_NM: '방학식', SBTR_DD_SC_NM: '해당없음' },
    { AA_YMD: '20270101', EVENT_NM: '겨울방학', SBTR_DD_SC_NM: '휴업일' },
    { AA_YMD: '20270102', EVENT_NM: '겨울방학', SBTR_DD_SC_NM: '휴업일' },
    { AA_YMD: '20270105', EVENT_NM: '겨울방학', SBTR_DD_SC_NM: '휴업일' },
    { AA_YMD: '20261218', EVENT_NM: '기말고사(1,2)', SBTR_DD_SC_NM: '해당없음' },
  ];
  assert.deepEqual(calendarRanges(rows), [
    ['20261217', '20261218', '기말고사(1,2)'],
    ['20261231', '20261231', '방학식'],
    ['20270101', '20270105', '겨울방학'],
  ]);
});

test('동네 파일의 유치원과 급식 파일을 읽는다', () => {
  const file = parseRegionFile({
    v: 1, id: 'B10-1a2b3c4d', s: '서울', name: '강남구', date: '2026-12-14', ac: [], sc: [{ i: '1', m: '가학교', g: 'e', d: '', a: '주소', t: '02-111-2222' }], ev: [], evBase: 'diff',
    kg: [{ i: 'k1', m: '가유치원', f: '공립(병설)', c: [1, 1, 1, 0, 0], p: [10, 12, 'x'], q: 60, b: 0, k: 2, w: '20262' }, { m: '코드 없음' }],
  });
  assert.equal(file?.kg.length, 1);
  assert.deepEqual(file?.kg[0].p, [10, 12, 0, 0, 0]);
  assert.equal(file?.sc[0].a, '주소');
  const old = parseRegionFile({ v: 1, id: 'B10-1a2b3c4d', s: '서울', name: '강남구', date: '2026-12-14', ac: [], sc: [], ev: [], evBase: 'diff' });
  assert.deepEqual(old?.kg, []);

  const daily = parseDailyFile({
    v: 1, id: 'B10-1a2b3c4d', date: '2026-12-14',
    meal: { '7010057': [['20261215', ['밥', '국']], ['bad', ['x']], ['20261216', []]] },
    cal: { '7010057': [['20261217', '20261218', '기말고사'], ['20261219', '20261219', '']] },
    tt: { '7010057': [[5, 6, 4, 6, 5]], bad1: [[5, 6, 4]], bad2: [[5, 6, 4, 6, 11]] },
  });
  assert.deepEqual(daily?.tt, { '7010057': [[5, 6, 4, 6, 5]] });
  assert.deepEqual(daily?.off, {});
  assert.deepEqual(daily?.meal['7010057'], [['20261215', ['밥', '국']]]);
  assert.deepEqual(daily?.cal['7010057'], [['20261217', '20261218', '기말고사']]);
  assert.equal(parseDailyFile({ v: 2 }), null);
});

test('학교 시간표: 요일마다 가장 흔한 마지막 교시, 시험 날은 밀려난다', () => {
  // 2026-12-07(월) ~ 12-11(금), 12-14(월) ~ 12-16(수). 1학년만 12-14 시험(3교시)
  const rows: Record<string, unknown>[] = [];
  const day = (ymd: string, grade: number, last: number) => {
    for (let p = 1; p <= last; p += 1) rows.push({ GRADE: String(grade), ALL_TI_YMD: ymd, PERIO: String(p) });
  };
  for (const g of [1, 2]) {
    day('20261207', g, 5);
    day('20261208', g, 6);
    day('20261209', g, 4);
    day('20261210', g, 6);
    day('20261211', g, 5);
    day('20261215', g, 6);
    day('20261216', g, 4);
  }
  day('20261214', 1, 3);
  day('20261214', 2, 5);
  day('20261212', 1, 8); // 토요일은 보지 않는다
  rows.push({ GRADE: '1', ALL_TI_YMD: 'bad', PERIO: '9' });
  // 월요일 1학년: 5, 3 → 같은 수면 큰 값
  assert.deepEqual(gradePeriods(rows), [
    [5, 6, 4, 6, 5],
    [5, 6, 4, 6, 5],
  ]);
  assert.equal(gradePeriods([]), null);
  // 3학년만 있으면 1·2학년은 0으로 채운다
  assert.deepEqual(gradePeriods([{ GRADE: '3', ALL_TI_YMD: '20261209', PERIO: '6' }]), [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 6, 0, 0],
  ]);
  assert.deepEqual(timetableWindow('2026-12-21'), ['20261121', '20261220']);
  assert.equal(timetableService('m'), 'misTimetable');
});

test('학교 쉬는 날: 휴업일·공휴일만, 토요휴업일은 빼고 이어진 방학은 한 줄로', () => {
  const row = (ymd: string, name: string, kind: string) => ({ AA_YMD: ymd, EVENT_NM: name, SBTR_DD_SC_NM: kind });
  const rows = [
    row('20261225', '성탄절', '공휴일'),
    row('20261226', '토요휴업일', '휴업일'),
    row('20261221', '수학주간', '해당없음'),
    row('20270104', '겨울방학', '휴업일'),
    row('20270105', '겨울방학', '휴업일'),
    row('20270108', '겨울방학', '휴업일'),
    row('20270111', '겨울방학', '휴업일'),
    row('20270101', '신정', '공휴일'),
  ];
  assert.deepEqual(offRanges(rows), [
    ['20261225', '20261225', '성탄절'],
    ['20270101', '20270101', '신정'],
    ['20270104', '20270111', '겨울방학'],
  ]);
});
