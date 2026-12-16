// What the notes of a release say.
//
// Three parts, in this order:
//
//   the changes   the title of every commit since the previous release, as it
//                 was merged. With a squash merge that is the pull request's
//                 title, which is why CONTRIBUTING.md asks for titles to be
//                 written with care. Commits about CI are left out.
//   the gateways  a "Supported OpenShell gateways" section: the gateway
//                 release line the release is for, the gateway release it is
//                 built on and tested against, and the SDK.
//   the artifacts an "Artifacts" section: the image and the chart the release
//                 publishes, with what its values need and an install line. The notes are written
//                 before either exists, so they name the image by its tag;
//                 once the image is tagged, publish.yml's record-artifacts
//                 job adds its digest (record-artifacts.mjs, withImageDigest).
//
// cut-release.mjs reads the repository and calls releaseNotes(). The line
// comes from scripts/gateway-range.mjs at release time, so the claim is the
// one the compat job proved for the commit being released.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { PINS_FILE, deriveGatewayLine, formatLine, lineOfLanes } from '../gateway-range.mjs';

const HEADER = /^(?<type>\w+)(?:\((?<scope>[^)]*)\))?!?: /;
const CI = 'ci';

/**
 * Is this commit about CI, going by its title: `ci: …`, or any type with the
 * scope `ci`?
 *
 * Such a commit is left out of the notes. A change to a workflow, or to the
 * scripts CI and the release pipeline run, alters nothing in the image, so
 * listing it would tell a reader of the notes something about the release
 * that is not true.
 */
export function isCiCommit(subject) {
  const header = HEADER.exec(subject)?.groups;
  return Boolean(header) && (header.type === CI || header.scope === CI);
}

/**
 * The line a pins document declares, in either shape: one pinned release, or
 * a list of lanes, which a tag pushed back from an old clone can still point
 * at. Null when it is neither.
 */
export function lineDeclaredBy(pins) {
  try {
    return deriveGatewayLine(pins).line;
  } catch {
    return lineOfLanes(pins);
  }
}

/**
 * What the commit a tag points at declared, or null when it cannot be known:
 * no such tag, or a commit whose pins file is missing or declares no line.
 */
