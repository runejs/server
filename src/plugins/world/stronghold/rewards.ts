import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { unlockEmote } from '@plugins/buttons/player-emotes.plugin';

/** What each floor of the Stronghold of Security keeps in its treasure room: coins and an emote, once. */
export interface Reward {
    floor: string;
    /** What it does as it is opened. */
    opens: string;
    coins: number;
    jingle: string;
    /** The emote, by our name and by the one it is told by. */
    emote: { key: string; name: string };
    /** Whether it gives back what is lost of hitpoints and of every other level. */
    restores?: boolean;
}

/** Coins and emotes by tip.it's guide of July 2006; the words, the sound and the jingles recorded (OSRS). */
export const GIFT_OF_PEACE: Reward = {
    floor: 'war',
    opens: 'The box hinges creak and appear to be forming audible words....',
    coins: 2000,
    jingle: 'rs:jingle_157',
    emote: { key: 'FLAP', name: 'Flap' },
};

export const GRAIN_OF_PLENTY: Reward = {
    floor: 'famine',
    opens: 'The grain shifts in the sack, sighing audible words....',
    coins: 3000,
    jingle: 'rs:jingle_179',
    emote: { key: 'FACEPALM', name: 'Slap Head' },
};

export const BOX_OF_HEALTH: Reward = {
    floor: 'pestilence',
    opens: 'The box hinges creak and appear to be forming audible words....',
    coins: 5000,
    jingle: 'rs:jingle_177',
    emote: { key: 'IDEA', name: 'Idea' },
    restores: true,
};

const COINS = 'rs:coins';
const CREAK_SOUND = 'rs:sound/sos_creaks';

const rewards = (player: Player): string[] => player.savedMetadata.strongholdRewards ?? [];

export const noteReward = (player: Player, floor: string): void => {
    if (!hasReward(player, floor)) {
        player.savedMetadata.strongholdRewards = [...rewards(player), floor];
    }
};

export const hasReward = (player: Player, floor: string): boolean => rewards(player).includes(floor);

/**
 * Who may have a reward: everybody.
 *
 * UNVERIFIED (SOS-16): in 2006 "players need to have password recovery questions set" (the RuneScape wiki, 3 November 2006), which our
 * accounts do not have. The operator's word would settle whether anything stands in for them; the condition belongs here.
 */
export const mayBeRewarded = (_player: Player): boolean => true;

/**
 * Hitpoints and stats, by tip.it's guide of July 2006.
 *
 * UNVERIFIED (SOS-14): that Prayer is among them. A film of somebody with prayer spent would settle it.
 */
const restoreLevels = (player: Player): void =>
    player.skills.values.forEach(({ level, exp }, skill) => {
        const full = player.skills.getLevelForExp(exp);
        if (level < full) {
            player.skills.setLevel(skill, full);
            player.outgoingPackets.updateSkill(skill, full, exp);
        }
    });

/**
 * UNVERIFIED (SOS-12): the refusal for want of room is 2009scape's. A film of it would settle it.
 */
export const claim =
    ({ floor, opens, coins, jingle, emote, restores }: Reward): objectInteractionActionHandler =>
    async ({ player }) => {
        if (hasReward(player, floor)) {
            await dialogue([player], [text => 'You have already claimed your reward from this level.']);
            return;
        }
        if (!mayBeRewarded(player)) {
            return;
        }
        player.playSound(CREAK_SOUND);
        if (!(await dialogue([player], [text => opens]))) {
            return;
        }
        if (!player.giveItem({ itemId: gameId(COINS), amount: coins })) {
            player.sendMessage("You don't have enough inventory space.");
            return;
        }
        noteReward(player, floor);
        unlockEmote(player, emote.key);
        if (restores) {
            restoreLevels(player);
            player.sendMessage('You feel refreshed and renewed.');
        }
        player.music.jingle(jingle);
        await dialogue(
            [player],
            [
                text =>
                    `...congratulations adventurer, you have been deemed worthy of this reward. You have also unlocked the ${emote.name} emote!`,
            ],
        );
    };
