import { Testing } from 'projen';
import * as yaml from 'yaml';
import { MonorepoProject } from '../src';

test('assigns only bot PRs to hoegerma and hoegertn by default', () => {
  const project = new MonorepoProject({ name: 'test-monorepo', defaultReleaseBranch: 'main' });

  const out = Testing.synth(project);
  const workflow = yaml.parse(out['.github/workflows/assign-approver.yml']);

  const job = workflow.jobs['assign-bot-pr'];
  expect(job.if).toBe("github.event.pull_request.user.type == 'Bot'");
  expect(job.steps[0].with.script).toContain("assignees: ['hoegerma', 'hoegertn']");
  expect(workflow.jobs['assign-approver'].if).toBeUndefined();
  expect(workflow.jobs['assign-approver'].steps[0].with.script).not.toContain('addAssignees');
});

test('uses custom bot assignees', () => {
  const project = new MonorepoProject({ name: 'test-monorepo', defaultReleaseBranch: 'main', botAssignees: ['octocat'] });

  const out = Testing.synth(project);
  const workflow = yaml.parse(out['.github/workflows/assign-approver.yml']);

  expect(workflow.jobs['assign-bot-pr'].steps[0].with.script).toContain("assignees: ['octocat']");
});

test('does not assign bot PRs if the list is empty', () => {
  const project = new MonorepoProject({ name: 'test-monorepo', defaultReleaseBranch: 'main', botAssignees: [] });

  const out = Testing.synth(project);
  const workflow = yaml.parse(out['.github/workflows/assign-approver.yml']);

  expect(Object.keys(workflow.jobs)).toEqual(['assign-approver']);
});
