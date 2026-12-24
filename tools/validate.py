#!/usr/bin/env python3
"""타로노트 데이터·로컬 엔진 자체 점검 (Python 표준 라이브러리만 사용).

data/cards.js, data/samples.js를 읽어
1) 카드 22장의 필수 필드와 길이
2) 샘플 조합 A/B/C의 스키마 길이
3) 로컬 엔진이 만들 수 있는 모든 3장 조합(22×21×20)의 풀이·꼬리질문 길이/금지 표현
을 검사합니다.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_assigned_js(path, var_name):
    text = path.read_text(encoding="utf-8")
    m = re.search(r"window\." + re.escape(var_name) + r"\s*=\s*", text)
    if not m:
        raise SystemExit(f"{path}: window.{var_name} not found")
    body = text[m.end():].strip()
    if body.endswith(";"):
        body = body[:-1]
    return json.loads(body)


CARDS = load_assigned_js(ROOT / "data/cards.js", "TAROT_CARDS")
SAMPLES = load_assigned_js(ROOT / "data/samples.js", "TAROT_SAMPLES")

SLOTS = ["pattern", "blind_spot", "next_action"]
SLOT_LABELS = {"pattern": "지금 반복되는 패턴", "blind_spot": "놓친 점", "next_action": "다음 행동"}
FORBIDDEN = ["이직하세요", "퇴사하세요", "그만두세요", "반드시", "틀림없이", "운명", "잘 될 거예요"]
PII = [re.compile(r"\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b"), re.compile(r"\b\d{6}[-\s]?[1-4]\d{6}\b"), re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")]

DEEP_LIMITS = dict(headline=(8, 40), pattern=(60, 320), blind_spot=(50, 280), connection_story=(80, 380), watch_out=(20, 220))
FOLLOW_LIMITS = dict(headline=(8, 40), answer=(100, 500), card_echo=(20, 240), next_step=(15, 110), closing_question=(10, 80))
KEYWORDS = ['이직', '퇴사', '회사', '상사', '동료', '야근', '업무', '일', '프로젝트', '면접', '이력서', '연봉', '월급',
            '돈', '지출', '저축', '빚', '대출', '투자', '관계', '연애', '이별', '친구', '가족', '아이', '육아',
            '부모', '형제', '결혼', '공부', '시험', '자격증', '학교', '진로', '건강', '잠', '운동', '스트레스', '불안',
            '결정', '선택', '고민', '집', '이사', '계약', '사업', '창업', '유튜브', '블로그', '콘텐츠', '휴식', '시간', '일정', '약속']


def check_len(errors, where, value, lo, hi):
    if not isinstance(value, str):
        errors.append(f"{where}: not a string")
        return
    n = len(value.strip())
    if n < lo or n > hi:
        errors.append(f"{where}: length {n} not in [{lo},{hi}] :: {value[:40]}...")


def check_content(errors, where, obj):
    text = json.dumps(obj, ensure_ascii=False)
    for word in FORBIDDEN:
        if word in text:
            errors.append(f"{where}: forbidden '{word}'")
    for rx in PII:
        if rx.search(text):
            errors.append(f"{where}: PII pattern")


def validate_deep(errors, where, r):
    for k, (lo, hi) in DEEP_LIMITS.items():
        check_len(errors, f"{where}.{k}", r.get(k), lo, hi)
    na = r.get("next_action") or {}
    check_len(errors, f"{where}.next_action.title", na.get("title"), 15, 90)
    check_len(errors, f"{where}.next_action.card_basis", na.get("card_basis"), 10, 140)
    steps = na.get("steps")
    if not isinstance(steps, list) or not (2 <= len(steps) <= 3):
        errors.append(f"{where}.next_action.steps count")
    else:
        for i, s in enumerate(steps):
            check_len(errors, f"{where}.next_action.steps[{i}]", s, 8, 90)
    fu = r.get("suggested_followups")
    if not isinstance(fu, list) or len(fu) != 3:
        errors.append(f"{where}.suggested_followups count")
    else:
        for i, s in enumerate(fu):
            check_len(errors, f"{where}.suggested_followups[{i}]", s, 8, 40)
    check_content(errors, where, r)


def validate_followup(errors, where, r):
    for k, (lo, hi) in FOLLOW_LIMITS.items():
        check_len(errors, f"{where}.{k}", r.get(k), lo, hi)
    check_content(errors, where, r)


def pick_keyword(text):
    q = text or ""
    found = sorted(((q.index(k), k) for k in KEYWORDS if k in q), key=lambda x: x[0])
    return found[0][1] if found else ""


def local_deep(c1, c2, c3, question):
    kw = pick_keyword(question)
    kw_lead = f"질문에 적어 주신 ‘{kw}’라는 말을 {c1['pname']}의 {c1['motif']}에 비춰 보면 이래요. " if kw else ""
    pattern = kw_lead + c1["pattern"]
    if len(pattern) > 320:
        pattern = c1["pattern"]
    story = (f"{c1['pname']}의 {c1['motif']}에서 {c2['pname']}의 {c2['motif']}로, 다시 {c3['pname']}의 {c3['motif']}로 이어지는 흐름은, "
             f"지금 필요한 게 한 번에 답을 정하는 게 아니라는 쪽을 가리켜요. "
             f"{c1['bridge']} {c2['bridge']} {c3['bridge']} "
             f"그래서 이번 주의 작은 실천은 ‘{c3['action']['short']}’ 쪽으로 모여요.")
    if len(story) > 380:
        story = story[:379] + "."
    watch = c3["watch"] + " " + c1["watch"]
    if len(watch) > 220:
        watch = c3["watch"]
    return {
        "headline": c3["headline"],
        "pattern": pattern,
        "blind_spot": c2["blind"],
        "connection_story": story,
        "next_action": {"title": c3["action"]["title"], "steps": list(c3["action"]["steps"]), "card_basis": c3["action"]["basis"]},
        "watch_out": watch,
        "suggested_followups": list(c3["followups"]),
    }


def local_followup(c1, c2, c3, question):
    kw = pick_keyword(question)
    lead = (f"질문에 적어 주신 ‘{kw}’라는 말을 {c3['pname']}의 {c3['motif']}에 비춰 보면 이래요. " if kw
            else f"{c3['pname']}의 {c3['motif']}에 다시 비춰 보면 이래요. ")
    answer = lead + c3["followBody"] + " 이번 주에는 " + c3["afterStep"]
    echo = f"{c1['pname']}의 {c1['motif']} — {c1['followShort']} / {c2['pname']}의 {c2['motif']} — {c2['followShort']} / {c3['pname']}의 {c3['motif']} — {c3['followShort']}"
    return {"headline": f"{c3['pname']}의 {c3['motif']}로 다시 비춰 보면", "answer": answer, "card_echo": echo,
            "next_step": c3["afterStep"], "closing_question": c3["closing"]}


def main():
    errors = []

    # 1) 카드 22장
    ids = [c["id"] for c in CARDS]
    if len(CARDS) != 22 or len(set(ids)) != 22:
        errors.append(f"expected 22 unique cards, got {len(CARDS)}/{len(set(ids))}")
    for c in CARDS:
        w = f"card {c.get('id')}"
        for f in ["id", "num", "name_ko", "name_en", "pname", "hue", "symbols", "motif", "free", "pattern", "blind",
                  "bridge", "action", "watch", "followShort", "afterStep", "closing", "followBody", "followups", "headline"]:
            if f not in c:
                errors.append(f"{w}: missing {f}")
        if len(c.get("symbols", [])) < 4:
            errors.append(f"{w}: symbols < 4")
        for f in ["pattern", "blind", "bridge", "watch", "afterStep", "closing", "followBody"]:
            check_len(errors, f"{w}.{f}", c.get(f), 8, 280)
        check_len(errors, f"{w}.followShort", c.get("followShort"), 5, 30)
        check_len(errors, f"{w}.headline", c.get("headline"), 8, 30)
        check_len(errors, f"{w}.free.view", c.get("free", {}).get("view"), 30, 200)
        check_len(errors, f"{w}.free.act", c.get("free", {}).get("act"), 10, 70)
        check_len(errors, f"{w}.action.title", c.get("action", {}).get("title"), 15, 60)
        check_len(errors, f"{w}.action.basis", c.get("action", {}).get("basis"), 15, 80)
        for i, s in enumerate(c.get("action", {}).get("steps", [])):
            check_len(errors, f"{w}.action.steps[{i}]", s, 15, 90)
        if len(c.get("action", {}).get("steps", [])) != 3:
            errors.append(f"{w}: steps != 3")
        if len(c.get("followups", [])) != 3:
            errors.append(f"{w}: followups != 3")
        for i, q in enumerate(c.get("followups", [])):
            check_len(errors, f"{w}.followups[{i}]", q, 8, 40)
        meta = dict(c)
        meta.pop("name_ko", None)  # 공식 카드명 '운명의 수레바퀴'는 카탈로그 고유 명칭
        check_content(errors, w, meta)

    # 2) 샘플
    for combo in SAMPLES["combos"]:
        validate_deep(errors, f"sample {combo['key']}", combo["reading"])
        for q, f in combo.get("followups", {}).items():
            validate_followup(errors, f"sample {combo['key']} followup", f)

    # 3) 모든 3장 조합
    by_id = {c["id"]: c for c in CARDS}
    n = 0
    lmax = {"pattern": 0, "connection_story": 0, "watch_out": 0}
    for a in CARDS:
        for b in CARDS:
            if b["id"] == a["id"]:
                continue
            for d in CARDS:
                if d["id"] in (a["id"], b["id"]):
                    continue
                n += 1
                # 샘플 조합은 샘플 컨텍스트와 무관한 질문에서도 일반 엔진으로 검사
                rd = local_deep(a, b, d, "요즘 마음이 복잡해요")
                validate_deep(errors, f"deep {a['id']}/{b['id']}/{d['id']}", rd)
                fu = local_followup(a, b, d, "이걸 어떻게 하면 좋을까요?")
                validate_followup(errors, f"follow {a['id']}/{b['id']}/{d['id']}", fu)
                for k in lmax:
                    lmax[k] = max(lmax[k], len(rd[k]))

    # 4) 샘플 컨텍스트에서 샘플 덮어쓰기 여부 확인
    def is_sample_ctx(q):
        groups = [["이직", "퇴사"], ["6시", "데리러", "아이"], ["야근", "주 4일", "주4일", "회사"]]
        return sum(1 for g in groups if any(t in q for t in g)) >= 2

    q_sample = "이직할까요? 지금 회사 일은 좋은데, 다음 달부터 아이를 오후 6시까지 데리러 가야 해요. 요즘 주 4일 야근해요."
    if not is_sample_ctx(q_sample):
        errors.append("sample context detection failed on spec question")
    if is_sample_ctx("오늘 점심 뭐 먹지"):
        errors.append("sample context false positive")

    print(f"cards: {len(CARDS)}, combos checked: {n}, max lens: {lmax}")
    if errors:
        print(f"ERRORS: {len(errors)}")
        for e in errors[:120]:
            print(" -", e)
        sys.exit(1)
    print("OK: all checks passed")


if __name__ == "__main__":
    main()
