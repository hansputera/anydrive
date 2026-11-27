'use client';

const GUARD_KEY = '__anydriveDomGuard';

/**
 * Chrome's page translator replaces React-managed text nodes with <font>
 * wrappers. React later reconciles against nodes that are no longer children
 * and throws NotFoundError from removeChild/insertBefore, which unmounts the
 * page into the error boundary. Ignore detached-node calls so translating the
 * page cannot take the app down; calls with a valid parent behave normally.
 */
export function installDomReconciliationGuard(): void {
  if (typeof window === 'undefined') return;
  const scope = window as typeof window & { [GUARD_KEY]?: boolean };
  if (scope[GUARD_KEY]) return;
  scope[GUARD_KEY] = true;

  const removeChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (this: Node, child: Node): Node {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child);
  } as typeof Node.prototype.removeChild;

  const insertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (this: Node, node: Node, reference: Node | null): Node {
    if (reference && reference.parentNode !== this) return node;
    return insertBefore.call(this, node, reference);
  } as typeof Node.prototype.insertBefore;
}
