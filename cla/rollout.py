"""Generate reviewable patches for public repositories. Does not write to GitHub."""
import argparse
import csv
import difflib
import json
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
WORKFLOW = '.github/workflows/agent-workforce-cla.yml'
DOCS = ['.github/CONTRIBUTING.md', 'CONTRIBUTING.md', 'docs/CONTRIBUTING.md']
LINK = 'https://github.com/AgentWorkforce/.github/blob/main/CLA.md'


def gh(*args):
    return subprocess.check_output(['gh', 'api', *args], text=True)


def inventory():
    listing = gh('--paginate', 'orgs/AgentWorkforce/repos?type=public&per_page=100',
                 '--jq', '.[] | {name,visibility,archived,fork,has_pull_requests}')
    repos = list(map(json.loads, listing.splitlines()))
    for i in range(0, len(repos), 6):
        batch = repos[i:i + 6]
        query = '{'
        for j, repo in enumerate(batch):
            name = repo['name']
            if not re.fullmatch(r'[A-Za-z0-9_.-]+', name):
                raise ValueError(name)
            query += f'r{j}:repository(owner:"AgentWorkforce",name:"{name}"){{name '
            query += 'defaultBranchRef{name target{oid}} '
            for k, file in enumerate([WORKFLOW, *DOCS]):
                query += f'f{k}:object(expression:"HEAD:{file}"){{... on Blob{{text}}}} '
            query += '}'
        result = json.loads(gh('graphql', '-f', 'query=' + query + '}'))['data']
        for j, repo in enumerate(batch):
            current = result[f'r{j}']
            if current['name'] != repo['name'] or repo['visibility'] != 'public':
                raise ValueError('Repository changed during inventory')
            files = {file: current[f'f{k}']['text'] for k, file in enumerate([WORKFLOW, *DOCS])
                     if current[f'f{k}'] is not None}
            yield repo, current['defaultBranchRef'], files


def changes(repo, ref, files, workflow):
    if repo['archived']:
        return 'archived', {}
    if not ref:
        return 'empty', {}
    updates = {}
    if repo['has_pull_requests']:
        if WORKFLOW in files and files[WORKFLOW] != workflow:
            raise ValueError('Review existing workflow in ' + repo['name'])
        if WORKFLOW not in files:
            updates[WORKFLOW] = workflow
    # Repositories without local instructions inherit the public .github default.
    for path in DOCS:
        if path not in files or LINK in files[path] or repo['name'] == '.github':
            continue
        scope = 'For original changes submitted to Agent Workforce, '
        if repo['fork']:
            scope += 'upstream licenses and contribution requirements still apply. Please '
        extra = ('## Agent Workforce contributions\n\n' + scope +
                 'read and accept the [Agent Workforce CLA](' + LINK + ') once per version. '
                 'You retain ownership and grant Agent Workforce commercial relicensing rights. '
                 'See [signing instructions](https://github.com/AgentWorkforce/.github/blob/main/CONTRIBUTING.md). '
                 'Existing licenses, notices and sign-off requirements still apply. '
                 'Reports and questions do not require acceptance.\n')
        if not repo['has_pull_requests']:
            extra += ('This project does not take pull requests. Maintainers must confirm '
                      'coverage before incorporating a submitted patch.\n')
        updates[path] = files[path].rstrip() + '\n\n' + extra
    return ('check' if repo['has_pull_requests'] else 'manual'), updates


def diff(files, updates):
    patch = ''
    for path, new in updates.items():
        old = files.get(path, '')
        patch += f'diff --git a/{path} b/{path}\n'
        if path not in files:
            patch += 'new file mode 100644\n'
        for line in difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                                         'a/' + path if path in files else '/dev/null', 'b/' + path):
            patch += line if line.endswith('\n') else line + '\n\\ No newline at end of file\n'
    return patch


def generate(output, revision, rows):
    if not re.fullmatch('[a-f0-9]{40}', revision):
        raise ValueError('Expected a reviewed 40-character action SHA')
    workflow = (ROOT / 'consumer.yml.tmpl').read_text().replace('@REVISION', '@' + revision)
    output.mkdir(parents=True, exist_ok=False)
    with (output / 'inventory.csv').open('w', newline='') as log:
        writer = csv.writer(log)
        writer.writerow(['repository', 'base', 'commit', 'fork', 'coverage', 'patch'])
        for repo, ref, files in rows:
            if repo['visibility'] != 'public':
                raise ValueError('Public repositories only')
            name = repo['name']
            mode, updates = changes(repo, ref, files, workflow)
            patch = ''
            if updates:
                patch = name.lstrip('.') + '.patch'
                (output / patch).write_text(diff(files, updates))
            writer.writerow([name, ref and ref['name'], ref and ref['target']['oid'],
                             repo['fork'], mode, patch])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('revision')
    parser.add_argument('output', type=pathlib.Path)
    args = parser.parse_args()
    generate(args.output, args.revision, inventory())
