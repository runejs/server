import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { LandscapeObject } from '@engine/world/map/landscape-object';
import { onTheirTurn } from '@plugins/objects/doors/walk-through-door';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { dropBalloons } from './balloons';
import { knightsDance, nightlyDance } from './knights';

/**
 * The Party Room's lever: Lost City 377's partyroom.rs2. The menu's three lines and "Balloon Bonanza costs 1000 coins." are on film
 * (Ve5UF8B3BMw, 16 August 2006); the prices since 27 July 2004.
 */
export const LEVER = 'rs:object/2416';
const PULLS = 798;
const LEVER_MOVES = 450;
const LEVER_SOUND = 'rs:sound/lever';

interface Show {
    name: string;
    costs: number;
    /** Why it cannot be had now. */
    refusal?: (player: Player) => string | undefined;
    begins: (player: Player) => void;
}
const BALLOONS: Show = { name: 'Balloon Bonanza', costs: 1000, begins: ({ instance }) => void dropBalloons(instance) };
const KNIGHTS: Show = {
    name: 'Nightly Dance',
    costs: 500,
    refusal: ({ instance }) => (knightsDance(instance) ? 'The party room knights are already here!' : undefined),
    begins: ({ instance }) => void nightlyDance(instance),
};

const pull = async (player: Player, lever: LandscapeObject, { costs, begins }: Show): Promise<void> => {
    await onTheirTurn(player);
    if (coinsHeld(player) < costs) {
        return;
    }
    payCoins(player, costs);
    player.instance.animateGameObject(lever, LEVER_MOVES);
    player.playAnimation(PULLS);
    player.playSound(LEVER_SOUND);
    begins(player);
};

/** What it costs, and for whoever has as much whether they want it: one who has not is told no more. */
const asks = async (player: Player, lever: LandscapeObject, show: Show): Promise<void> => {
    let agreed = false;
    const price: DialogueTree = [text => `${show.name} costs ${show.costs} coins.`];
    if (coinsHeld(player) >= show.costs) {
        price.push(options => titled('Continue?', ['Yes.', [execute(() => (agreed = true))], 'No.', []]));
    }
    await dialogue([player], price);
    if (!agreed) {
        return;
    }
    const refusal = show.refusal?.(player);
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }
    await pull(player, lever, show);
};

export const lever: objectInteractionActionHandler = async ({ player, object }) => {
    let chosen: Show | undefined;
    await dialogue(
        [player],
        [
            options => [
                `${BALLOONS.name}.`,
                [execute(() => (chosen = BALLOONS))],
                `${KNIGHTS.name}.`,
                [execute(() => (chosen = KNIGHTS))],
                `No action.`,
                [],
            ],
        ],
    );
    if (chosen) {
        await asks(player, object, chosen);
    }
};
