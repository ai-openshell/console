import { queueAgentLaunch, takeAgentLaunch } from '../launchIntent';

it('consumes one-time launch instructions once and isolates sandboxes', () => {
  const message = { type: 'start' as const, command: ['opencode'] };
  queueAgentLaunch('team-a', 'one', message);
  expect(takeAgentLaunch('team-a', 'two')).toBeUndefined();
  expect(takeAgentLaunch('team-a', 'one')).toEqual(message);
  expect(takeAgentLaunch('team-a', 'one')).toBeUndefined();
});
