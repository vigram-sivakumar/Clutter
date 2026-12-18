import React, { forwardRef } from 'react';

export const Input = forwardRef(function Input({
  leading, hasBackground = true, hasBorder = true, className, ...props
}, ref) {
  return (
    <div className={[
      'input',
      hasBorder && 'input--border',
      !hasBackground && 'input--plain',
      leading ? 'input--has-leading' : 'input--no-icon',
    ].filter(Boolean).join(' ')}>
      {leading && <div className="input__leading" aria-hidden="true">{leading}</div>}
      <input {...props} ref={ref} className={['input__field', className].filter(Boolean).join(' ')} />
    </div>
  );
});
