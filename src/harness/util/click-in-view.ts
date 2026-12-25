import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';

/**
 * Clicks an option on something in the scene, turning the camera a little at a time until the client offers it: a
 * rope hanging high over a pit or a log lying flat is clickable only from some angles, as a player finds. The world
 * ticks between turns, since a client turning its camera for hundreds of loops while no tick comes takes its
 * connection for dropped and logs in again.
 */
export const clickInView = async (player: PlayerChannel, time: Lockstep, ref: string, option: string): Promise<void> => {
    // From a high pitch down, at heading after heading until the camera has come full circle (the client's yaw runs
    // 0 to 2047)
    let turned = 0;
    let yaw = (await player.camera('up', 80)).yaw;
    while (turned < 2048) {
        for (let step = 0; step < 12; step++) {
            await time.advance(1);
            const menu = await player.menuFor(ref).catch(() => null);
            // With something held out to use, the client names it: "Use Brass key with"
            const offered = menu?.options.find(each => each === option || (option === 'Use' && each.startsWith('Use ')));
            if (offered) {
                await player.click(ref, offered);
                return;
            }
            await player.camera('down', 15);
        }
        await time.advance(1);
        const next = (await player.camera('left', 25)).yaw;
        const moved = Math.abs(next - yaw) % 2048;
        turned += Math.max(1, Math.min(moved, 2048 - moved));
        yaw = next;
        await time.advance(1);
        await player.camera('up', 80);
    }
    throw new Error(`${option} is not offered for ${ref} from any angle tried`);
};

/** How far about a tile, and how far above it, something thin is looked for, in pixels. */
const ASIDE = 90;
const ABOVE = 200;
/** Closer than a rope is wide, and than its knots are high. */
const STEP_ASIDE = 3;
const STEP_UP = 15;
const HEADINGS = 6;

/**
 * Clicks an option on something thin over a tile, by going over that part of the view with the mouse until the client offers it: the rope
 * of a swing six tiles long, which hangs over the middle of them, or the rim of an arch about a door. Pointing at such an object by its
 * own tile never finds it. The option may be the whole line of the menu, where something else there has the same option.
 */
export const clickThin = async (
    player: PlayerChannel,
    time: Lockstep,
    { x, y }: { x: number; y: number },
    option: string,
): Promise<void> => {
    for (let heading = 0; heading < HEADINGS; heading++) {
        await time.advance(1);
        const below = await player.menuFor(`tile:${x},${y}`).catch(() => null);
        for (let aside = 0; below && aside <= ASIDE; aside += STEP_ASIDE) {
            for (const dx of aside ? [-aside, aside] : [0]) {
                for (let up = 0; up <= ABOVE; up += STEP_UP) {
                    const at = [below.screen.x + dx, below.screen.y - up] as const;
                    const offered = await player.menuAt(...at).catch(() => null);
                    if (offered?.menu.some(row => row.option === option || row.text === option)) {
                        await player.menuPick(...at, option);
                        return;
                    }
                }
            }
        }
        await player.camera('left', 50);
    }
    throw new Error(`${option} is offered nowhere over ${x},${y}`);
};
