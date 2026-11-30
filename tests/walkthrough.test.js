import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createInitialState, processCommand } from "../src/engine.js";

function loadJson(relativePath) {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));
}

const chapters = {
  act1_kestrel: loadJson("../data/act1_kestrel.json"),
  act2_station: loadJson("../data/act2_station.json"),
  act2_botanical: loadJson("../data/act2_botanical.json"),
};

function runCommands(state, commands) {
  let current = state;
  let lastResult = null;
  const allOutput = [];
  for (const cmd of commands) {
    lastResult = processCommand(chapters, current, cmd);
    current = lastResult.state;
    allOutput.push(...lastResult.output);
  }
  return { state: current, lastResult, allOutput };
}

const ACT1_CLEAN_BREAK = [
  "take clipboard",
  "aft",
  "d",
  "take extinguisher",
  "take pry bar",
  "u",
  "port",
  "use extinguisher on toaster",
  "use bar on relay",
  "starboard",
  "starboard",
  "take badge",
  "take tape",
  "port",
  "fore",
  "starboard",
  "use tape on plotter",
  "port",
  "aft",
  "aft",
  "use relay on panel",
];

const ACT1_CRASH_LANDING = [
  "take clipboard",
  "s",
  "d",
  "take co2",
  "take crowbar",
  "u",
  "w",
  "use co2 on fire",
  "use crowbar on coffee",
  "e",
  "e",
  "take badge",
  "w",
  "s",
  "use relay on thrusters",
];

const STATION_FULL = [
  "n", // -> central_atrium
  "w", // -> cryo_bay
  "take keycard",
  "d", // -> sub_level_reactor
  "take filter",
  "u", // -> cryo_bay
  "e", // -> central_atrium
  "e", // -> comms_deck
  "use filter on scrubber", // sets signal_traced, grants purge_cartridge
  "n", // auto-unlocks observation_lab
  "take cell",
  "s", // -> comms_deck
  "w", // -> central_atrium
  "w", // -> cryo_bay
  "d", // -> sub_level_reactor
  "use cell on bus", // unlocks central_atrium -> north
  "u", // -> cryo_bay
  "e", // -> central_atrium
  "n", // -> quarantine_core
  "use cartridge on orpheus", // sets core_purged
  "e", // -> escape_bay
  "use keycard on console",
];

const STATION_RUSHED = [
  "n",
  "w",
  "take keycard",
  "e",
  "e",
  "n",
  "take cell",
  "s",
  "w",
  "w",
  "d",
  "use cell on bus",
  "u",
  "e",
  "n",
  "e",
  "use keycard on console",
];

const BOTANICAL_FULL = [
  "take uv",
  "e", // -> airlock_vestibule
  "use scrubber", // restores/caps O2
  "e", // -> main_biodome
  "use uv on vines", // sets vines_pacified, unlocks north
  "e", // -> hydroponics_lab
  "take wheel",
  "d", // -> thermal_sublevel
  "take igniter",
  "use wheel on manifold", // unlocks north
  "u", // -> hydroponics_lab
  "n", // -> seed_vault
  "take cutter",
  "take canister",
  "s", // -> hydroponics_lab
  "w", // -> main_biodome
  "n", // -> reactor_core
  "use canister on nexus", // sets storm_silenced
  "s", // -> main_biodome
  "use cutter on roots", // unlocks south
  "s", // -> landing_pad
  "use igniter on shuttle",
];

const BOTANICAL_RUSHED = [
  "e", // -> airlock_vestibule
  "e", // -> main_biodome
  "e", // -> hydroponics_lab
  "take wheel",
  "d", // -> thermal_sublevel
  "take igniter",
  "use wheel on manifold",
  "u", // -> hydroponics_lab
  "n", // -> seed_vault
  "take cutter",
  "s", // -> hydroponics_lab
  "w", // -> main_biodome
  "s", // auto-unlocks landing_pad
  "use igniter on shuttle",
];

