import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = path.join(ROOT, "src", "packs", "ki-sleights");

/**
 * Every source document of the module's compendium, split into items and folders.
 * @returns {{items: Object[], folders: Object[]}} The documents
 */
function packDocuments() {
  const all = fs.readdirSync(SOURCE)
    .filter(file => file.endsWith(".json"))
    .map(file => ({ file, data: JSON.parse(fs.readFileSync(path.join(SOURCE, file), "utf8")) }));
  return {
    items: all.filter(entry => entry.data.system !== undefined),
    folders: all.filter(entry => entry.data.system === undefined)
  };
}

describe("the Ki sleight compendium", () => {
  const { items, folders } = packDocuments();
  const sleights = items.filter(entry => entry.data.type === "aspect");
  const traits = items.filter(entry => entry.data.type === "traits");

  test("it carries the forty Ki sleights", () => {
    expect(sleights).toHaveLength(40);
  });

  test("every sleight is an aspect belonging to the Ki family", () => {
    const offenders = sleights.filter(entry => entry.data.system.strainFamily !== "ki").map(entry => entry.file);
    expect(offenders).toEqual([]);
  });

  test("every sleight declares a known psi type", () => {
    const known = new Set(["chi", "gamma", "epsilon"]);
    const offenders = sleights.filter(entry => !known.has(entry.data.system.psiType)).map(entry => entry.file);
    expect(offenders).toEqual([]);
  });

  test("it carries the two prerequisite traits the registry points at", () => {
    expect(traits.map(entry => entry.data.name).sort()).toEqual(["Ki I", "Ki II"]);
  });

  test("the traits sit at the compendium root, not in a folder left behind by the core pack", () => {
    expect(traits.every(entry => !entry.data.folder)).toBe(true);
  });

  test("it brings the Chi and Gamma folders at its root, as the Psi pack does", () => {
    expect(folders.map(entry => entry.data.name).sort()).toEqual(["Chi", "Gamma"]);
    expect(folders.every(entry => !entry.data.folder)).toBe(true);
  });

  /**
   * A sleight's source data by its name.
   * @param {String} name - The sleight
   * @returns {Object} The document
   */
  const sleight = name => sleights.find(entry => entry.data.name === name).data;

  test("Machine Sense turns on a sense of its own on the async: like Ego Sense, 10 m around, finding machines and bodies with a cyberbrain", () => {
    const { system, effects } = sleight("Machine Sense");
    expect([system.targetRule, system.duration]).toEqual(["self", "action"]);
    expect(effects).toHaveLength(1);
    expect(effects[0].flags.eclipsephase.visualModifier).toBe(true);
    expect(effects[0].system.changes).toEqual([{
      key: "system.additionalSystems.senses.machineSense", type: "override", priority: null,
      value: expect.objectContaining({ effect: "egoSense", label: "Machine Sense", range: 10, walls: "ignore", targets: "electric", findsInvisible: true })
    }]);
  });

  test("Static Bloom is an unresisted field of 10 m around the async that offers -30 on Infosec and Interface tests to everybody inside", () => {
    const { system, effects } = sleight("Static Bloom");
    expect([system.targetRule, system.affects, system.duration]).toEqual(["self", "both", "sustained"]);
    expect(system.field).toEqual({ active: true, radius: 10, unresisted: true });
    expect(system.rollOptions).toEqual([{ id: "wireless", label: "ep2e.ki.option.staticBloom", value: -30, appliesTo: ["infosec", "interface"] }]);
    expect(effects).toEqual([]);
  });

  test("Fatigue takes 4/4 from the target's armour and 2/2 more per superior success, for minutes", () => {
    const { system, effects } = sleight("Fatigue");
    expect(system.duration).toBe("minutes");
    expect(effects[0].system.changes.map(change => [change.key, change.type, change.value])).toEqual([
      ["system.mods.energyMod", "add", "-4 - 2 * @superior"],
      ["system.mods.kineticMod", "add", "-4 - 2 * @superior"]
    ]);
  });

  test("Jury-Rig offers its target +20 on special skill tests while sustained, Signal Analysis +10 on Infosec, Perceive and Research", () => {
    const jury = sleight("Jury-Rig").system;
    expect([jury.targetRule, jury.affects, jury.duration]).toEqual([undefined, undefined, "sustained"]);
    expect(jury.rollOptions).toEqual([{ id: "juryRig", label: "ep2e.ki.option.juryRig", value: 20, appliesTo: ["special"] }]);
    const signal = sleight("Signal Analysis").system;
    expect(signal.psiType).toBe("chi");
    expect(signal.rollOptions).toEqual([{ id: "signals", label: "ep2e.ki.option.signalAnalysis", value: 10, appliesTo: ["infosec", "perceive", "research"] }]);
  });

  test("Sense Flaws asks whether its target carries Ki or is an exsurgent, and tells the async", () => {
    const { system } = sleight("Sense Flaws");
    expect(system.landingRule).toBe("query");
    expect(system.query).toEqual({ recipient: "async", rows: [{ kind: "strainFamily", name: "ki", tier: 1 }, { kind: "trait", name: "Exsurgent", tier: 1 }] });
  });

  test("every option a sleight names with a key of the module has that name in all five languages", () => {
    const labels = sleights.flatMap(entry => (entry.data.system.rollOptions ?? []).map(option => option.label)).filter(label => label.startsWith("ep2e.ki."));
    expect(labels.length).toBeGreaterThan(0);
    for (const lang of ["en", "de", "es", "cn", "pt-BR"]) {
      const strings = JSON.parse(fs.readFileSync(path.join(ROOT, "lang", `${lang}.json`), "utf8").replace(/^\uFEFF/, ""));
      const missing = labels.filter(label => typeof label.split(".").reduce((node, part) => node?.[part], strings) !== "string");
      expect(missing).toEqual([]);
    }
  });

  test("every document carries an id, so packing keeps them stable", () => {
    const offenders = [...items, ...folders].filter(entry => !entry.data._id).map(entry => entry.file);
    expect(offenders).toEqual([]);
  });
});
