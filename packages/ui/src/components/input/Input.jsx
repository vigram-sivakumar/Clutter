import React, { forwardRef } from 'react';

export const Input = forwardRef(function Input({ leading, ...props }, ref) {
  return (
    <div className={leading ? 'input input--border input--has-leading' : 'input input--border input--no-icon'}>
      {leading && <div className="input__leading" aria-hidden="true">{leading}</div>}
      <input {...props} ref={ref} className="input__field" />
    </div>
  );
});
