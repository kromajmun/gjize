import { useState } from 'react';

/** État de focus d'un champ, à brancher sur onFocus / onBlur d'un TextInput. */
export function useFocus() {
  const [focused, setFocused] = useState(false);
  return {
    focused,
    focusProps: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
  };
}
