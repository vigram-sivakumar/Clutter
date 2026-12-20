import React from 'react';
import { PageTitleSection } from './PageTitleSection.jsx';

export function PageHeader({ title, controls, className }) {
  return (
    <PageTitleSection
      as="header"
      className={className}
      controls={controls}
      title={<h1 className="page-header__title">{title}</h1>}
    />
  );
}
