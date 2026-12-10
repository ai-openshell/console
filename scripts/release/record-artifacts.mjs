// Name the released image by digest in the notes of its GitHub release.
//
//   node scripts/release/record-artifacts.mjs --tag v0.1.6 --digest sha256:…
//
// cut-release.mjs writes the notes before the image is tagged, so their
// Artifacts section names the image by tag only. publish.yml runs this once
// tag-image and publish-chart are done, with the digest the release tag
// resolves to. It also backfills a release cut before the section existed:
// run it by hand with that release's tag and digest.
//
// Needs `gh` signed in with permission to edit the repository's releases
// (GH_TOKEN, GH_REPO in a workflow).
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

import { withImageDigest } from "./release-notes.mjs";

const { values } = parseArgs({
  options: {
    tag: { type: "string" },
    digest: { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});

if (!/^v\d+\.\d+\.\d+$/.test(values.tag ?? "")) {
  console.error(
    `usage: record-artifacts.mjs --tag vX.Y.Z --digest sha256:… [--dry-run] (got tag ${values.tag})`,
  );
  process.exit(2);
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });
const body = JSON.parse(
  gh("release", "view", values.tag, "--json", "body"),
).body;
const notes = withImageDigest(body, {
  version: values.tag.slice(1),
  imageDigest: values.digest,
});

if (values["dry-run"]) {
  process.stdout.write(notes);
} else if (notes === body) {
  console.log(`${values.tag}: the notes already name the image by digest.`);
} else {
  execFileSync("gh", ["release", "edit", values.tag, "--notes-file", "-"], {
    input: notes,
    stdio: ["pipe", "inherit", "inherit"],
  });
  console.log(`${values.tag}: the notes now name ${values.digest}.`);
}
