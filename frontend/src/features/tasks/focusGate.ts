let seenNonce = 0;

export function taskFocusSeen(nonce: number): boolean {
  return nonce === seenNonce;
}

export function takeTaskFocus(nonce: number): void {
  seenNonce = nonce;
}

export function resetTaskFocus(): void {
  seenNonce = 0;
}
