import json
import re
from collections import defaultdict
from copy import deepcopy
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "anki-static" / "topik-data.js"
SOURCE_PATH = Path(r"C:\Users\Admin\.codex\attachments\ae928ce1-eafd-4036-99d0-b970e4c8f793\Pasted text.txt")

UNIT_TITLES = [
    "Nghe 91", "Đọc 91", "Nghe 83", "Đọc 83", "Đọc 88", "Đọc 78",
    "Đọc 66", "Đọc 64", "Nghe 64", "Đọc 63", "Đọc 61", "Nghe 60",
    "Đọc 60", "Đọc 47", "Đọc 52",
]

MANUAL_MEANINGS = {
    "반짝 운영하다": "vận hành tạm thời; hoạt động trong thời gian ngắn",
    "매장": "cửa hàng; quầy bán hàng",
    "물기": "hơi ẩm; nước còn đọng",
    "찬바람을 맞다": "hứng/chịu gió lạnh",
    "돈벌이": "việc kiếm tiền; kế sinh nhai",
    "대출": "khoản vay; việc vay tiền",
    "무순": "cải mầm; mầm củ cải",
    "쑥쑥": "tăng nhanh; lớn vọt; vươn lên mạnh mẽ",
    "기지개": "sự hồi phục; sự khởi sắc trở lại",
    "금리": "lãi suất",
    "연출하다": "dàn dựng; đạo diễn; thể hiện",
    "빈약하다": "nghèo nàn; thiếu thốn; kém phát triển",
    "성직자": "giáo sĩ; tu sĩ; linh mục",
    "품종": "giống; chủng loại",
    "비만증": "bệnh béo phì",
    "해충": "côn trùng gây hại",
    "아예": "hẳn; hoàn toàn; ngay từ đầu",
    "전시임을 밝히지 않다": "không công khai rằng đó là một cuộc triển lãm",
}


def decode_source():
    lines = []
    for line in SOURCE_PATH.read_text(encoding="utf-8").splitlines():
        try:
            line = line.encode("latin1").decode("utf-8")
        except UnicodeError:
            pass
        lines.append(line.strip())
    return lines


def parse_blocks(lines, start, end):
    blocks = []
    current = None
    for text in lines[start + 1:end]:
        if not text or text.startswith("lungnethv"):
            continue
        match = re.match(r"^(\d+)(?!\.)(?:\s+(.*))?$", text)
        if match:
            if current:
                blocks.append(current)
            current = [int(match.group(1)), match.group(2) or ""]
        elif current:
            current[1] += " " + text
    if current:
        blocks.append(current)
    return [block for block in blocks if not re.fullmatch(r"Đọc \d+", block[1].strip())]


def hangul_key(value):
    return "".join(re.findall(r"[가-힣]+", value))


def match_block(block_text, key):
    if not key:
        return None
    pattern = "".join(re.escape(char) + (r"[^가-힣]*" if index < len(key) - 1 else "")
                      for index, char in enumerate(key))
    match = re.search(pattern, block_text)
    if not match:
        return None
    head = re.sub(r"\s*\[[^\]]*\]", "", block_text[:match.end()])
    head = re.sub(r"\s*\[[^\]]*$", "", head)
    head = re.sub(r"\s+", " ", head).strip(" .")
    meaning = re.sub(r"\s+", " ", block_text[match.end():]).strip(" .\"”’'")
    meaning = re.sub(r"\s*([,.;:!?])\s*", r"\1 ", meaning).strip()
    meaning = re.sub(r"(\d+)\.\s*", r"\1. ", meaning)
    meaning = re.sub(r"(?<=[^\d\s])(\d+\.)", r" \1", meaning)
    return head, meaning


def load_data():
    text = DATA_PATH.read_text(encoding="utf-8")
    return json.loads(text[len("window.TOPIK_DATA = "):-2])


