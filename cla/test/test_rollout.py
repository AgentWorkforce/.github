import importlib.util
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('rollout', root / 'rollout.py')
rollout = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rollout)
repo = dict(name='example', archived=False, fork=False, has_pull_requests=True)


class Rollout(unittest.TestCase):
    def test_preserve_fork_instructions_and_repeat_safely(self):
        source = {'CONTRIBUTING.md': 'Upstream license and DCO.\n'}
        fork = dict(repo, fork=True)
        mode, changes = rollout.changes(fork, True, source, 'workflow')
        self.assertEqual(mode, 'check')
        self.assertTrue(changes['CONTRIBUTING.md'].startswith(source['CONTRIBUTING.md']))
        self.assertIn('upstream licenses', changes['CONTRIBUTING.md'])
        self.assertEqual(rollout.changes(fork, True, changes, 'workflow')[1], {})

    def test_exceptions(self):
        self.assertEqual(rollout.changes(repo, None, {}, ''), ('empty', {}))
        self.assertEqual(rollout.changes(dict(repo, archived=True), True, {}, ''), ('archived', {}))
        mode, changes = rollout.changes(dict(repo, has_pull_requests=False), True,
                                        {'CONTRIBUTING.md': 'Issues only'}, 'workflow')
        self.assertEqual(mode, 'manual')
        self.assertNotIn(rollout.WORKFLOW, changes)
        self.assertIn('Maintainers must confirm', changes['CONTRIBUTING.md'])

    def test_existing_workflow_requires_review(self):
        with self.assertRaises(ValueError):
            rollout.changes(repo, True, {rollout.WORKFLOW: 'local'}, 'workflow')
