import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { pressSkillChoiceButton, skillChoiceScreen } from './skill-choice';

const press: buttonActionHandler = ({ player, buttonId }) => pressSkillChoiceButton(player, buttonId);

export default {
    pluginId: 'rs:skill_choice',
    hooks: [{ type: 'button', widgetId: skillChoiceScreen().widgetId, handler: press }],
};
