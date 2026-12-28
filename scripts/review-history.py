"""Review public-facing history in place. Never extract or execute archive entries."""
import collections
import hashlib
import io
import json
import os
import re
import subprocess
import time
import zipfile

RULES = {
    "user-path": rb"(?i)/(?:Users|home)/(?!runner(?:/|$)|brew|linuxbrew|vsts|user/)[a-z0-9_.-]+/",
    "private-address": rb"(?<![\d.])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\d.])",
    "token": rb"\b(?:gh[pousr]_[a-zA-Z0-9]{32,}|github_pat_[a-zA-Z0-9_]{45,}|sk-[a-zA-Z0-9_-]{28,}|AKIA[A-Z0-9]{16}|AIza[\w-]{34,})",
    "private-key": rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----",
    "sensitive-file": rb"(?im)(?:^|/)(?:\.env|\.npmrc|credentials\.json|auth\.json|[^/\n]+\.(?:pem|p12|vichat-backup))$",
}
PATTERNS = {name: re.compile(pattern) for name, pattern in RULES.items()}
LIMIT = 64 * 1024 * 1024


def fetch(route):
    # Use the read-only workflow token only with this repository's GitHub API.
    for delay in [0, 2, 5]:
        time.sleep(delay)
        result = subprocess.run(
            ['gh', 'api', 'repos/' + os.environ['GITHUB_REPOSITORY'] + '/' + route],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=90, check=False)
        if result.returncode == 0:
            return result.stdout
    raise RuntimeError('Could not read ' + route.split('?')[0])


def pages(route, field=None):
    for page in range(1, 101):
        join = '&' if '?' in route else '?'
        data = json.loads(fetch(f'{route}{join}per_page=100&page={page}'))
        items = data[field] if field else data
        yield from items
        if len(items) < 100:
            return
    raise RuntimeError('History exceeds page limit')


class Review:
    def __init__(self):
        self.counts = collections.Counter()
        self.matches = set()
        self.seen = set()

    def check(self, label, data):
        for rule, pattern in PATTERNS.items():
            # Only the hosted bot's own run logs may contain its runner home.
            if rule == 'user-path' and label.startswith('dependabot run '):
                if b'/home/dependabot/' in data:
                    self.counts['bot files with runner paths'] += 1
                data_paths = data.replace(b'/home/dependabot/', b'./')
            else:
                data_paths = data
            if pattern.search(data_paths):
                self.matches.add((label, rule))

    def archive(self, label, data, depth=0):
        if depth > 2 or len(data) > LIMIT:
            raise ValueError('Archive limits exceeded')
        digest = hashlib.sha256(data).digest()
        if digest in self.seen:
            self.counts['duplicate archives'] += 1
            return
        self.seen.add(digest)
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > LIMIT * 4:
                raise ValueError('Uncompressed archive too large')
            for entry in archive.infolist():
                if entry.is_dir():
                    continue
                if entry.file_size > LIMIT:
                    raise ValueError('Entry too large')
                self.counts['files'] += 1
                self.check(label, entry.filename.encode())
                body = archive.read(entry)
                if body.startswith(b'PK\x03\x04'):
                    self.archive(label, body, depth + 1)
                elif b'\0' not in body[:8192]:
                    self.check(label, body)


def main():
    review = Review()
    for route in ['issues?state=all', 'issues/comments', 'pulls/comments', 'comments']:
        for item in pages(route):
            if 'pull_request' in item:
                for comment in pages(f"pulls/{item['number']}/reviews"):
                    review.check('review ' + str(comment['id']), (comment.get('body') or '').encode())
                    review.counts['reviews'] += 1
            review.counts['discussion entries'] += 1
            for field in ['title', 'body']:
                review.check('discussion ' + str(item['id']), (item.get(field) or '').encode())
    for run in pages('actions/runs?status=completed', 'workflow_runs'):
        bot = (run.get('actor') or {}).get('login') == 'dependabot[bot]' and run['event'] == 'dynamic'
        label = ('dependabot run ' if bot else 'run ') + str(run['id'])
        review.check(label, run['display_title'].encode())
        for attempt in range(1, run['run_attempt'] + 1):
            route = f"actions/runs/{run['id']}/attempts/{attempt}/logs"
            review.archive(label + ' attempt ' + str(attempt), fetch(route))
            review.counts['run attempts'] += 1
    for item in pages('actions/artifacts', 'artifacts'):
        if item['expired']:
            review.counts['expired artifacts'] += 1
            continue
        label = 'artifact ' + str(item['id'])
        review.check(label, item['name'].encode())
        if item['size_in_bytes'] > LIMIT:
            raise ValueError('Artifact too large')
        review.archive(label, fetch(f"actions/artifacts/{item['id']}/zip"))
        review.counts['artifacts'] += 1
    print('History coverage', dict(review.counts))
    if review.matches:
        for label, rule in sorted(review.matches):
            print('Review required', label, rule)
        raise SystemExit(1)
    print('No configured patterns matched. Review non-text content separately.')


if __name__ == '__main__':
    main()
