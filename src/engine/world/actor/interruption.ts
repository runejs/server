/**
 * What a player did on their own initiative that interrupts their weak scripts.
 *
 * The queue specification (`docs/queue.md`) lists the interruptions: moving, interacting with an entity or a
 * tile, using an item in the inventory, and opening or closing an interface. Movement an action scripts for
 * the player, such as walking to a tree before chopping it, is not one of them.
 *
 * @see {@link https://osrs-docs.com/docs/mechanics/queues/#weak}
 */
export type Interruption = 'movement' | 'interaction' | 'item' | 'interface';

export const INTERRUPTION_REASONS: { [key in Interruption]: string } = {
    movement: 'Movement interrupted action',
    interaction: 'Interaction interrupted action',
    item: 'Item use interrupted action',
    interface: 'Interface change interrupted action',
};
