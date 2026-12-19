import { RollCheck } from "../../../../../systems/eclipsephase/module/rolls/dice.js";
import { rollRemainingDefences, yieldDefence } from "../../../../../systems/eclipsephase/module/rolls/attacks.js";
import { sensedBodies } from "../../../../../systems/eclipsephase/module/rolls/psi.js";
import { bodyBindingKey } from "../../../../../systems/eclipsephase/module/common/morp-functions.js";
import { waitUntil, withTempActor, seedDice, restoreDice, uniformForFace, suppressDice3d, restoreDice3d } from "../../../../../systems/eclipsephase/module/tests/quench/helpers.js";

// The Ki sleights in a running world, on a scratch scene of 100 pixels to the metre. The scene is
// viewed while the batch runs and removed afterwards; the scene viewed before comes back.
const SCENE = { name: "Quench Ki", width: 3000, height: 3000, padding: 0, grid: { size: 100, distance: 1, units: "m" } };
const SLEIGHTS = "eclipsephase-ki.ki-sleights";

/**
 * A pack item's data, ready to be created anew.
 * @param {String} packId - The compendium
 * @param {String} name - The item's name
 * @returns {Promise<Object>} The data without its id
 */
async function packItem(packId, name) {
  const pack = game.packs.get(packId);
  const data = (await pack.getDocument(pack.index.find(entry => entry.name === name)._id)).toObject();
  delete data._id;
  return data;
}

/**
 * Gives a goon the body a case needs, once its default morph is there.
 * @param {Actor} actor - The goon
 * @param {Object} [options] - synth: a synthmorph; cyberbrain: runs one; frame: a Light Frame (6/4); vest: worn armour of 2/3
 * @returns {Promise<Actor>} The goon
 */
async function embody(actor, { synth = false, cyberbrain = false, frame = false, vest = false } = {}) {
  await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
  const morph = actor.items.get(actor.system.activeMorph);
  if (synth) await morph.update({ "system.type": "synth" });
  const boundTo = bodyBindingKey(actor, morph.id);
  const items = [];
  if (cyberbrain) items.push(foundry.utils.mergeObject(await packItem("eclipsephase.ware", "Cyberbrain"), { "system.boundTo": boundTo }));
  if (frame) items.push(foundry.utils.mergeObject(await packItem("eclipsephase.armor", "Light Frame Armor"), { "system.boundTo": boundTo }));
  if (vest) items.push({ name: "Quench Vest", type: "armor", system: { boundTo, active: true, energy: 2, kinetic: 3 } });
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
  return actor;
}

/**
 * Registers the module's Quench batch.
 * @param {Object} quench - Quench's API
 * @returns {void}
 */
