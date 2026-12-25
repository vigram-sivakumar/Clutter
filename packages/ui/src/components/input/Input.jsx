import React from 'react';
import { forwardRef, useLayoutEffect, useRef } from "react";
import { isSequentialFocusEntry, trackInputModality } from "../../interaction/inputModality";
function mergeRefs(...refs) {
  return (node) => {
    for (const ref of refs) {
      if (!ref) {
        continue;
      }
      if (typeof ref === "function") {
        ref(node);
      } else {
        ref.current = node;
      }
    }
  };
}
export const Input = forwardRef(
  ({
    leading,
    trailing,
    hasBackground = true,
    hasBorder = true,
    multiline = false,
    size = "default",
    className,
    onFocus,
    ...inputProps
  }, ref) => {
    const hasLeadingOnly = Boolean(leading) && !trailing;
    const hasTrailingOnly = Boolean(trailing) && !leading;
    const hasNoIcon = !leading && !trailing;
    const wrapperClassName = [
      "input",
      hasBackground && "input--background",
      hasBorder && "input--border",
      !hasBackground && "input--plain",
      size === "large" && "input--large",
      multiline && "input--multiline",
      hasLeadingOnly && "input--has-leading",
      hasTrailingOnly && "input--has-trailing",
      hasNoIcon && "input--no-icon",
      className
    ].filter(Boolean).join(" ");
    const autoGrowRef = useRef(null);
    useLayoutEffect(trackInputModality, []);
    function handleFocus(event) {
      const field = event.currentTarget;
      if (isSequentialFocusEntry(event.nativeEvent) && !field.readOnly && !field.disabled && field.selectionStart !== null) {
        const end = field.value.length;
        field.setSelectionRange(end, end);
      }
      onFocus?.(event);
    }
    useLayoutEffect(() => {
      if (!multiline) {
        return;
      }
      const element = autoGrowRef.current;
      if (!element) {
        return;
      }
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    });
    return <div className={wrapperClassName}>
        {leading && <div className="input__leading">{leading}</div>}

        {multiline ? <textarea
      ref={mergeRefs(ref, autoGrowRef)}
      className="input__field"
      rows={3}
      {...inputProps}
      onFocus={handleFocus}
    /> : <input ref={ref} className="input__field" {...inputProps} onFocus={handleFocus} />}

        {trailing && <div className="input__trailing">{trailing}</div>}
      </div>;
  }
);
Input.displayName = "Input";
