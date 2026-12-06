# Map-It — 설문 도구 설계 근거 (SUS + Raw NASA-TLX)

> 3주차 교수님 피드백: "임의 문항만 늘리면 표준화가 어려우므로, 사용성 테스트는
> SUS·NASA-TLX 같은 검증된 설문(뼈대)을 기반으로 문항을 수정해 쓰고,
> 연구/IRB/디자인 페이퍼에서도 그 근거를 명확히 제시하라." 이 문서는 그
> 근거(출처·원문·번역·채점법)를 한곳에 정리한 방법론 문서임. 운영
> 매뉴얼(누가 언제 어떤 문항을 받는지)은 비공개 운영 문서 `docs/FIELD_SURVEY.md`(v6부터는
> 단일 경로 — 방문자 전원이 `/survey`에서 SUS+Raw TLX+코멘트를 받고, 심화
> 질문은 개인적으로 아는 최대 5명에게만 별도로 보냄).

---

## 1. 왜 이 두 도구인가

| 도구 | 측정 대상 | 이번 카포전 검증에 맞는 이유 |
| --- | --- | --- |
| **SUS** (System Usability Scale) | 시스템 전반에 대한 주관적 사용성 인식 | 10문항·약 2분, 도메인 무관하게 가장 널리 쓰이는 사실상 업계 표준(Brooke, 1996). 68점을 평균으로 보는 공개 벤치마크가 있어 "우리 점수가 평균보다 나은가"를 바로 비교할 수 있음 |
| **Raw NASA-TLX** | Map-It으로 뭔가를 찾아보는(또는 둘러보는) 과정에서 느낀 주관적 작업 부하 | 원판 NASA-TLX의 15쌍 페어와이즈 가중치 비교 절차는 익명 방문자 대상 짧은 설문엔 과함. Hart(2006)가 제시한 비가중 평균 버전(Raw TLX/RTLX)은 원판과 상관이 높다고 보고되고, 실무에서 널리 쓰임(MeasuringU, 2019) |

SUS와 Raw TLX는 층위가 다름 — SUS는 "이 서비스 전반이 쓸만한가", Raw TLX는
"그 사용 경험이 실제로 힘들었는가". `/survey`의 자유 코멘트란은 두 점수가
왜 그렇게 나왔는지 짧게라도 "이유"를 남겨주는 역할.

**v6 한계 명시(중요):** 원판 TLX·Raw TLX는 원래 "하나의 정의된 과제"를
전제로 함(예: 비행 시뮬레이션 중 특정 조작). v5까지는 지인에게 "지금 진행
중인 경기 하나 찾기"라는 과제를 명시적으로 부여해서 이 전제를 지켰음. v6에서
전원 익명 방문자 단일 경로로 통합하면서 과제를 지정해줄 수 없게 됐고, 대신
문항 앞에 "방금 뭔가 찾아본 경험 또는 그냥 둘러본 경험 중 해당하는 걸
떠올리며 답해달라"는 안내로 완화함. 이건 엄밀한 단일 과제 전제에서 벗어난
적용이라는 점을 보고서에 한계로 명시할 것 — 그래도 문항·척도·채점 자체는
원문 그대로 유지했으므로 도구 자체의 타당성 문제는 아니고, 적용 방식의
완화(adaptation)임.

---

## 2. SUS — System Usability Scale (Brooke, 1996)

