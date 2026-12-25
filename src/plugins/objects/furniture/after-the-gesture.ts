import type { Player } from '@engine/world/actor/player/player';

/**
 * A chest, a drawer, a cupboard or a wardrobe opened or shut: the hand goes to it, with its sound, and it moves a tick later, the
 * player held meanwhile. So 113 of the 118 openings and all 24 shuttings that OSRS's recordings have (cap3202 t14291 to t14404 and
 * t14957 to t14969, cap1710 t245), and Lost City 377's chests.rs2 and cupboards.rs2 (`p_delay(0)`). One who leaves the world in that
 * tick has moved nothing.
 */
export const afterTheGesture = async (
    player: Player,
    { animation, sound }: { animation: number; sound?: string },
    moves: () => void,
): Promise<void> => {
    player.playAnimation(animation);
    if (sound !== undefined) {
        player.playSound(sound);
    }
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    moves();
};
