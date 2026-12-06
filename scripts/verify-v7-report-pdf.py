"""Check Chromium's printed PDF files, rather than the preview DOM."""

import json
import re
import sys
import unicodedata
from pathlib import Path

import pdfplumber
from pypdf import PdfReader


def normalize(text):
    return " ".join(unicodedata.normalize("NFKC", text).replace("\u200e", "").replace("\u200f", "").split())


root = Path(sys.argv[1])
manifest = json.loads((root / "print-manifest.json").read_text(encoding="utf-8"))
results = []
for case in manifest["checks"]:
    path = root / (case["name"] + ".pdf")
    reader = PdfReader(path)
    text_by_page = [normalize(page.extract_text() or "") for page in reader.pages]
    assert text_by_page and all(text_by_page), f"Empty printed page: {path.name}"
    text = " ".join(text_by_page)
    title_words = normalize(case["title"]).replace("·", "").split()
    assert all(word in text or word[::-1] in text for word in title_words), (path.name, case["title"], text[:650])
    assert case["value"] in text, (path.name, case["value"], text[:650])
    assert "EGP" in text, f"Missing currency: {path.name}"
    if case["direction"] == "rtl":
        assert any("\u0600" <= character <= "\u06ff" for character in text), path.name
    for reference in case["extra"]:
        assert reference in text, (path.name, reference)
    if "multipage" in case["name"]:
        assert len(reader.pages) > 1, path.name
        expected = [f"PRINT-{index:03d}" for index in range(1, 46) for _ in range(2)]
        assert re.findall(r"PRINT-\d{3}", text) == expected, path.name
        assert "PRINT-045" in text_by_page[-1], path.name
        assert sum("Debit" in page and "Credit" in page for page in text_by_page) == len(reader.pages), path.name
    with pdfplumber.open(path) as printed:
        for page in printed.pages:
            assert abs(page.width - 841.89) < 2 and abs(page.height - 595.28) < 2, path.name
            words = page.extract_words()
            assert words, f"No rendered words in {path.name} page {page.page_number}"
            assert min(word["x0"] for word in words) >= 24, (path.name, "left margin")
            assert max(word["x1"] for word in words) <= page.width - 24, (path.name, "right margin")
            assert min(word["top"] for word in words) >= 24, (path.name, "top margin")
            assert max(word["bottom"] for word in words) <= page.height - 24, (path.name, "bottom margin")
    results.append({"file": path.name, "pages": len(reader.pages), "amountVerified": case["value"], "direction": case["direction"]})

assert len(results) == 12
output = {"origin": manifest["origin"], "verified": results, "pages": sum(report["pages"] for report in results)}
(root / "pdf-acceptance.json").write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(output))
