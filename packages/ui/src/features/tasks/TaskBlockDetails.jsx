import React from 'react';
import { Progress } from '../../components/progress/Progress.jsx';

/** Optional presentation only. The caller supplies counts; this never reads a task body. */
export function TaskBlockDetails({ progress, children }) {
  return <>
    {progress && <Progress value={progress.value} max={progress.max}
      label={progress.label ?? 'Tasks completed'} />}
    {children}
  </>;
}
