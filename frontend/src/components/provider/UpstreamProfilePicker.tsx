import { useMemo } from 'react';
import { Content, Label } from '@patternfly/react-core';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';

import type { ImportProfileRequest, ProviderProfile } from '../../types';
import { parseProfileFile } from '../../utils/profileFile';
import {
  UPSTREAM_PROFILES,
  UPSTREAM_PROFILE_RELEASE,
} from '../../utils/upstreamProfiles';

// One of OpenShell's example profiles, read from the copy built into the
// console.
export type UpstreamProfile = {
  id: string;
  // What reading it gave; a copy the console cannot read is listed but
  // cannot be chosen.
  profile?: ImportProfileRequest;
};

export const upstreamProfiles = (): UpstreamProfile[] =>
  Object.entries(UPSTREAM_PROFILES)
    .map(([id, text]) => ({
      id,
      profile: parseProfileFile(text, 'yaml', `${id}.yaml`).profile,
    }))
    .sort((a, b) =>
      (a.profile?.displayName ?? a.id).localeCompare(
        b.profile?.displayName ?? b.id,
      ),
    );

// SOURCE_CONTROL is "Source control".
const categoryLabel = (category: string): string => {
  const words = category.toLowerCase().split('_');
  return [words[0][0].toUpperCase() + words[0].slice(1), ...words.slice(1)]
    .join(' ')
    .trim();
};

type UpstreamProfilePickerProps = {
  // The profiles the scope already has, to mark the ones it owns.
  existing: ProviderProfile[];
  // The scope the profiles go into: `platform` or `workspace`.
  scopeKind: 'platform' | 'workspace';
  selected: string[];
  onChange: (ids: string[]) => void;
};

// OpenShell's example profiles, to pick from: the ones in the release the
// console is built on, compiled in, so no network is needed.
const UpstreamProfilePicker: React.FC<UpstreamProfilePickerProps> = ({
  existing,
  scopeKind,
  selected,
  onChange,
}) => {
  const all = useMemo(upstreamProfiles, []);
  const owned = new Set(
    existing
      .filter((profile) => profile.scope === scopeKind)
      .map((profile) => profile.id),
  );
  const choosable = all.filter(
    (entry) => entry.profile && !owned.has(entry.id),
  );
  const isChosen = (id: string) => selected.includes(id);
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...selected, id] : selected.filter((other) => other !== id));

  return (
    <>
      <Content component="p" className="pf-v6-u-mb-sm">
        {`Examples from OpenShell ${UPSTREAM_PROFILE_RELEASE}. Their binaries name the paths in OpenShell's community images: if your image installs a tool elsewhere, edit the profile after importing it.`}
      </Content>
      <Table
        aria-label="OpenShell profiles"
        variant="compact"
        data-testid="upstream-profiles"
      >
        <Thead>
          <Tr>
            <Th
              select={{
                onSelect: (_event, on) =>
                  onChange(on ? choosable.map((entry) => entry.id) : []),
                isSelected:
                  choosable.length > 0 &&
                  choosable.every((entry) => isChosen(entry.id)),
                isDisabled: choosable.length === 0,
              }}
              aria-label="Select all"
            />
            <Th width={30}>Profile</Th>
            <Th width={15}>Category</Th>
            <Th width={50}>Description</Th>
          </Tr>
        </Thead>
        <Tbody>
          {all.map((entry, rowIndex) => {
            const isOwned = owned.has(entry.id);
            return (
              <Tr key={entry.id} data-testid={`upstream-profile-${entry.id}`}>
                <Td
                  select={{
                    rowIndex,
                    onSelect: (_event, on) => toggle(entry.id, on),
                    isSelected: isChosen(entry.id),
                    isDisabled: isOwned || !entry.profile,
                  }}
                />
                <Td dataLabel="Profile">
                  {entry.profile?.displayName ?? entry.id}{' '}
                  <span className="pf-v6-u-font-family-monospace pf-v6-u-text-color-subtle">
                    {entry.id}
                  </span>
                  {isOwned && (
                    <Label isCompact className="pf-v6-u-ml-sm">
                      Added
                    </Label>
                  )}
                </Td>
                <Td dataLabel="Category">
                  {entry.profile ? categoryLabel(entry.profile.category) : ''}
                </Td>
                <Td
                  dataLabel="Description"
                  modifier="truncate"
                  title={entry.profile?.description}
                >
                  {entry.profile?.description}
                </Td>
              </Tr>
            );
          })}
        </Tbody>
      </Table>
    </>
  );
};

export default UpstreamProfilePicker;
