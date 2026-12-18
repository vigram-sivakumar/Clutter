import React from 'react';
export function PageHeader({ title, identity, controls }) {
  return (
    <header className="page-header">
      {(identity || controls) && (
        <div className="page-header__controls">
          {identity}
          {controls}
        </div>
      )}
      <h1 className="page-header__title">{title}</h1>
    </header>
  );
}
