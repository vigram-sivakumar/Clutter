import React from 'react';
import { forwardRef } from 'react';

import { Input } from '../input/Input';
import { AppIcon } from '../icon/AppIcon.jsx';

import type { SearchProps } from './Search.types';
import { Button } from '../button/Button';
import { RoundIconButton } from '../button/RoundIconButton';

// forwardRef so a caller can focus the underlying <input> imperatively
// (e.g. PickerList autofocusing search when it opens) — the same
// ref-forwarding Input itself already does; Search previously stopped
// that forwarding chain by being a plain function component.
export const Search = forwardRef<HTMLInputElement, SearchProps>(
  function Search({ onClear, clearButton = 'default', ...inputProps }, ref) {
    const hasValue = Boolean(inputProps.value);

    return (
      <Input
        {...inputProps}
        ref={ref}
        type="search"
        leading={<AppIcon icon="magnifyingGlass" />}
        trailing={
          hasValue && onClear ? (
            clearButton === 'round' ? (
              <RoundIconButton icon="dismiss" aria-label="Clear search" onClick={onClear} />
            ) : (
              <Button
                aria-label="Clear search"
                onClick={onClear}
                isIconOnly
                variant="ghost"
                interaction="subtle"
                size="small"
              >
                <AppIcon icon="dismiss" />
              </Button>
            )
          ) : undefined
        }
      />
    );
  }
);