def rewrite_unit(unit, blocks):
    cursor = 0
    matched = 0
    for word in unit["words"]:
        key = hangul_key(word["english"])
        for index in range(cursor, len(blocks)):
            match = match_block(blocks[index][1], key)
            if match is None:
                continue
            head, meaning = match
            if head:
                word["english"] = head
            if head in MANUAL_MEANINGS:
                meaning = MANUAL_MEANINGS[head]
            if meaning:
                word["vietnamese"] = meaning
            cursor = index + 1
            matched += 1
            break
    return matched


def occurrence_mapping(unit, blocks):
    keys = sorted({hangul_key(word["english"]) for word in unit["words"] if hangul_key(word["english"])},
                  key=len, reverse=True)
    patterns = {
        key: re.compile("".join(re.escape(char) + (r"[^가-힣]*" if index < len(key) - 1 else "")
                                for index, char in enumerate(key)))
        for key in keys
    }
    mapping = defaultdict(list)
    for _, block_text in blocks:
        found = []
        for key in keys:
            for match in patterns[key].finditer(block_text):
                found.append((match.start(), match.end(), key))
        found.sort(key=lambda item: (item[0], -(item[1] - item[0])))
        selected = []
        for item in found:
            if selected and item[0] < selected[-1][1]:
                continue
            selected.append(item)
        for index, (start, end, key) in enumerate(selected):
            next_start = selected[index + 1][0] if index + 1 < len(selected) else len(block_text)
            head = re.sub(r"\s*\[[^\]]*\]", "", block_text[start:end])
            head = re.sub(r"\s+", " ", head).strip(" .")
            meaning = re.sub(r"\s+", " ", block_text[end:next_start]).strip(" .\"”’'")
            meaning = re.sub(r"\s*([,.;:!?])\s*", r"\1 ", meaning).strip()
            meaning = re.sub(r"(\d+)\.\s*", r"\1. ", meaning)
            meaning = re.sub(r"(?<=[^\d\s])(\d+\.)", r" \1", meaning)
            if meaning:
                mapping[key].append((head, meaning))
    return mapping


def rewrite_by_occurrence(unit, blocks):
    mapping = occurrence_mapping(unit, blocks)
    used = defaultdict(int)
    matched = 0
    for word in unit["words"]:
        key = hangul_key(word["english"])
        candidates = mapping.get(key, [])
        index = used[key]
        if index >= len(candidates):
            continue
        head, meaning = candidates[index]
        used[key] += 1
        if head:
            word["english"] = head
        if head in MANUAL_MEANINGS:
            meaning = MANUAL_MEANINGS[head]
        if meaning:
            word["vietnamese"] = meaning
        matched += 1
    return matched


lines = decode_source()
positions = {title: next(index for index, line in enumerate(lines) if line == title)
             for title in UNIT_TITLES}
ordered_headings = sorted(positions.items(), key=lambda pair: pair[1])
data = load_data()
reports = []
for offset, (title, start) in enumerate(ordered_headings):
    end = ordered_headings[offset + 1][1] if offset + 1 < len(ordered_headings) else len(lines)
    unit = next(item for item in data if item["title"] == title)
    blocks = parse_blocks(lines, start, end)
    original_words = deepcopy(unit["words"])
    matched = rewrite_unit(unit, blocks)
    if matched / max(1, len(unit["words"])) < 0.9:
        unit["words"] = original_words
        occurrence_words = deepcopy(unit["words"])
        occurrence_matched = rewrite_by_occurrence(unit, blocks)
        if occurrence_matched / max(1, len(unit["words"])) >= 0.9:
            matched = occurrence_matched
            reports.append({"unit": title, "cards": len(unit["words"]), "matched": matched,
                            "source_blocks": len(blocks), "status": "updated-by-columns"})
        else:
            unit["words"] = occurrence_words
            reports.append({"unit": title, "cards": len(unit["words"]), "matched": occurrence_matched,
                            "source_blocks": len(blocks), "status": "skipped-low-match"})
    else:
        reports.append({"unit": title, "cards": len(unit["words"]), "matched": matched,
                        "source_blocks": len(blocks), "status": "updated"})

DATA_PATH.write_text(
    "window.TOPIK_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
    encoding="utf-8",
)
for report in reports:
    print(report)
