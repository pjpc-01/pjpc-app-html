#!/usr/bin/env python3
"""把 mobile/android 打好的 APK 发到 GitHub Release。

用法：
    python3 scripts/publish-mobile-release.py 0.2.4 "PJPC App 0.2.4（新图标）" notes.md

- token 从 git remote 的 x-access-token 取，不落盘、不打印
- 上传用 curl：Python urllib 解析 uploads.github.com 在这台机器上会 DNS 失败
- 资源名固定 app-release.apk（App 内更新的 apkUrl 也指这个名）
- 顺手备份到 /home/pjpc/backups/mobile 与 /mnt/d/pjpc-backup/mobile
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request

REPO_DIR = '/home/pjpc/pjpc-app-prod'
APK = os.path.join(REPO_DIR, 'mobile/android/app/build/outputs/apk/release/app-release.apk')


def gh_origin():
    url = subprocess.check_output(['git', '-C', REPO_DIR, 'remote', 'get-url', 'origin']).decode().strip()
    m = re.match(r'https://x-access-token:([^@]+)@github\.com/([^/]+)/([^/]+?)(?:\.git)?$', url)
    if not m:
        sys.exit('origin 不是带 token 的 GitHub https 地址，无法发布')
    return m.group(1), m.group(2), m.group(3)


def api(tok, path, method='GET', data=None, ctype='application/json') -> tuple[int, dict]:
    h = {'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json'}
    if data is not None:
        h['Content-Type'] = ctype
    req = urllib.request.Request('https://api.github.com' + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            parsed = json.loads(r.read() or b'{}')
            return r.status, parsed if isinstance(parsed, dict) else {'data': parsed}
    except urllib.error.HTTPError as e:
        return e.code, {'error': e.read()[:400].decode(errors='ignore')}


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    version, title = sys.argv[1], sys.argv[2]
    sha = hashlib.sha256(open(APK, 'rb').read()).hexdigest()
    if len(sys.argv) > 3:
        body = open(sys.argv[3], encoding='utf-8').read()
    else:
        body = f'## {version}\n\nSHA-256：`{sha}`'
    if 'SHA-256' not in body:
        body += f'\n\nSHA-256：`{sha}`'

    tok, owner, repo = gh_origin()
    tag = 'v' + version

    st, rel = api(tok, f'/repos/{owner}/{repo}/releases/tags/{tag}')
    if st == 404:
        payload = json.dumps({'tag_name': tag, 'name': title, 'body': body,
                              'prerelease': False, 'draft': False}).encode()
        st, rel = api(tok, f'/repos/{owner}/{repo}/releases', 'POST', payload)
        print('新建 release', tag, '→', st)
    else:
        print('release 已存在', tag, '，只补资源')
    if st not in (200, 201):
        sys.exit(f'创建 release 失败: {st} {rel}')

    if not any(a['name'] == 'app-release.apk' for a in rel.get('assets', [])):
        r = subprocess.run([
            'curl', '-sS', '--retry', '3', '--retry-delay', '2', '--max-time', '600',
            '-X', 'POST',
            '-H', f'Authorization: Bearer {tok}',
            '-H', 'Content-Type: application/vnd.android.package-archive',
            '--data-binary', '@' + APK,
            f"https://uploads.github.com/repos/{owner}/{repo}/releases/{rel['id']}/assets?name=app-release.apk",
        ], capture_output=True, text=True)
        try:
            j = json.loads(r.stdout.strip())
            print('上传成功:', j['name'], j['size'], 'bytes')
        except Exception:
            sys.exit('上传失败: ' + (r.stderr or r.stdout)[:400])

    # 只留最新一版：老板要求「GitHub 里只能下载最新的，旧的自动清掉」
    # 发完新版就把其它 release 全删（APK 本地还留备份，删的是 GitHub 上的下载入口）
    try:
        st2, lst = api(tok, f'/repos/{owner}/{repo}/releases?per_page=100')
        keep = rel.get('id')
        removed = []
        if st2 == 200:
            releases = lst.get('data')
            for rr in (releases if isinstance(releases, list) else []):
                if rr.get('id') == keep:
                    continue
                ds, _ = api(tok, f"/repos/{owner}/{repo}/releases/{rr['id']}", 'DELETE')
                if ds in (204, 200):
                    removed.append(rr.get('tag_name') or str(rr.get('id')))
            print('已清理旧版本:', ', '.join(removed) if removed else '无')
    except Exception as e:
        print('清理旧版本失败（不影响本次发布）:', e)

    for dst in ('/home/pjpc/backups/mobile', '/mnt/d/pjpc-backup/mobile'):
        os.makedirs(dst, exist_ok=True)
        shutil.copy2(APK, os.path.join(dst, f'app-release-{version}.apk'))
    print('下载:', f'https://github.com/{owner}/{repo}/releases/download/{tag}/app-release.apk')
    print('SHA-256', sha)


if __name__ == '__main__':
    main()
