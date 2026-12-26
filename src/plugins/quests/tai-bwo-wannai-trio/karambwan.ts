import { type Food, setCooksChoice } from '@plugins/skills/cooking/cooking';
import { askWithPictures } from '@plugins/skills/cooking/gnome/cut-fruit.plugin';
import { cooksKarambwanWell } from './at-home';
import { RAW_KARAMBWAN } from './stages';

/**
 * Whoever Tiadeche has taught is asked how a karambwan is to be cooked; everybody else cooks it poorly. The box is Lost City 289's
 * (cooking.rs2), the level and the experience Jagex's manual of 2 November 2006 (article 2049). That it is Tiadeche who teaches it is by his own
 * words, and by Salmoneus' guide of 7 November 2006; Lost City asks for Tinsay's reward instead.
 *
 * UNVERIFIED (CQ-109): its line, which is that of every other fish. A recording of one cooked by hand would settle it.
 */
const THOROUGHLY: Partial<Food> = {
    cooked: 'rs:cooked_karambwan',
    level: 30,
    experience: 190,
    messages: { cooked: 'You successfully cook a karambwan.', burnt: 'You accidentally burn the karambwan.' },
};

setCooksChoice(RAW_KARAMBWAN, async (player, poorly) => {
    if (!cooksKarambwanWell(player)) {
        return poorly;
    }
    const choice = await askWithPictures(player, 'How would you like to cook your karambwan?', [
        { item: poorly.cooked!, words: 'Poorly' },
        { item: THOROUGHLY.cooked!, words: 'Thoroughly' },
    ]);
    if (choice === null) {
        return null;
    }
    return choice === 0 ? poorly : { ...poorly, ...THOROUGHLY };
});
