type Closer = () => Promise<boolean>;

let owner: string | null = null;
let closeCurrent: Closer | null = null;
let closing: Promise<boolean> | null = null;

function closeOwner(): Promise<boolean> {
  if (closing) return closing;
  const previous = closeCurrent;
  const id = owner;
  if (!previous || !id) return Promise.resolve(true);
  closing = previous()
    .then((ok) => {
      if (ok && owner === id && closeCurrent === previous) {
        owner = null;
        closeCurrent = null;
      }
      return ok;
    })
    .finally(() => {
      closing = null;
    });
  return closing;
}

export function dismissPopup(): Promise<boolean> {
  return closeOwner();
}

export async function claimPopup(next: string, close: Closer): Promise<boolean> {
  if (closing) {
    const closed = await closing;
    if (!closed) return false;
  }
  if (owner === next) {
    closeCurrent = close;
    return true;
  }
  const closed = await closeOwner();
  if (!closed) return false;
  owner = next;
  closeCurrent = close;
  return true;
}

export function releasePopup(id: string): void {
  if (owner !== id) return;
  owner = null;
  closeCurrent = null;
}
