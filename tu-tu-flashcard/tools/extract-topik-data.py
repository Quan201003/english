import json
import re
from pathlib import Path

import pdfplumber


ROOT = Path(__file__).resolve().parents[1]
PDF_PATH = Path(r"D:\TỔNG HỢP TỪ VỰNG.pdf")
OUTPUT_PATH = ROOT / "anki-static" / "topik-data.js"


def has_hangul(value):
    return any("가" <= char <= "힣" for char in value)


INITIALS = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"]
MEDIALS = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"]
FINALS = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"]


def romanize_syllable(char):
    code = ord(char) - 0xAC00
    initial = code // 588
    medial = (code % 588) // 28
    final = code % 28
    return INITIALS[initial] + MEDIALS[medial] + FINALS[final]


def romanize_korean(value):
    chunks = re.findall(r"[가-힣]+", value)
    return " ".join("".join(romanize_syllable(char) for char in chunk) for chunk in chunks)


def clean(value):
    if isinstance(value, list):
        value = " ".join(value)
    value = re.sub(r"\s+", " ", value).strip()
    value = re.sub(r"\s+([,.;:!?])", r"\1", value)
    return value


def group_rows(words):
    rows = []
    for word in words:
        if word["text"] == "lungnethv" or word["x0"] > 540:
            continue
        for row in rows:
            if abs(row[0] - word["top"]) < 3.0:
                row[1].append(word)
                break
        else:
            rows.append([word["top"], [word]])
    rows.sort(key=lambda row: row[0])
    for _, row_words in rows:
        row_words.sort(key=lambda word: word["x0"])
    return rows


def extract_sections():
    sections = []
    current_name = None
    current_items = []
    active = None

    def commit_active():
        nonlocal active
        if not active or not current_name:
            active = None
            return
        current_items.append({
            "number": active["number"],
            "left": clean(active["left"]),
            "left_translation": clean(active["left_translation"]),
            "right": clean(active["right"]),
            "right_translation": clean(active["right_translation"]),
        })
        active = None

    def start_section(name):
        nonlocal current_name, current_items
        commit_active()
        if current_name:
            sections.append((current_name, current_items))
        current_name = name
        current_items = []

    with pdfplumber.open(PDF_PATH) as pdf:
        for page in pdf.pages:
            words = page.extract_words()
            left_hangul = any(50 < word["x0"] < 140 and has_hangul(word["text"])
                              for word in words)
            right_hangul = any(260 < word["x0"] < 360 and has_hangul(word["text"])
                               for word in words)
            two_columns = left_hangul and right_hangul
            layout_b = not left_hangul and right_hangul
            rows = group_rows(words)

            for _, row_words in rows:
                heading_row = False
                for kind in ("Nghe", "Đọc"):
                    if any(word["text"] == kind and word["x0"] < 45 for word in row_words):
                        number = next((word["text"] for word in row_words
                                       if 45 <= word["x0"] < 80 and word["text"].isdigit()), None)
                        if number:
                            start_section(f"{kind} {number}")
                            heading_row = True
                if heading_row or any(word["text"] == "Đề" and word["x0"] < 45 for word in row_words):
                    continue

                number_word = next((word for word in row_words
                                    if word["x0"] < 55 and word["text"].isdigit()), None)
                if number_word and current_name:
                    commit_active()
                    active = {
                        "number": int(number_word["text"]),
                        "left": [],
                        "left_translation": [],
                        "right": [],
                        "right_translation": [],
                    }

                if not active:
                    continue

                start_x = number_word["x1"] if number_word else -1
                for word in row_words:
                    x0 = word["x0"]
                    if x0 <= start_x:
                        continue
                    text = word["text"]
                    if two_columns:
                        if x0 < 145:
                            active["left"].append(text)
                        elif x0 < 260:
                            active["left_translation"].append(text)
                        elif x0 < 360:
                            active["right"].append(text)
                        else:
                            active["right_translation"].append(text)
                    elif layout_b:
                        if x0 < 360:
                            active["left"].append(text)
                        else:
                            active["left_translation"].append(text)
                    else:
                        if x0 < 145:
                            active["left"].append(text)
                        else:
                            active["left_translation"].append(text)
            commit_active()

    commit_active()
    if current_name:
        sections.append((current_name, current_items))
    return sections


def build_data():
    result = []
    for section_index, (title, raw_items) in enumerate(extract_sections(), 1):
        kind, exam_number = title.split()
        words = []
        for item in raw_items:
            candidates = [
                (item["left"], item["left_translation"]),
                (item["right"], item["right_translation"]),
            ]
            for head, translation in candidates:
                if not head or not has_hangul(head):
                    continue
                words.append({
                    "position": len(words),
                    "english": head,
                    "ipa": "",
                    "nearReading": romanize_korean(head),
                    "vietnamese": translation,
                    "partOfSpeech": "",
                    "example": "",
                })
        result.append({
            "id": f"topik-{kind.lower()}-{exam_number}",
            "number": section_index,
            "title": title,
            "subtitle": f"Từ vựng TOPIK · {kind} {exam_number}",
            "icon": "한" if kind == "Đọc" else "◉",
            "color": "indigo" if kind == "Đọc" else "coral",
            "kind": "reading" if kind == "Đọc" else "listening",
            "examNumber": int(exam_number),
            "words": words,
        })
    return result


if __name__ == "__main__":
    data = build_data()
    OUTPUT_PATH.write_text(
        "window.TOPIK_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(json.dumps({"units": len(data), "cards": sum(len(item["words"]) for item in data),
                      "counts": {item["title"]: len(item["words"]) for item in data}},
                     ensure_ascii=False))