export function declaredAtTag(tag, cwd) {
  if (!tag) {
    return null;
  }
  try {
    const pins = execFileSync('git', ['show', `${tag}:${PINS_FILE}`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const line = lineDeclaredBy(JSON.parse(pins));
    return line ? { line } : null;
  } catch {
    return null;
  }
}

/** https://github.com/owner/repo, from package.json rather than from the (credentialed) push URL. */
export function repositoryUrl(pkgPath) {
  try {
    const { repository } = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const url = typeof repository === 'string' ? repository : repository?.url;
    return url ? url.replace(/^git\+/, '').replace(/\.git$/, '') : null;
  } catch {
    return null;
  }
}

/**
 * The changes in a release: one line per commit since the previous release,
 * oldest first, each with the title it was merged under.
 *
 * Without a previous release there is nothing to compare with, and the whole
 * history is not a list of changes anybody can read, so a fixed sentence says
 * so instead.
 *
 * @param {object} input
 * @param {{sha: string, subject: string}[]} input.commits  every commit since the previous release, oldest first
 * @param {string | null} input.previousTag                  the previous release, or null when there is none
 * @param {string} input.tag                                 the release being cut
 * @param {string | null} input.repoUrl                      https://github.com/owner/repo, for links
 */
export function changesNotes({ commits, previousTag, tag, repoUrl }) {
  if (!previousTag) {
    return [
      '### Changes',
      '',
      'No earlier release exists to compare this one with, so its changes are not listed.',
    ].join('\n');
  }

  const lines = [`### Changes since ${previousTag}`, ''];
  const listed = commits.filter((commit) => !isCiCommit(commit.subject));
  if (commits.length === 0) {
    lines.push(`No commits since ${previousTag}.`);
  } else if (listed.length === 0) {
    lines.push(`Nothing is listed: every commit since ${previousTag} is about CI.`);
  } else {
    for (const { sha, subject } of listed) {
      const short = sha.slice(0, 7);
      lines.push(`- ${subject} (${repoUrl ? `[${short}](${repoUrl}/commit/${sha})` : short})`);
    }
  }
  if (repoUrl) {
    lines.push('', `[Everything between ${previousTag} and ${tag}](${repoUrl}/compare/${previousTag}...${tag})`);
  }
  return lines.join('\n');
}

export function supportedGatewaysNotes({ declared, previous, previousTag, readmeUrl }) {
  const lines = [
    '### Supported OpenShell gateways',
    '',
    `**${formatLine(declared.line)}**, tested on ${declared.release}, ` +
      `built against OpenShell Go SDK \`${declared.sdk}\`.`,
    '',
  ];

  // Moving to another line breaks a running installation that stays on the old
  // one, so a change is called out rather than left to a diff of two release
  // pages.
  if (previous && previous.line !== declared.line) {
    lines.push(
      `> **The supported gateway release line changed in this release.** ${previousTag} supported ${formatLine(previous.line)}.`,
      '',
    );
  }

  const compatibility = readmeUrl ? `[Compatibility](${readmeUrl})` : 'Compatibility in the README';
  lines.push(
    `This release is for the gateway ${formatLine(declared.line)} release line: any patch release of ` +
      'it, and any pre-release or rebuild of one. The release named above is the one this commit ' +
      'is built on and passed the compatibility suite against. A gateway on another release line is not supported ' +
      `by this release; see ${compatibility} for which dashboard to run instead.`,
  );
  return lines.join('\n');
}

export const IMAGE = 'quay.io/ai-openshell/console';
export const CHART = 'oci://quay.io/ai-openshell/charts/console';
/**
 * The install guide a release has: docs/install-kubernetes.md from 0.1.6 on,
 * docs/install.md before, which the releases record-artifacts.mjs backfills
 * (0.1.4, 0.1.5) still have. It goes by the version rather than by reading the
 * tag, because publish.yml checks out the released commit without its tags.
 */
export function installGuidePath(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  const before016 = major === 0 && (minor === 0 || (minor === 1 && patch < 6));
  return before016 ? 'docs/install.md' : 'docs/install-kubernetes.md';
}
// The guide as of the release, so the steps match the chart it names.
const installGuide = (version) => `https://github.com/ai-openshell/console/blob/v${version}/${installGuidePath(version)}`;
const ARTIFACTS_HEADING = '### Artifacts';

/**
 * Where a release is published: its image and its chart.
 *
 * @param {object} input
 * @param {string} input.version              X.Y.Z, without the v
 * @param {string | null} [input.imageDigest] sha256:…, once the image is tagged
 */
export function artifactsNotes({ version, imageDigest = null }) {
  const image = imageDigest ? `\`${IMAGE}:${version}@${imageDigest}\`` : `\`${IMAGE}:${version}\``;
  return [
    ARTIFACTS_HEADING,
    '',
    `- Image: ${image}${imageDigest ? '' : ' (the digest is added here once the image is tagged)'}`,
    `- Helm chart: \`${CHART}\`, version \`${version}\``,
    '',
    // The chart does not install with its defaults: it needs the OIDC issuer the
    // gateway trusts and a Secret holding the client and cookie secrets, so the
    // command names a values file and the text says what goes in it.
    `The chart needs your values before it installs: \`oidc.issuer\`, the same issuer as the gateway's ` +
      `\`server.oidc.issuer\`, and a Secret \`console-oidc\` with the keys \`client-secret\` and ` +
      `\`cookie-secret\`. [Installing on Kubernetes](${installGuide(version)}) has every step.`,
    '',
    '```sh',
    `helm upgrade --install console ${CHART} \\`,
    `  --version ${version} --namespace openshell -f values.yaml`,
    '```',
  ].join('\n');
}

/**
 * A release body with its Artifacts section naming the image by digest.
 *
 * The section the notes were written with is replaced; a body without one
 * (a release cut before the section existed) gets it at the end. Everything
 * else in the body is left as it is, so a hand edit to the notes survives.
 */
export function withImageDigest(body, { version, imageDigest }) {
  if (!/^sha256:[0-9a-f]{64}$/.test(imageDigest ?? '')) {
    throw new Error(`not an image digest: ${imageDigest}`);
  }
  const section = artifactsNotes({ version, imageDigest });
  const lines = (body ?? '').replace(/\s+$/, '').split('\n');
  const start = lines.findIndex((line) => line.trim() === ARTIFACTS_HEADING);
  if (start === -1) {
    const text = lines.join('\n');
    return `${text ? `${text}\n\n` : ''}${section}\n`;
  }
  let end = lines.findIndex((line, i) => i > start && /^#{1,3} /.test(line));
  if (end === -1) {
    end = lines.length;
  }
  const before = lines.slice(0, start).join('\n').replace(/\s+$/, '');
  const after = lines.slice(end).join('\n');
  return `${before ? `${before}\n\n` : ''}${section}\n${after ? `\n${after}\n` : ''}`;
}

/**
 * The whole body of a release.
 *
 * @param {object} input
 * @param {string} input.tag                                 the release being cut, such as "v0.1.4"
 * @param {string | null} input.previousTag                  the previous release in this commit's history
 * @param {{sha: string, subject: string}[]} input.commits   every commit since it, oldest first
 * @param {{line: string, release: string, sdk: string}} input.declared  what this commit's pins declare
 * @param {{line: string} | null} input.previous             what the previous release declared, when that is known
 * @param {string | null} input.repoUrl                      https://github.com/owner/repo, for links
 */
export function releaseNotes({ tag, previousTag, commits, declared, previous, repoUrl }) {
  return [
    changesNotes({ commits, previousTag, tag, repoUrl }),
    '',
    supportedGatewaysNotes({
      declared,
      previous,
      previousTag,
      // Link the README as of this release: its Compatibility section states the
      // same line, and stays right for this version after main has moved on.
      readmeUrl: repoUrl ? `${repoUrl}/blob/${tag}/README.md#compatibility` : null,
    }),
    '',
    artifactsNotes({ version: tag.replace(/^v/, '') }),
    '',
  ].join('\n');
}