describe("3-Act Complete Arc Walkthroughs", () => {
  it("1. Orbit-First 100% run: Act 1 Clean Break -> Act 2 Station (purge) -> Act 3 Botanical (act3Override, freeze nexus) -> won_total_containment 100%", () => {
    let state = createInitialState(chapters, "act1_kestrel");

    // Act 1
    let res = runCommands(state, ACT1_CLEAN_BREAK);
    state = res.state;
    assert.equal(state.status, "chapter_complete");
    assert.equal(state.pendingNextChapter, "act2_station");

    // Transition to Act 2 (Station)
    res = runCommands(state, ["continue", "take slate", ...STATION_FULL]);
    state = res.state;
    assert.equal(state.chapterId, "act2_station");
    assert.equal(state.status, "chapter_complete");
    assert.equal(state.pendingNextChapter, "act2_botanical");
    assert.ok(state.inventory.includes("tug_slate"));
    assert.ok(res.lastResult.output.some((l) => l.includes("Lifeboat Pod")));

    // Transition to Act 3 (Botanical with act3Override)
    const act3Start = processCommand(chapters, state, "continue");
    state = act3Start.state;
    assert.equal(state.chapterId, "act2_botanical");
    assert.deepEqual(state.completedChapters, ["act1_kestrel", "act2_station"]);
    assert.ok(act3Start.output.includes("Lifeboat Landing Zone"));
    assert.ok(act3Start.output.some((l) => l.includes("Orpheus's armored Lifeboat Pod")));
    // tug_slate carried over, NOT duplicated in crash_site
    assert.ok(state.inventory.includes("tug_slate"));
    assert.deepEqual(state.roomItems.crash_site, ["uv_lamp"]);

    // Verify act3Override target works
    const exPod = processCommand(chapters, state, "x pod");
    assert.ok(exPod.output[0].includes("heat shield"));

    // Complete Act 3 Botanical -> Total Containment 100%
    res = runCommands(state, BOTANICAL_FULL);
    state = res.state;
    assert.equal(state.status, "won_total_containment");
    assert.ok(res.lastResult.output.some((l) => l.includes("TOTAL CONTAINMENT")));
    assert.ok(res.lastResult.output.includes("MISSION DEBRIEF"));
    assert.ok(res.lastResult.output.includes("Route: Orbit-First"));
    assert.ok(res.lastResult.output.includes("Mission Completion: 100%"));
  });

  it("2. Surface-First 100% run: Act 1 Crash Landing -> Act 2 Botanical (freeze nexus) -> Act 3 Station (act3Override, purge) -> won_total_containment 100%", () => {
    let state = createInitialState(chapters, "act1_kestrel");

    // Act 1
    let res = runCommands(state, ACT1_CRASH_LANDING);
    state = res.state;
    assert.equal(state.status, "chapter_complete");
    assert.equal(state.pendingNextChapter, "act2_botanical");

    // Transition to Act 2 (Botanical)
    res = runCommands(state, ["continue", "take slate", ...BOTANICAL_FULL]);
    state = res.state;
    assert.equal(state.chapterId, "act2_botanical");
    assert.equal(state.status, "chapter_complete");
    assert.equal(state.pendingNextChapter, "act2_station");
    assert.ok(state.inventory.includes("tug_slate"));
    assert.ok(res.lastResult.output.some((l) => l.includes("Evac Rocket")));

    // Transition to Act 3 (Station with act3Override)
    const act3Start = processCommand(chapters, state, "continue");
    state = act3Start.state;
    assert.equal(state.chapterId, "act2_station");
    assert.deepEqual(state.completedChapters, ["act1_kestrel", "act2_botanical"]);
    assert.ok(act3Start.output.some((l) => l.includes("Dome 4's Evac Rocket")));
    // tug_slate carried over, NOT duplicated in docking_ring
    assert.ok(state.inventory.includes("tug_slate"));
    assert.deepEqual(state.roomItems.docking_ring, []);

    // Verify act3Override target works
    const exRocket = processCommand(chapters, state, "x rocket");
    assert.ok(exRocket.output[0].includes("Evac Rocket"));

    // Complete Act 3 Station -> Total Containment 100%
    res = runCommands(state, STATION_FULL);
    state = res.state;
    assert.equal(state.status, "won_total_containment");
    assert.ok(res.lastResult.output.some((l) => l.includes("TOTAL CONTAINMENT")));
    assert.ok(res.lastResult.output.includes("Route: Surface-First"));
    assert.ok(res.lastResult.output.includes("Mission Completion: 100%"));
  });

  it("3. Rushed Partial Escape: complete one climax and skip the other -> won_partial_containment (60%–80%)", () => {
    let state = createInitialState(chapters, "act1_kestrel");

    // Orbit-First: complete Station purge (+30% = 70%), rush Botanical (+0%)
    state = runCommands(state, ACT1_CLEAN_BREAK).state;
    state = runCommands(state, ["continue", ...STATION_FULL]).state;
    const finalRes = runCommands(state, ["continue", ...BOTANICAL_RUSHED]);
    state = finalRes.state;

    assert.equal(state.status, "won_partial_containment");
    assert.ok(finalRes.lastResult.output.some((l) => l.includes("PARTIAL CONTAINMENT")));
    assert.ok(finalRes.lastResult.output.includes("Mission Completion: 70%"));
    assert.ok(finalRes.lastResult.output.some((l) => l.includes("Optional objectives were left behind")));
  });

  it("4. Rushed Contaminated Escape: skip both optional climaxes -> won_contaminated_escape (40%)", () => {
    let state = createInitialState(chapters, "act1_kestrel");

    // Surface-First: rush Botanical, rush Station
    state = runCommands(state, ACT1_CRASH_LANDING).state;
    state = runCommands(state, ["continue", ...BOTANICAL_RUSHED]).state;
    const finalRes = runCommands(state, ["continue", ...STATION_RUSHED]);
    state = finalRes.state;

    assert.equal(state.status, "won_contaminated_escape");
    assert.ok(finalRes.lastResult.output.some((l) => l.includes("CONTAMINATED ESCAPE")));
    assert.ok(finalRes.lastResult.output.includes("Mission Completion: 40%"));
    assert.ok(finalRes.lastResult.output.some((l) => l.includes("Relay Station Orpheus and Dome 4")));
  });

  it("5. Meter failure (lost) triggers in all three chapters", () => {
    const act1Loss = runCommands(createInitialState(chapters, "act1_kestrel"), Array(30).fill("wait"));
    assert.equal(act1Loss.state.meter, 100);
    assert.equal(act1Loss.state.status, "lost");

    const act2aLoss = runCommands(createInitialState(chapters, "act2_station"), Array(50).fill("wait"));
    assert.equal(act2aLoss.state.meter, 0);
    assert.equal(act2aLoss.state.status, "lost");

    const act2bLoss = runCommands(createInitialState(chapters, "act2_botanical"), Array(50).fill("wait"));
    assert.equal(act2bLoss.state.meter, 0);
    assert.equal(act2bLoss.state.status, "lost");
  });

  it("6. Dynamic room and target descriptions update after player actions across all chapters", () => {
    // Act 1: Galley toaster & espresso machine update on look & examine
    let s1 = runCommands(createInitialState(chapters, "act1_kestrel"), [
      "s", "d", "take co2", "take bar", "u", "w",
    ]).state;
    const beforeGalley = processCommand(chapters, s1, "look").output.join(" ");
    assert.ok(beforeGalley.includes("Thin gray smoke curls from a jammed toaster"));

    s1 = processCommand(chapters, s1, "use co2 on toaster").state;
    const afterFire = processCommand(chapters, s1, "look").output.join(" ");
    assert.ok(afterFire.includes("buried under a crust of CO2 frost"));
    assert.ok(!afterFire.includes("Thin gray smoke"));
    const xToaster = processCommand(chapters, s1, "x toaster").output.join(" ");
    assert.ok(xToaster.includes("solid block of CO2 frost"));

    s1 = processCommand(chapters, s1, "use bar on relay").state;
    const afterBoth = processCommand(chapters, s1, "look").output.join(" ");
    assert.ok(afterBoth.includes("pried-open espresso machine hangs gutted"));
    const xEspresso = processCommand(chapters, s1, "x espresso").output.join(" ");
    assert.ok(xEspresso.includes("stripped bare"));

    // Act 2A: Comms Deck updates after phase filter
    let s2a = runCommands(createInitialState(chapters, "act2_station"), [
      "n", "w", "d", "take filter", "u", "e", "e",
    ]).state;
    assert.ok(processCommand(chapters, s2a, "look").output.join(" ").includes("your own synthesized voice"));
    s2a = processCommand(chapters, s2a, "use filter on scrubber").state;
    assert.ok(processCommand(chapters, s2a, "look").output.join(" ").includes("clean white static"));

    // Act 2B: Main Biodome updates after UV lamp
    let s2b = runCommands(createInitialState(chapters, "act2_botanical"), [
      "take uv", "e", "e",
    ]).state;
    assert.ok(processCommand(chapters, s2b, "look").output.join(" ").includes("seals the northern archway"));
    s2b = processCommand(chapters, s2b, "use uv on vines").state;
    assert.ok(processCommand(chapters, s2b, "look").output.join(" ").includes("recoiled tight above the clear northern archway"));
  });
});
