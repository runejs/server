/**
 * What an interface of the cache is made of, by number. One stored as a single file (the pack, the panels beside the bank, a shop and a
 * trade, the fades) has no children of its own in the filestore: it is itself its only one, number 0, as the client counts it.
 */
export const childrenOf = <Child extends object>(widget: Child | { children?: Record<string, Child> }): Record<string, Child> =>
    'children' in widget && widget.children ? widget.children : { 0: widget as Child };
