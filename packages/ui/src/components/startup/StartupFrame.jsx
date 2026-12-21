import React from 'react';
import { Spinner } from '../spinner/Spinner';

export function StartupFrame({ error }) {
  return (
    <div className="startup-frame">
      {error ? (
        <p className="startup-frame__message" role="alert">{error}</p>
      ) : (
        <Spinner label="Opening Clutter…" />
      )}
    </div>
  );
}
