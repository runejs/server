import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';

/**
 * Clicks an option on something in the scene, turning the camera a little at a time until the client offers it: a
 * rope hanging high over a pit or a log lying flat is clickable only from some angles, as a player finds. The world
 * ticks between turns, since a client turning its camera for hundreds of loops while no tick comes takes its
 * connection for dropped and logs in again.
 */
export const clickInView = async (player: PlayerChannel, time: Lockstep, ref: string, option: string): Promise<void> => {
    // From a high pitch down, then from other headings round about
    for (let heading = 0; heading < 4; heading++) {
        await player.camera('up', 80);
        for (let step = 0; step < 8; step++) {
            await time.advance(1);
            const offered = await player.menuFor(ref).then(
                menu => menu.options.includes(option),
                () => false,
            );
            if (offered) {
                await player.click(ref, option);
                return;
            }
            await player.camera('down', 15);
        }
        await time.advance(1);
        await player.camera('left', 40);
    }
    throw new Error(`${option} is not offered for ${ref} from any angle tried`);
};
