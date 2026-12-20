import React from 'react';
import { PageHeader } from '../../components/page/PageHeader.jsx';
import { PageHeaderControls } from './PageHeaderControls.jsx';

export function PageHeaderPreview({ page, onIconChange, actionsButton, coverActions, hasCover }) {
  return (
    <PageHeader
      title={page.title}
      controls={<PageHeaderControls page={page} actionsButton={actionsButton}
        coverActions={coverActions} hasCover={hasCover}
        onIconChange={choice => onIconChange(choice?.type === 'emoji' ? { emoji: choice.emoji }
          : choice ? { image: choice } : {})} />}
    />
  );
}
