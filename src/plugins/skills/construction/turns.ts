import type { Player } from '@engine/world/actor/player/player';
import { homeOf } from './home';

/** Who has had a go in a game that is played in turns, the last of them last. */
export class Turns {
    private had: Player[] = [];

    /** Whether somebody may go again: not twice running while another who has had a go is still in the house. */
    public mayGo(player: Player): boolean {
        const home = homeOf(player);
        const waits = this.had.at(-1) === player && this.had.some(other => other !== player && homeOf(other) === home);
        if (waits) {
            player.sendMessage("You've just had your turn.");
        }
        return !waits;
    }

    public goes(player: Player): void {
        this.had = [...this.had.filter(other => other !== player), player];
    }
}