**출처:** Brooke, J. (1996). *SUS: A "quick and dirty" usability scale.*
Usability Evaluation in Industry, Taylor & Francis. 원문(AHRQ 재게재 PDF):
[digital.ahrq.gov](https://digital.ahrq.gov/sites/default/files/docs/survey/systemusabilityscale%2528sus%2529_comp%255B1%255D.pdf) ·
개요: [MeasuringU](https://measuringu.com/sus/)

10문항, 5점 리커트(1=전혀 동의하지 않음 ~ 5=매우 동의함). **홀수 문항은
긍정형, 짝수 문항은 부정형으로 교대 배치하는 게 원 설계**(응답 편향 방지
목적) — 문항 순서·극성을 바꾸면 표준 척도로서의 근거가 깨지므로 그대로
유지할 것.

| # | 원문(Brooke, 1996) | 번역(Map-It 적용) | 극성 |
| --- | --- | --- | --- |
| 1 | I think that I would like to use this system frequently | Map-It을 앞으로도 자주 사용하고 싶다. | 긍정 |
| 2 | I found the system unnecessarily complex | Map-It이 불필요하게 복잡하다고 느꼈다. | 부정 |
| 3 | I thought the system was easy to use | Map-It은 사용하기 쉬웠다. | 긍정 |
| 4 | I think that I would need the support of a technical person to be able to use this system | Map-It을 사용하려면 기술적인 도움이 필요할 것 같다. | 부정 |
| 5 | I found the various functions in this system were well integrated | Map-It의 여러 기능들이 잘 통합되어 있다고 느꼈다. | 긍정 |
| 6 | I thought there was too much inconsistency in this system | Map-It 안에서 일관성이 없다고 느낀 부분이 많았다. | 부정 |
| 7 | I would imagine that most people would learn to use this system very quickly | 대부분의 사람들이 Map-It 사용법을 금방 배울 수 있을 것 같다. | 긍정 |
| 8 | I found the system very cumbersome to use | Map-It을 사용하는 게 번거롭게 느껴졌다. | 부정 |
| 9 | I felt very confident using the system | Map-It을 사용하면서 자신 있게 이용할 수 있었다. | 긍정 |
| 10 | I needed to learn a lot of things before I could get going with this system | Map-It을 사용하기 전에 알아야 할 것들이 많았다. | 부정 |

번역 방법: 원문의 "the system"을 "Map-It"으로 대체한 것 외에는 직역이며,
문항 극성·순서를 그대로 유지함. 역번역(back-translation)을 거친 공인
한국어 표준판은 아니라는 점을 보고서·IRB 문서에 명시할 것 — 다만 채점
타당성에 영향을 주는 것은 극성 보존이고, 그 부분은 원문과 동일함.

**채점:** 홀수 문항 = (응답값 − 1), 짝수 문항 = (5 − 응답값). 10개 항목의
합(0~40)에 ×2.5 → 0~100점. 개별 문항 점수는 그 자체로 의미가 없고, 합산
점수만 해석함. **50점이 중간, 68점이 통상 인용되는 평균 벤치마크**(SUS
문헌 기준) — 68점 이상이면 평균 이상, 80점대 이상이면 상위권으로 보는 게
관행임.

**수집 경로:** `/survey` 페이지, 방문자 전원 공통(`FIELD_SURVEY.md` v6
§2). 배포·확인 완료.

---

## 3. Raw NASA-TLX (비가중 NASA Task Load Index)

**출처:** Hart, S. G., & Staveland, L. E. (1988). *Development of NASA-TLX
(Task Load Index): Results of empirical and theoretical research.* In
Human Mental Workload, North-Holland. 원판 매뉴얼(NASA 공식):
[NASA-TLX v1.0, Ames Research Center](https://ntrs.nasa.gov/api/citations/20000021488/downloads/20000021488.pdf) ·
공식 소개: [nasa.gov](https://www.nasa.gov/human-systems-integration-division/nasa-task-load-index-tlx/) ·
비가중(Raw TLX) 근거: Hart, S. G. (2006). *NASA-Task Load Index (NASA-TLX);
20 years later.* Proceedings of HFES 50th Annual Meeting — 원판은 6개
하위척도 응답에 15쌍 페어와이즈 비교로 얻은 가중치를 곱해서 합산하지만,
실무에서는 이 가중치 단계를 생략하고 6개 값을 **단순 평균**하는 Raw
TLX(RTLX)가 널리 쓰임(원판과 상관 높다는 보고, 소요시간이 짧음 —
[MeasuringU 요약](https://measuringu.com/nasa-tlx/)).

| 하위척도 | 원문 정의(NASA-TLX 매뉴얼) | 번역(Map-It 적용) | 척도 |
| --- | --- | --- | --- |
| **정신적 요구도**(Mental Demand) | How much mental and perceptual activity was required (e.g., thinking, deciding, calculating, remembering, looking, searching, etc.)? | 생각하고 찾아야 할 게 얼마나 많았나요? | 낮음↔높음 |
| **신체적 요구도**(Physical Demand) | How much physical activity was required (e.g., pushing, pulling, turning, controlling, activating, etc.)? | 스크롤·탭 같은 조작이 얼마나 필요했나요? | 낮음↔높음 |
| **시간적 압박감**(Temporal Demand) | How much time pressure did you feel due to the rate or pace at which the task or task elements occurred? | 시간에 쫓기는 느낌이 있었나요? | 낮음↔높음 |
| **수행 성과**(Performance) | How successful were you in accomplishing what you were asked to do? | 원하는 걸 찾는 데 얼마나 성공적이었나요? | **매우 실패↔매우 성공** (방향 반대, 아래 채점 주의 참고 — 화면 표시는 "높을수록 성공"이지만 서버에서 뒤집어 합산함) |
| **노력**(Effort) | How hard did you have to work to accomplish your level of performance? | 그만큼 하려고 얼마나 애써야 했나요? | 낮음↔높음 |
| **좌절감**(Frustration) | How insecure, discouraged, irritated, stressed and annoyed versus secure, gratified, content, relaxed and complacent did you feel? | 답답하거나 짜증났나요, 편안했나요? | 낮음↔높음 |

**응답 척도:** 원판은 21칸 그래픽 라인(0~100, 5점 단위)이지만, 설문 폼엔
과함. 0(전혀 아님)~100(매우 그러함) 사이 숫자로 대략 답하게 함 — 원판의
0~100 스케일은 그대로 유지해서 문헌 값과 비교 가능하게 함.

**과제 전제 완화(v6):** 익명 방문자 전원에게 적용하면서, 문항 앞에 "방금
특정 경기·부스를 찾아본 경험이 있다면 그 경험을, 없다면 지도를 둘러본
전반적 경험을 기준으로 답해달라"는 안내를 넣음. 엄밀한 단일 과제 전제에서
벗어난 적용이므로 보고서에 한계로 명시(§1 참고).

**채점 시 주의(Performance 역방향):** 6개 항목 중 Performance만 화면
표시가 다른 5개와 반대 방향임 — 다른 5개는 슬라이더 값이 높을수록
"부담이 크다"는 뜻인데, Performance는 값이 높을수록 "성공적이었다"는
뜻이라 그대로 두면 방향이 어긋남. 그래서 저장·집계 시 Performance 값만
(100 − 응답값)으로 뒤집어서 "실패에 가까울수록 값이 커지는" 방향으로
바꾼 뒤 나머지 5개와 함께 6개 평균을 냄(구현 완료 — `SurveyPage.jsx`는
원점수 그대로 전송하고, 뒤집기는 서버에서 처리).

**수집 경로:** **구현·배포 완료(2026-09-17).** `/survey` 페이지에 SUS
10문항 뒤로 6문항이 슬라이더(0~100)로 붙어 있음(`frontend/src/components/SurveyPage.jsx`).
소속 선택 문항도 같이 구현됨.

---

## 3-1. 참가자 화면에 보여주는 고지 범위 (2026-09-17 결정)

`/survey` 인트로 문구는 "Map-It이 뭔지 한 줄 + 익명 처리 + 소요 시간"만
담고, 연구자 신원(정인지, 소속 학과)이나 장기 목적("다른 캠퍼스로
일반화하는 게 최종 목표") 같은 내용은 **의도적으로 넣지 않음** — 사이트
배너·에브리타임을 통해 캐주얼하게 들어오는 방문자에게 격식 있는 연구
서문을 붙이면 이탈이 늘고, 무엇보다 저 두 가지는 응답자 본인의 데이터가
어떻게 쓰이는지와 무관한 정보라 동의의 실질에 영향을 주지 않음(응답이
익명이고 PII를 안 받는다는 점만 명확하면 충분).

동의 유효성에 실제로 필요한 최소 요건(무엇인지, 왜 물어보는지, 데이터가
익명 처리되는지)은 지금 인트로 문구로 이미 충족됨. 연구자 신원·장기
비전처럼 논문·IRB에 쓸 전체 맥락은 참가자 화면이 아니라 **이 문서
(`docs/SURVEY_INSTRUMENT.md`)에 기록해서 인용**하는 쪽으로 역할을
나눔 — 참가자 화면은 가볍게, 방법론 문서는 온전하게.

---

## 4. 우리 맥락에서 추가한 문항 (표준 도구 아님)

`/survey`의 소속 선택 1문항과 자유 코멘트란, 그리고 최대 5명에게만
개인적으로 보내는 심화 질문(`FIELD_SURVEY.md` §3)은 검증된 심리측정
도구가 아니라 이번 프로젝트 고유의 형성평가·세그멘테이션용 질문임 —
보고서에서 "표준 척도"와 섞어서 인용하지 않도록 구분할 것.

- **소속 문항** — 응답을 KAIST/POSTECH로 나눠 보기 위한 세그멘테이션용.
  표준 도구 아님.
- **자유 코멘트란** — 형성평가 목적의 개방형 질문. 표준 도구 아님.
- **심화 질문(최대 5명)** — 4월 자체 선행 설문(41명)의 상위 불편사항과
  이번 배포 신규 기능(종목 필터·부스 정보 묶음 방식 등)에 대한 후속
  질문. 표준 도구 아님, 자체 선행 조사·최근 개발 항목 근거.

---

## 5. 요약 — 보고서/IRB에 쓸 한 문장

"사용성은 표준화된 System Usability Scale(Brooke, 1996, 10문항)로, 사용
경험 중 주관적 작업 부하는 NASA-TLX의 비가중 버전인 Raw TLX(Hart &
Staveland, 1988; Hart, 2006, 6개 하위척도)로 측정했으며, 두 도구 모두 원문
문항의 순서·극성·정의를 유지한 채 한국어로 번역해 사용했다. 응답자는
익명 방문자 전원을 대상으로 했으며, 단일 과제를 전제하는 원판 TLX와 달리
'방금의 사용 경험 전반'을 기준으로 답하도록 안내를 완화했다. 여기에
세그멘테이션용 소속 문항과 개방형 코멘트, 소수(≤5명) 대상 후속 심화
질문을 형성평가 목적으로 추가했다."

---

## 6. 출처 정리

- Brooke, J. (1996). SUS: A quick and dirty usability scale. —
  [원문 PDF](https://digital.ahrq.gov/sites/default/files/docs/survey/systemusabilityscale%2528sus%2529_comp%255B1%255D.pdf)
- MeasuringU, *Measuring Usability with the System Usability Scale (SUS)* —
  [measuringu.com/sus](https://measuringu.com/sus/)
- Hart, S. G., & Staveland, L. E. (1988). Development of NASA-TLX. —
  [NASA-TLX v1.0 매뉴얼(NASA 공식)](https://ntrs.nasa.gov/api/citations/20000021488/downloads/20000021488.pdf)
- NASA Human Systems Integration Division, *NASA Task Load Index (TLX)* —
  [nasa.gov 공식 소개](https://www.nasa.gov/human-systems-integration-division/nasa-task-load-index-tlx/)
- Hart, S. G. (2006). NASA-Task Load Index (NASA-TLX); 20 years later. —
  Raw TLX(비가중) 근거, 요약: [MeasuringU, *10 Things to Know about the NASA TLX*](https://measuringu.com/nasa-tlx/)