export function registerKiBatch(quench) {
  quench.registerBatch("eclipsephase-ki.sleights", context => {
    const { describe, it, before, after, assert } = context;
    let scene;
    let previous;

    before(async function () {
      this.timeout(30000);
      previous = canvas.scene;
      scene = await Scene.create(SCENE);
      await scene.view();
      await waitUntil(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
    });

    after(async function () {
      this.timeout(30000);
      if (previous) await previous.view();
      if (scene) await scene.delete();
    });

    /**
     * Runs a case with a Ki async in a synthmorph that knows one sleight, and cleans up after it.
     * @param {String} name - The sleight
     * @param {Function} fn - fn({ caster, place, roll, mine })
     * @returns {Promise<void>} Resolves once the case ran and its tokens and cards are gone
     */
    async function withAsync(name, fn) {
      const sleight = await packItem(SLEIGHTS, name);
      const posted = new Set(game.messages.contents.map(message => message.id));
      const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
      const tokens = [];
      suppressDice3d();
      try {
        await withTempActor({ type: "goon", name: "Quench Ki Async", system: { aptitudes: { som: { value: 20 }, wil: { value: 20 } } }, items: [sleight] }, async caster => {
          await embody(caster, { synth: true, cyberbrain: true });
          const itemId = caster.items.find(item => item.name === name).id;
          const place = async data => {
            const made = await scene.createEmbeddedDocuments("Token", data.map(entry => ({ actorLink: true, name: entry.actor.name, actorId: entry.actor.id, x: entry.x, y: entry.y })));
            tokens.push(...made.map(token => token.id));
            await waitUntil(() => tokens.every(id => canvas.tokens.placeables.some(placeable => placeable.document.id === id)), 5000);
          };
          const roll = async (face, target = null) => {
            seedDice([uniformForFace(face, 100)]);
            const presetOptions = { rollMode: "public", usePool: "", globalMod: 0, ...(target ? { preTargets: target.uuid } : {}) };
            await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: itemId, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions }, null, "psiSleight");
          };
          await fn({ caster, place, roll, mine });
        });
      } finally {
        restoreDice3d();
        restoreDice();
        const left = tokens.filter(id => scene.tokens.has(id));
        if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
        const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
        if (all.length) await ChatMessage.deleteDocuments(all);
      }
    }

    describe("Machine Sense around the async", function () {
      it("reaches machines and bodies with a cyberbrain within 10 metres, not a plain biomorph and not the one farther away; its card counts machines", async function () {
        this.timeout(60000);
        const goon = name => ({ type: "goon", name, system: { aptitudes: { som: { value: 15 } } } });
        await withAsync("Machine Sense", ({ caster, place, roll, mine }) => withTempActor(goon("Quench Shell"), shell => withTempActor(goon("Quench Pod"), pod => withTempActor(goon("Quench Flesh"), flesh => withTempActor(goon("Quench Far"), async far => {
          await embody(shell, { synth: true, cyberbrain: true });
          await embody(pod, { cyberbrain: true });
          await embody(flesh);
          await embody(far, { synth: true, cyberbrain: true });
          await place([{ actor: caster, x: 1300, y: 1400 }, { actor: shell, x: 1600, y: 1400 }, { actor: pod, x: 1300, y: 1700 }, { actor: flesh, x: 1000, y: 1400 }, { actor: far, x: 2900, y: 1400 }]);

          await roll(35);
          const sense = () => mine("psiSense")[0];
          await waitUntil(() => sense() && mine("attackDefence").length === 1, 10000);
          const secret = mine("attackDefence")[0];
          assert.sameMembers(secret.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name), ["Quench Shell", "Quench Pod"]);
          assert.include(sense().content, "Machine Sense");

          seedDice([uniformForFace(95, 100), uniformForFace(95, 100)]);
          await rollRemainingDefences(secret);
          await waitUntil(() => Number.isFinite(sense().getFlag("eclipsephase", "psiSense").count), 10000);
          assert.include(sense().content, game.i18n.format("ep2e.chat.attack.sweepFoundMachines", { name: "Quench Ki Async", count: 2 }));
          const attackId = mine("taskCard").map(message => message.getFlag("eclipsephase", "roll")?.targetedAttack).find(Boolean).id;
          await waitUntil(() => sensedBodies(caster, attackId).length === 2, 8000);
          assert.sameMembers(sensedBodies(caster, attackId).map(entry => entry.uuid), [shell.uuid, pod.uuid]);
          assert.isObject(caster.system.additionalSystems.senses.machineSense, "the async has the sense while it lasts");
        })))));
      });
    });

    describe("Fatigue on a body's armour", function () {
      it("takes 4/4 and 2/2 more for the superior success from the target's armour, wherever it comes from, and never more than there is", async function () {
        this.timeout(60000);
        const goon = name => ({ type: "goon", name, system: { aptitudes: { som: { value: 15 } } } });
        const armour = actor => [actor.system.physical.energyArmorTotal, actor.system.physical.kineticArmorTotal];
        await withAsync("Fatigue", ({ caster, place, roll, mine }) => withTempActor(goon("Quench Shell"), shell => withTempActor(goon("Quench Pod"), async pod => {
          await embody(shell, { synth: true, cyberbrain: true, frame: true, vest: true });
          await embody(pod, { cyberbrain: true, vest: true });
          await place([{ actor: caster, x: 1300, y: 1400 }, { actor: shell, x: 1600, y: 1400 }, { actor: pod, x: 1300, y: 1700 }]);
          assert.deepEqual([armour(shell), armour(pod)], [[8, 7], [2, 3]]);

          for (const [target, face] of [[shell, 50], [pod, 35]]) {
            const before = mine("attackDefence").length;
            await roll(face, target);
            await waitUntil(() => mine("attackDefence").length === before + 1, 8000);
            await yieldDefence(mine("attackDefence").at(-1), target.uuid);
            await waitUntil(() => Array.from(target.effects).some(effect => effect.name === "Fatigue"), 8000);
          }
          assert.deepEqual(armour(shell), [2, 1], "6/6 off a frame and a vest of 8/7 together");
          assert.deepEqual(armour(pod), [0, 0], "6/6 off a vest of 2/3: nothing is left, and nothing below that");
        })));
      });
    });
  });
}
