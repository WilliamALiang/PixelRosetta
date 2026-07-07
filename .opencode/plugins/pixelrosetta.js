/**
 * PixelRosetta plugin for OpenCode.ai.
 *
 * Registers the PixelRosetta skills directory and injects a small bootstrap
 * hint so agents prefer the plugin's MCP/CLI workflow instead of hand-rolling
 * Sketch parsing or UI repair logic.
 */

import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pixelRosettaRoot = path.resolve(__dirname, '../..');
const pixelRosettaSkillsDir = path.join(pixelRosettaRoot, 'skills');

let bootstrapInjected = false;

export const PixelRosettaPlugin = async () => {
  return {
    config: async (config) => {
      config.skills = config.skills || {};
      config.skills.paths = config.skills.paths || [];
      if (!config.skills.paths.includes(pixelRosettaSkillsDir)) {
        config.skills.paths.push(pixelRosettaSkillsDir);
      }
    },

    'experimental.chat.messages.transform': async (_input, output) => {
      if (bootstrapInjected || !output.messages.length) {
        return;
      }

      const firstUser = output.messages.find((message) => message.info.role === 'user');
      if (!firstUser || !firstUser.parts.length) {
        return;
      }

      const ref = firstUser.parts[0];
      firstUser.parts.unshift({
        ...ref,
        type: 'text',
        text: [
          '<PIXELROSETTA_PLUGIN>',
          'PixelRosetta is available for Sketch-to-code and UI fidelity workflows.',
          'Prefer PixelRosetta skills, MCP tools, or `node ./src/cli.js` artifacts before manually implementing Sketch parsing, component mapping, theme analysis, or guarded repair logic.',
          `Plugin root: ${pixelRosettaRoot}`,
          '</PIXELROSETTA_PLUGIN>'
        ].join('\n')
      });
      bootstrapInjected = true;
    }
  };
};
