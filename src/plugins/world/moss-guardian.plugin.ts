import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { npcMagicRoll, npcMeleeRoll, resolveMelee, resolveSwing } from '@plugins/combat/core/rolls';
import { npcSoundsOf, playFightSound } from '@plugins/combat/core/sounds';
import { SPLASH_GRAPHIC } from '@plugins/combat/core/spells';

/**
 * The Moss Guardians of Glarial's Tomb: a blow against the player's melee defence and, where that fails, the same damage
 * against their magic defence, with a magic splash over them each time (the OSRS wiki, Moss Guardian; tip.it, October 2006:
 * "hits with both magic and melee at the same time").
 */
const GUARDIAN = 'rs:moss_giant:1681';
const SPLASH_HEIGHT = 124;

const strikes: npcAttackActionHandler = ({ npc, target, replace }) => {
    replace(async () => {
        const details = npcDetailsOf(npc);
        npc.playAnimation(details!.combat!.attacks![0].animation!);
        playFightSound([target], npcSoundsOf(npc).attack);
        const roll = npcMeleeRoll(npc);
        const blow = await resolveMelee(npc, target, roll);
        const hit = blow.accurate ? blow : await resolveSwing(npc, target, npcMagicRoll(npc, roll.maxHit), 'magic', 0);
        target.playGraphics({ id: SPLASH_GRAPHIC, delay: 0, height: SPLASH_HEIGHT });
        queueHit(target, hit);
        showBlock(target);
    });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:moss_guardian',
    hooks: [{ type: 'npc_attack', npcs: GUARDIAN, handler: strikes }],
};

export default plugin;
