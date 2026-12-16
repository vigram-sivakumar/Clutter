import { createContext, useContext } from 'react';
import type { TagDisplayStyle } from '@core/vault/models/Tag';

/** The open Space's presentation preference, never a mutable global. */
export const TagDisplayStyleContext = createContext<TagDisplayStyle>('original');
export const useTagDisplayStyle = () => useContext(TagDisplayStyleContext);
