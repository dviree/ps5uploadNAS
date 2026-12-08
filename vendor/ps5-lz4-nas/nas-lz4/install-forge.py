#!/usr/bin/env python3
"""Install the pinned Forge CLI and NG runtime during the container build.

Since v0.5.7 Forge ships a static Linux CLI per architecture; it is checksum-verified.
Keep licenses and the runtime's corresponding source alongside the binaries.
"""
import hashlib
import platform
from pathlib import Path
import shutil
import tempfile
import urllib.request

VERSION = '0.6.2'
REF = '288c51c77cfb8a67698d0d59d23e9ef04dc35b13'
ASSETS = {
    'x86_64': ('x86-64', '9cefe5524ffd7393c478e220493c0fa17bd6571b77e392e412bad1dc1d5e3051'),
    'aarch64': ('arm64', 'bf83db4574fadd2adf55d98c1009db69264e45625b98119d866cca28eddd9d21'),
}
NG_SHA = '7ca61afc444f0b44d2f005506dde16cb43e74dae4b1e045323b291b8db1c3d5d'
SOURCE_SHA = 'cba0c355f2d66bb902e5f88ae8dccdd2955778f89482037cf347739e69e25f2b'
NG_SOURCE = 'ampr-emu-ng-0.5.1-src.tar.gz'


def download(url, target, digest=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'PS5-LZ4-NAS-build'})
    with urllib.request.urlopen(req, timeout=120) as response, target.open('wb') as output:
        shutil.copyfileobj(response, output)
    if digest and hashlib.file_digest(target.open('rb'), 'sha256').hexdigest() != digest:
        target.unlink()
        raise RuntimeError(f'checksum mismatch: {target.name}')


def install(bin_dir=Path('/usr/local/bin'), data_dir=Path('/opt/ps5lz4')):
    arch, sha = ASSETS[platform.machine()]
    bin_dir.mkdir(parents=True, exist_ok=True)
    licenses = data_dir / 'licenses' / 'ps5-dump-forge'
    licenses.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        cli = Path(temporary) / 'ps5-dump-forge'
        download(f'https://github.com/quer3q/ps5-dump-forge/releases/download/v{VERSION}/ps5-dump-forge-cli-{VERSION}-linux-{arch}', cli, sha)
        target = bin_dir / 'ps5-dump-forge'
        shutil.copyfile(cli, target)
        target.chmod(0o755)
    raw = f'https://raw.githubusercontent.com/quer3q/ps5-dump-forge/{REF}'
    download(raw + '/vendor/ampr-emu-ng/libSceAmpr.sprx', data_dir / 'libSceAmpr-ng.sprx', NG_SHA)
    download(raw + '/vendor/ampr-emu-ng/' + NG_SOURCE, licenses / NG_SOURCE, SOURCE_SHA)
    for source, name in [('LICENSE', 'LICENSE'), ('THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-NOTICES.md'),
                         ('vendor/ampr-emu-ng/README.md', 'ampr-emu-ng.md')]:
        download(raw + '/' + source, licenses / name)
    (licenses / 'SOURCE.txt').write_text(f'PS5 Dump Forge v{VERSION}: https://github.com/quer3q/ps5-dump-forge/tree/v{VERSION}\nRuntime provenance: https://github.com/quer3q/ps5-dump-forge/tree/{REF}/vendor/ampr-emu-ng\n')


if __name__ == '__main__':
    install()
