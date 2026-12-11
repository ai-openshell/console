import { useRef, useState } from 'react';
import {
  Button,
  MenuToggle,
  Select,
  SelectList,
  SelectOption,
  TextInputGroup,
  TextInputGroupMain,
  TextInputGroupUtilities,
} from '@patternfly/react-core';
import { TimesIcon } from '@patternfly/react-icons';

import { useI18n } from '../i18n';

type WorkspaceSwitcherProps = {
  workspaceNames: string[];
  // The workspace the navigation is in; none on the list of workspaces.
  selected?: string;
  onSelect: (value: string) => void;
  // Clearing the switcher is the way back to the list of workspaces.
  onClear: () => void;
};

// A typeahead: the workspace in the field, typing filters the list, and the
// clear button leaves the workspace for the list of them.
const WorkspaceSwitcher: React.FC<WorkspaceSwitcherProps> = ({
  workspaceNames,
  selected,
  onSelect,
  onClear,
}) => {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  // What is typed, while something is; the field shows the selection otherwise.
  const [filter, setFilter] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const term = (filter ?? '').trim().toLowerCase();
  const matches = workspaceNames.filter(
    (name) => !term || name.toLowerCase().includes(term),
  );

  const close = () => {
    setOpen(false);
    setFilter(null);
  };
  const choose = (value: string) => {
    close();
    onSelect(value);
  };

  return (
    <Select
      isOpen={isOpen}
      selected={selected}
      onSelect={(_event, value) => choose(String(value))}
      onOpenChange={(open) => (open ? setOpen(true) : close())}
      isScrollable
      toggle={(ref) => (
        <MenuToggle
          ref={ref}
          variant="typeahead"
          isFullWidth
          isExpanded={isOpen}
          onClick={() => setOpen((open) => !open)}
          data-testid="workspace-switcher"
        >
          <TextInputGroup isPlain>
            <TextInputGroupMain
              value={filter ?? selected ?? ''}
              // The typeahead toggle listens on its caret only.
              onClick={() => setOpen(true)}
              onChange={(_event, value) => {
                setFilter(value);
                setOpen(true);
              }}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && matches.length > 0) {
                  event.preventDefault();
                  choose(matches[0]);
                } else if (event.key === 'Escape') {
                  close();
                }
              }}
              placeholder={t('nav.selectWorkspace')}
              innerRef={inputRef}
              role="combobox"
              isExpanded={isOpen}
              aria-controls="workspace-switcher-listbox"
              autoComplete="off"
              inputProps={{
                'aria-label': t('nav.workspace'),
                'data-testid': 'workspace-switcher-input',
              }}
            />
            {(selected || filter) && (
              <TextInputGroupUtilities>
                <Button
                  variant="plain"
                  icon={<TimesIcon />}
                  aria-label={t('nav.clearWorkspace')}
                  data-testid="workspace-switcher-clear"
                  onClick={(event) => {
                    event.stopPropagation();
                    close();
                    onClear();
                    inputRef.current?.blur();
                  }}
                />
              </TextInputGroupUtilities>
            )}
          </TextInputGroup>
        </MenuToggle>
      )}
    >
      <SelectList id="workspace-switcher-listbox">
        {matches.map((name) => (
          <SelectOption
            key={name}
            value={name}
            data-testid={`workspace-option-${name}`}
          >
            {name}
          </SelectOption>
        ))}
        {matches.length === 0 && (
          <SelectOption isDisabled value="">
            {t('nav.noWorkspaceMatches', { filter: filter ?? '' })}
          </SelectOption>
        )}
      </SelectList>
    </Select>
  );
};

export default WorkspaceSwitcher;
