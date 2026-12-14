"""Recover approved fictional portraits without running a generator or contacting a service."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[2]
REVISION = 'c2a1c92a099516d7933bd413d6fdce4df70e3e98'
PREFIX = 'docs/phase10/portrait-atlas'
check = argparse.ArgumentParser()
check.add_argument('--check', action='store_true')
args = check.parse_args()
archive = subprocess.run(['git', 'archive', REVISION, PREFIX], cwd=ROOT, check=True, capture_output=True).stdout
with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
    source = json.load(tar.extractfile(f'{PREFIX}/manifest.json'))
    if source['style'] != 'dicebear/notionists' or source['styleLicense'] != 'CC0-1.0':
        raise ValueError('Unexpected atlas provenance')
    figures = json.loads((ROOT / 'src/lib/countries/ter/data/terena_starting_figures.json').read_text(encoding='utf-8'))['figures']
    names = {person['id']: person['name'] for person in figures}
    recovered = []
    def deliver(target, data):
        if args.check:
            if not target.exists() or target.read_bytes() != data:
                raise ValueError(f'Portrait asset differs from approved archive: {target.name}')
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    for entry in source['entries']:
        identity = entry['canonSeedId']
        if names.get(identity) != entry['name'] or entry['approvalStatus'] != 'approved-system-atlas':
            raise ValueError(f'Invalid canonical portrait binding: {identity}')
        data = tar.extractfile(f'{PREFIX}/{entry["assetDir"]}/200w.webp').read()
        deliver(ROOT / f'public/portraits/terena/{identity}.webp', data)
        recovered.append({'id': identity, 'name': entry['name'], 'path': f'/portraits/terena/{identity}.webp', 'sha256': hashlib.sha256(data).hexdigest()})
    atlas = {'sourceRevision': REVISION, 'style': source['style'], 'creator': source['styleCreator'], 'license': source['styleLicense'], 'source': source['styleSource'], 'portraits': recovered}
    deliver(ROOT / 'src/lib/countries/ter/data/portraitAtlas.json', (json.dumps(atlas, ensure_ascii=False, indent=2) + '\n').encode())
    notice = f'Notionists by {source["styleCreator"]}. Style license: CC0 1.0.\n{source["styleSource"]}\nRecovered from Lorsain archive {REVISION}.\nGenerated in the archived project with DiceBear 9.2.2 (MIT software); no generator code is included here.\nFictional illustrated identities, not photographs or real-world likenesses.\n'
    deliver(ROOT / 'public/portraits/terena/NOTICE.txt', notice.encode())
print(f'{"Verified" if args.check else "Recovered"} {len(recovered)} approved Notionists portraits')
