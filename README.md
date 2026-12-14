# academy-map-data

교육부 나이스 교육정보 개방포털의 학원교습소정보·학교기본정보를 받아, 시·군·구마다 학원 목록과 등록 교습비 시세를 JSON 파일로 만드는 스크립트다.
매주 월요일 새벽 GitHub Actions 가 돌려 gh-pages 브랜치의 `data/` 에 올린다.

- `data/index.json`: 시·군·구 목록
- `data/r/<id>.json`: 동네 하나의 학원·학교·소식
- `data/m.json`: 시·도 단위 과목·학년별 시세 요약

저장소 비밀값 `OPEN_NEIS_API_KEY` 가 있어야 한다. 출처: 교육부 나이스 교육정보 개방포털.
