#!/usr/bin/env python3
"""Notify IndexNow only after verifying deployed, changed Knowledge URLs.

No API credentials or dependencies are required. The existing public IndexNow
verification file must remain at the website root. A receipt is not a guarantee
of indexing or of AI citations.
"""
import argparse
import concurrent.futures
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
HOST = "wiedza.biofarmlab.pl"
BASE = "https://" + HOST
ENDPOINT = "https://api.indexnow.org/indexnow"
PAGE = re.compile(r"(?:[a-z]{2}/(?:[a-z0-9][a-z0-9-]*/)?)?index\.html\Z")
KEY = re.compile(r"[a-zA-Z0-9-]{8,128}\.txt\Z")
REPORT = pathlib.Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "indexnow-report.json"


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args], text=True)


def page_url(path):
    if not PAGE.fullmatch(path):
        return None
    return BASE + "/" + path.removesuffix("index.html")


def choose_paths(before, after, recent=False):
    if recent:
        # Initial activation or an explicitly requested recovery run only.
        raw = git("log", "--since=7 days ago", "--format=", "--name-only",
                  "--no-renames", "--diff-filter=AM", after)
        return sorted({p for p in raw.splitlines() if page_url(p) and (ROOT / p).is_file()})
    if not before or re.fullmatch("0+", before):
        raise ValueError("A valid previous commit is required for incremental submissions")
    raw = git("diff", "--name-only", "--no-renames", "-z", before, after)
    return sorted({p for p in raw.split("\0") if page_url(p)})


def read_key():
    matches = [
        p for p in ROOT.glob("*.txt")
        if KEY.fullmatch(p.name) and p.read_text(encoding="utf-8").strip() == p.stem
    ]
    if len(matches) != 1:
        raise ValueError("Expected exactly one existing, valid IndexNow key file")
    return matches[0]


def fetch(url):
    request = urllib.request.Request(url, headers={
        "User-Agent": "BioFarmLab-Knowledge-Publication/1.0",
        "Cache-Control": "no-cache",
    })
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status, response.read(), response.geturl()
    except urllib.error.HTTPError as error:
        return error.code, b"", error.geturl()


def verified(url, expected, deleted=False):
    # A query parameter avoids a stale CDN cache. Never submit that parameter.
    status, body, final_url = fetch(url + "?publication-check=" + str(int(time.time())))
    final = urllib.parse.urlsplit(final_url)
    original = urllib.parse.urlsplit(url)
    same_page = (final.scheme, final.netloc, final.path) == (
        original.scheme, original.netloc, original.path)
    if deleted:
        return same_page and status in (404, 410)
    return same_page and status == 200 and body == expected


def sitemap_urls():
    tree = ET.parse(ROOT / "sitemap-0.xml")
    return {element.text.strip() for element in tree.iter()
            if element.tag.split("}")[-1] == "loc" and element.text}


def check_batch(paths, keyfile):
    sitemap = sitemap_urls()
    pages = []
    for path in paths:
        url = page_url(path)
        file = ROOT / path
        deleted = not file.is_file()
        if (url in sitemap) == deleted:
            raise ValueError("Sitemap disagrees with repository: " + url)
        pages.append((url, b"" if deleted else file.read_bytes(), deleted))

    key_url = BASE + "/" + keyfile.name
    # Confirm public key and current deployment rather than trusting a commit.
    for attempt in range(12):
        try:
            if verified(key_url, keyfile.read_bytes()):
                break
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(10)
    else:
        raise RuntimeError("IndexNow verification file is not publicly available")

    pending = pages
    results = []
    for attempt in range(12):
        def check(item):
            url, expected, deleted = item
            try:
                return verified(url, expected, deleted)
            except (OSError, urllib.error.URLError):
                return False
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            outcomes = list(pool.map(check, pending))
        results.extend(item[0] for item, ok in zip(pending, outcomes) if ok)
        pending = [item for item, ok in zip(pending, outcomes) if not ok]
        if not pending:
            break
        time.sleep(10)
    if pending:
        raise RuntimeError("Public deployment not verified: " + ", ".join(item[0] for item in pending))
    return sorted(results), key_url


def submit(urls, keyfile, key_url):
    payload = json.dumps({
        "host": HOST,
        "key": keyfile.stem,
        "keyLocation": key_url,
        "urlList": urls,
    }).encode("utf-8")
    request = urllib.request.Request(
        ENDPOINT, data=payload, method="POST",
        headers={"Content-Type": "application/json; charset=utf-8",
                 "User-Agent": "BioFarmLab-Knowledge-Publication/1.0"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read(500).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, error.read(500).decode("utf-8", errors="replace")


def write_report(report):
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("### IndexNow publication receipt\n\n")
            f.write("- Result: " + report["result"] + "\n")
            f.write("- URLs verified on live site: " + str(len(report.get("verified_urls", []))) + "\n")
            if "http_status" in report:
                f.write("- IndexNow HTTP status: " + str(report["http_status"]) + "\n")
            f.write("\nA receipt confirms notification only, not indexing or AI citations.\n")


def self_test():
    assert page_url("pl/praktyczny-kurs-biologii-gleby/index.html") == BASE + "/pl/praktyczny-kurs-biologii-gleby/"
    assert page_url("pl/index.html") == BASE + "/pl/"
    assert page_url("index.html") == BASE + "/"
    for path in ["scripts/index.html", ".github/index.html", "pl/a/other.html",
                 "pl/../index.html", "pl/a/b/index.html", "pl/A/index.html"]:
        assert page_url(path) is None, path
    key = read_key()
    assert key.exists()
    sitemap = sitemap_urls()
    pages = [p.relative_to(ROOT).as_posix() for p in ROOT.rglob("index.html")]
    eligible = [page_url(p) for p in pages if page_url(p)]
    missing = set(eligible) - sitemap
    assert not missing, sorted(missing)
    print("PASS: URL mapping, existing key, and sitemap coverage for", len(eligible), "pages")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before")
    parser.add_argument("--after", default="HEAD")
    parser.add_argument("--recent", action="store_true")
    parser.add_argument("--auto-initial", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    report = {"result": "failed", "commit": git("rev-parse", args.after).strip(),
              "verified_urls": [], "submitted_urls": []}
    try:
        recent = args.recent
        if args.auto_initial and args.before and not re.fullmatch("0+", args.before):
            exists = subprocess.run(
                ["git", "-C", str(ROOT), "cat-file", "-e",
                 args.before + ":.github/workflows/indexnow-publication.yml"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            ).returncode == 0
            recent = not exists
        paths = choose_paths(args.before, args.after, recent)
        report["mode"] = "recent-seven-days" if recent else "incremental"
        report["candidate_urls"] = [page_url(p) for p in paths]
        if args.dry_run:
            report["result"] = "dry-run-no-notification"
        elif not paths:
            report["result"] = "no-changed-pages"
        else:
            if len(paths) > 1000:
                raise ValueError("Safety limit exceeded: review changes before submitting")
            keyfile = read_key()
            urls, key_url = check_batch(paths, keyfile)
            report["verified_urls"] = urls
            status, body = submit(urls, keyfile, key_url)
            report["http_status"] = status
            # 200 = received, 202 = received, verification pending.
            # Do not log the key, request payload or server response.
            if status not in (200, 202):
                raise RuntimeError("IndexNow rejected notification: HTTP " + str(status))
            report["submitted_urls"] = urls
            report["result"] = "received" if status == 200 else "received-verification-pending"
    except Exception as error:
        report["error"] = str(error)
        raise
    finally:
        write_report(report)
        print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
