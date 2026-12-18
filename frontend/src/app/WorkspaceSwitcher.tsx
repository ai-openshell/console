import { useState } from 'react';
import {
  Divider,
  MenuToggle,
  Select,
  SelectList,
  SelectOption,
} from '@patternfly/react-core';

import { useI18n } from '../i18n';

type WorkspaceSwitcherProps = {
  workspaceNames: string[];
  // The workspace the navigation is in; none on the list of workspaces.
  selected?: string;
  onSelect: (value: string) => void;
  // The list of workspaces, the last entry of the menu.
  onShowAll: () => void;
};

const ALL = '\u0000all';

// A plain select: the workspace on the toggle, the workspaces in the menu,
// and the list of them at the bottom.
const WorkspaceSwitcher: React.FC<WorkspaceSwitcherProps> = ({
  workspaceNames,
  selected,
  onSelect,
  onShowAll,
}) => {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);

  return (
    <Select
      isOpen={isOpen}
      selected={selected}
      onSelect={(_event, value) => {
        setOpen(false);
        if (value === ALL) onShowAll();
        else onSelect(String(value));
      }}
      onOpenChange={setOpen}
      isScrollable
      toggle={(ref) => (
        <MenuToggle
          ref={ref}
          isFullWidth
          isExpanded={isOpen}
          onClick={() => setOpen((open) => !open)}
          aria-label={t('nav.workspace')}
          data-testid="workspace-switcher"
        >
          {selected ?? t('nav.selectWorkspace')}
        </MenuToggle>
      )}
    >
      <SelectList>
        {workspaceNames.map((name) => (
          <SelectOption
            key={name}
            value={name}
            data-testid={`workspace-option-${name}`}
          >
            {name}
          </SelectOption>
        ))}
      </SelectList>
      <Divider />
      <SelectList>
        <SelectOption value={ALL} data-testid="workspace-switcher-all">
          {t('nav.allWorkspaces')}
        </SelectOption>
      </SelectList>
    </Select>
  );
};

export default WorkspaceSwitcher;
