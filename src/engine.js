import { parseCommand } from "./parser.js";

const HELP_LINES = [
  "Available commands:",
  "  Movement:   go <dir>, n/s/e/w/u/d, fore/aft/port/starboard",
  "  Inspection: look (l), examine <target> (x <target>)",
  "  Items:      take <item>, drop <item>, inventory (i)",
  "  Puzzles:    unlock <dir>, use <item> on <target>, use <target>, wait (z)",
  "  Chapters:   continue (next)",
  "  Utility:    help, save, load, restart",
];

function exitKey(roomId, direction) {
  return `${roomId}:${direction}`;
}

function targetKey(roomId, targetId) {
  return `${roomId}:${targetId}`;
}

function applyAct3Override(baseChapter) {
  if (!baseChapter?.act3Override) {
    return baseChapter;
  }
  const override = baseChapter.act3Override;
  const mergedRooms = { ...baseChapter.rooms };

  for (const [roomId, roomOverride] of Object.entries(override.rooms || {})) {
    const baseRoom = baseChapter.rooms?.[roomId] || {};
    mergedRooms[roomId] = {
      ...baseRoom,
      ...(roomOverride.name !== undefined ? { name: roomOverride.name } : {}),
      ...(roomOverride.description !== undefined ? { description: roomOverride.description } : {}),
      ...(roomOverride.items !== undefined ? { items: [...roomOverride.items] } : {}),
      ...(roomOverride.targets !== undefined ? { targets: { ...roomOverride.targets } } : {}),
    };
  }

  return {
    ...baseChapter,
    meta: {
      ...baseChapter.meta,
      ...(override.intro !== undefined ? { intro: override.intro } : {}),
    },
    rooms: mergedRooms,
  };
}

export function getChapter(chaptersOrWorld, chapterId, completedChapters = []) {
  if (!chaptersOrWorld) {
    return null;
  }
  const baseChapter =
    chaptersOrWorld.meta && chaptersOrWorld.rooms
      ? chaptersOrWorld
      : chaptersOrWorld[chapterId] || null;

  if (!baseChapter) {
    return null;
  }

  if (Array.isArray(completedChapters) && completedChapters.length >= 2 && baseChapter.act3Override) {
    return applyAct3Override(baseChapter);
  }

  return baseChapter;
}

function getItemDef(chapter, state, itemId) {
  return chapter?.items?.[itemId] || state?.carriedItemDefs?.[itemId] || null;
}

function getItemName(chapter, state, itemId) {
  return getItemDef(chapter, state, itemId)?.name || itemId;
}

function getLockedDefault(chapter) {
  return chapter?.meta?.ai?.lockedExitDefault || "That way is locked.";
}

function getUnknownMessage(chapter, raw) {
  if (chapter?.meta?.ai?.unknownCommand) {
    return chapter.meta.ai.unknownCommand;
  }
  return `I do not understand "${raw.trim()}". Type 'help' for a list of commands.`;
}

function buildRoomItems(chapter) {
  const roomItems = {};
  for (const [roomId, room] of Object.entries(chapter?.rooms || {})) {
    roomItems[roomId] = [...(room.items || [])];
  }
  return roomItems;
}

function cloneCarriedItemDefs(defs) {
  const copy = {};
  for (const [itemId, def] of Object.entries(defs || {})) {
    copy[itemId] = {
      ...def,
      aliases: Array.isArray(def.aliases) ? [...def.aliases] : [],
    };
  }
  return copy;
}

export function cloneState(state) {
  const roomItems = {};
  for (const [roomId, items] of Object.entries(state.roomItems || {})) {
    roomItems[roomId] = [...items];
  }
  return {
    chapterId: state.chapterId,
    currentRoom: state.currentRoom,
    inventory: [...(state.inventory || [])],
    carriedItemDefs: cloneCarriedItemDefs(state.carriedItemDefs),
    roomItems,
    unlockedExits: [...(state.unlockedExits || [])],
    flags: [...(state.flags || [])],
    globalFlags: [...(state.globalFlags || [])],
    completedChapters: [...(state.completedChapters || [])],
    usedTargets: [...(state.usedTargets || [])],
    triggeredWarnings: [...(state.triggeredWarnings || [])],
    meter: typeof state.meter === "number" ? state.meter : null,
    turnCount: Number.isInteger(state.turnCount) ? state.turnCount : 0,
    status: state.status || "playing",
    pendingNextChapter: state.pendingNextChapter || null,
  };
}

export function createInitialState(chaptersOrWorld, startChapterId = "act1_kestrel") {
  const isSingleChapter = Boolean(chaptersOrWorld?.meta && chaptersOrWorld?.rooms);
  const resolvedId = isSingleChapter
    ? chaptersOrWorld.meta.id || startChapterId
    : startChapterId;
  const chapter = getChapter(chaptersOrWorld, resolvedId, []);
  if (!chapter) {
    throw new Error(`Chapter "${resolvedId}" not found in registry.`);
  }

  return {
    chapterId: chapter.meta?.id || resolvedId,
    currentRoom: chapter.meta.startRoom,
    inventory: [],
    carriedItemDefs: {},
    roomItems: buildRoomItems(chapter),
    unlockedExits: [],
    flags: [],
    globalFlags: [],
    completedChapters: [],
    usedTargets: [],
    triggeredWarnings: [],
    meter: typeof chapter.meta?.meter?.start === "number" ? chapter.meta.meter.start : null,
    turnCount: 0,
    status: "playing",
    pendingNextChapter: null,
  };
}

export function isExitUnlocked(state, roomId, direction, exitData) {
  if (!exitData || !exitData.locked) {
    return true;
  }
  if (state.unlockedExits.includes(exitKey(roomId, direction))) {
    return true;
  }
  if (exitData.requiredFlag && state.flags.includes(exitData.requiredFlag)) {
    return true;
  }
  return false;
}

export function getAvailableExits(chaptersOrWorld, state) {
  const chapter = getChapter(chaptersOrWorld, state.chapterId, state.completedChapters);
  const room = chapter?.rooms?.[state.currentRoom];
  if (!room || !room.exits) {
    return [];
  }

  return Object.entries(room.exits).map(([direction, exitData]) => ({
    direction,
    target: exitData.target,
    locked: !isExitUnlocked(state, state.currentRoom, direction, exitData),
  }));
}

function matchesDescriptionRule(state, rule) {
  if (Array.isArray(rule.requiresFlags)) {
    for (const flag of rule.requiresFlags) {
      if (!state.flags.includes(flag)) {
        return false;
      }
    }
  }
  if (Array.isArray(rule.requiresUsedTargets)) {
    for (const tKey of rule.requiresUsedTargets) {
      if (!state.usedTargets.includes(tKey)) {
        return false;
      }
    }
  }
  if (Array.isArray(rule.requiresUnlockedExits)) {
    for (const uKey of rule.requiresUnlockedExits) {
      if (!state.unlockedExits.includes(uKey)) {
        return false;
      }
    }
  }
  return true;
}

function resolveRoomDescription(room, state) {
  if (Array.isArray(room.descriptionStates)) {
    for (const rule of room.descriptionStates) {
      if (matchesDescriptionRule(state, rule)) {
        return rule.description;
      }
    }
  }
  return room.description;
}

function resolveTargetDescription(state, roomId, targetId, targetObj) {
  if (Array.isArray(targetObj.descriptionStates)) {
    for (const rule of targetObj.descriptionStates) {
      if (matchesDescriptionRule(state, rule)) {
        return rule.description;
      }
    }
  }
  if (!targetObj.repeatable && state.usedTargets.includes(targetKey(roomId, targetId))) {
    return targetObj.afterUseDescription || targetObj.alreadyUsedMessage || targetObj.description;
  }
  return targetObj.description;
}

export function describeRoom(chaptersOrWorld, state) {
  const chapter = getChapter(chaptersOrWorld, state.chapterId, state.completedChapters);
  const room = chapter?.rooms?.[state.currentRoom];
  if (!room) {
    return ["You are nowhere."];
  }

  const lines = [room.name, resolveRoomDescription(room, state)];

  const itemsHere = state.roomItems[state.currentRoom] || [];
  if (itemsHere.length > 0) {
    const names = itemsHere.map((id) => getItemName(chapter, state, id));
    lines.push(`You see: ${names.join(", ")}.`);
  }

  const exits = getAvailableExits(chaptersOrWorld, state);
  if (exits.length > 0) {
    const formatted = exits.map((ex) => (ex.locked ? `${ex.direction} (locked)` : ex.direction));
    lines.push(`Exits: ${formatted.join(", ")}.`);
  }

  return lines;
}

export function getIntroOutput(chaptersOrWorld, state, { includeTitle = false } = {}) {
  const chapter = getChapter(chaptersOrWorld, state.chapterId, state.completedChapters);
  const lines = [];
  if (includeTitle && chapter?.meta?.title) {
    lines.push(chapter.meta.title);
  }
  if (chapter?.meta?.intro) {
    lines.push(chapter.meta.intro);
  }
  lines.push(...describeRoom(chaptersOrWorld, state));
  return lines;
}

function advanceTurn(chapter, nextState, output, { meterRestore = 0 } = {}) {
  nextState.turnCount += 1;

  const meterCfg = chapter?.meta?.meter;
  if (!meterCfg || typeof nextState.meter !== "number") {
    return output;
  }

  if (meterRestore > 0) {
    nextState.meter = Math.min(meterCfg.start, nextState.meter + meterRestore);
    nextState.triggeredWarnings = nextState.triggeredWarnings.filter(
      (threshold) => nextState.meter <= threshold
    );
  } else {
    const drop = typeof meterCfg.dropPerTurn === "number" ? meterCfg.dropPerTurn : 0;
    nextState.meter = Math.max(meterCfg.critical ?? 0, nextState.meter - drop);
  }

  // Do not trigger meter warnings or loss if the player just completed the chapter or won.
  if (nextState.status !== "playing") {
    return output;
  }

  const warnings = Array.isArray(meterCfg.warnings)
    ? [...meterCfg.warnings].sort((a, b) => b.threshold - a.threshold)
    : [];

  for (const warning of warnings) {
    if (
      nextState.meter <= warning.threshold &&
      !nextState.triggeredWarnings.includes(warning.threshold)
    ) {
      nextState.triggeredWarnings.push(warning.threshold);
      if (nextState.meter > meterCfg.critical) {
        output.push(warning.message);
      }
    }
  }

  if (typeof meterCfg.critical === "number" && nextState.meter <= meterCfg.critical) {
    nextState.status = "lost";
    output.push(meterCfg.criticalMessage || "Critical failure.");
  }

  return output;
}

function findExitForKeyword(room, keyword) {
  if (!room?.exits || !keyword) {
    return null;
  }
  if (room.exits[keyword]) {
    return { direction: keyword, exitData: room.exits[keyword] };
  }
  const needle = keyword.toLowerCase();
  for (const [direction, exitData] of Object.entries(room.exits)) {
    if (exitData.lockedMessage && exitData.lockedMessage.toLowerCase().includes(needle)) {
      return { direction, exitData };
    }
  }
  return null;
}

function attemptUnlock(chapter, nextState, direction, exitData) {
  if (isExitUnlocked(nextState, nextState.currentRoom, direction, exitData)) {
    return { output: ["That way is already unlocked."], state: nextState };
  }

  if (exitData.requiredFlag) {
    return {
      output: [exitData.lockedMessage || getLockedDefault(chapter)],
      state: nextState,
    };
  }

  if (exitData.requiredItem && !nextState.inventory.includes(exitData.requiredItem)) {
    return {
      output: [exitData.lockedMessage || getLockedDefault(chapter)],
      state: nextState,
    };
  }

  const key = exitKey(nextState.currentRoom, direction);
  if (!nextState.unlockedExits.includes(key)) {
    nextState.unlockedExits.push(key);
  }

  const msg =
    exitData.unlockMessage ||
    (exitData.requiredItem
      ? `You unlock the way ${direction} with the ${getItemName(chapter, nextState, exitData.requiredItem)}.`
      : `You unlock the way ${direction}.`);

  const lines = [msg];
  advanceTurn(chapter, nextState, lines);
  return { output: lines, state: nextState };
}

function buildAct3Finale(nextState, act3Finale) {
  const flags = nextState.globalFlags;
  const hasSignal = flags.includes("signal_traced");
  const hasPurged = flags.includes("core_purged");
  const hasVines = flags.includes("vines_pacified");
  const hasSilenced = flags.includes("storm_silenced");

  let completion = 40;
  if (hasSignal) completion += 10;
  if (hasPurged) completion += 20;
  if (hasVines) completion += 10;
  if (hasSilenced) completion += 20;

  let status;
  let endingProse;
  if (hasPurged && hasSilenced) {
    status = "won_total_containment";
    endingProse =
      "Your Rescue Rocket locks cleanly into the corporate Recovery Rover's docking bay. Behind you, Vespera-IV's crimson sky lies quiet for the first time in months, Orpheus's cryo-crew is accounted for, and your slate holds full telemetry of the threat you neutralized. TUG-OS: 'Total containment verified. Hazard bonus still under review.' — ENDING: TOTAL CONTAINMENT.";
  } else if (hasPurged || hasSilenced) {
    status = "won_partial_containment";
    const remainingThreat = hasPurged
      ? "far below, Dome 4's Root Nexus still pulses across Vespera-IV's storms"
      : "overhead, Relay Station Orpheus still broadcasts your mimicked voice into the dark";
    endingProse = `You hard-dock alive aboard the corporate Recovery Rover, exhausted and scarred. You broke one link of the chain, yet ${remainingThreat}—waiting for the next salvage crew. — ENDING: PARTIAL CONTAINMENT.`;
  } else {
    status = "won_contaminated_escape";
    endingProse =
      "You barely reach the corporate Recovery Rover on reserve fuel. As the airlock cycles open, the Rover's bridge intercom crackles to life in your own voice while violet lightning flares across Vespera-IV below: 'Do not break orbit. Come home to Dome 4.' — ENDING: CONTAMINATED ESCAPE.";
  }

  const isOrbitFirst = nextState.completedChapters[1] === "act2_station";
  const routeLabel = isOrbitFirst ? "Orbit-First" : "Surface-First";

  const lines = [];
  if (act3Finale.rescueLaunchText) {
    lines.push(act3Finale.rescueLaunchText);
  }
  lines.push(endingProse);
  lines.push("MISSION DEBRIEF");
  lines.push(`Route: ${routeLabel}`);
  lines.push(`Mission Completion: ${completion}%`);

  if (completion < 100) {
    const missed = [];
    if (!hasSignal || !hasPurged) {
      missed.push("Relay Station Orpheus");
    }
    if (!hasVines || !hasSilenced) {
      missed.push("Dome 4");
    }
    lines.push(
      `Optional objectives were left behind on ${missed.join(" and ")}. Replay to reach 100% Total Containment.`
    );
  }

  return { status, lines };
}

function attemptTargetInteraction(chapter, nextState, itemId, targetId, targetObj) {
  const tKey = targetKey(nextState.currentRoom, targetId);
  if (!targetObj.repeatable && nextState.usedTargets.includes(tKey)) {
    return {
      output: [targetObj.alreadyUsedMessage || "You have already done that."],
      state: nextState,
    };
  }

  const requiresItem = targetObj.requiredItem !== null && targetObj.requiredItem !== undefined;
  if (requiresItem) {
    if (targetObj.requiredItem !== itemId) {
      return { output: ["Nothing happens."], state: nextState };
    }
  }

  if (!targetObj.repeatable) {
    nextState.usedTargets.push(tKey);
  }

  if (targetObj.consumeItem === true && itemId) {
    nextState.inventory = nextState.inventory.filter((id) => id !== itemId);
  }

  if (targetObj.setsFlag) {
    if (!nextState.flags.includes(targetObj.setsFlag)) {
      nextState.flags.push(targetObj.setsFlag);
    }
    if (!nextState.globalFlags.includes(targetObj.setsFlag)) {
      nextState.globalFlags.push(targetObj.setsFlag);
    }
  }

  if (targetObj.grantsItem && !nextState.inventory.includes(targetObj.grantsItem)) {
    nextState.inventory.push(targetObj.grantsItem);
  }

  if (targetObj.unlocksExit?.room && targetObj.unlocksExit?.direction) {
    const uKey = exitKey(targetObj.unlocksExit.room, targetObj.unlocksExit.direction);
    if (!nextState.unlockedExits.includes(uKey)) {
      nextState.unlockedExits.push(uKey);
    }
  }

  const lines = [];

  if (targetObj.triggersEnding && targetObj.act2Transition && targetObj.act3Finale) {
    const nextCh = targetObj.act2Transition.nextChapter;
    const isAct3 = nextState.completedChapters.includes(nextCh);

    if (!isAct3) {
      const flagReq = targetObj.act2Transition.flagRequired;
      const hasFlag = flagReq ? nextState.flags.includes(flagReq) : false;
      lines.push(
        hasFlag
          ? targetObj.act2Transition.withFlagMessage
          : targetObj.act2Transition.withoutFlagMessage
      );
      nextState.status = "chapter_complete";
      nextState.pendingNextChapter = nextCh;
      lines.push("Type 'continue' to begin the next act.");
    } else {
      const finale = buildAct3Finale(nextState, targetObj.act3Finale);
      nextState.status = finale.status;
      lines.push(...finale.lines);
    }
  } else if (targetObj.triggersEnding && targetObj.endings) {
    const flagReq = targetObj.endings.flagRequired;
    const hasFlag = flagReq ? nextState.flags.includes(flagReq) : false;
    const resolution = hasFlag ? targetObj.endings.withFlag : targetObj.endings.withoutFlag;
    lines.push(resolution.message);

    if (resolution.nextChapter) {
      nextState.status = "chapter_complete";
      nextState.pendingNextChapter = resolution.nextChapter;
      lines.push("Type 'continue' to begin the next act.");
    } else {
      nextState.status = resolution.status;
    }
  } else {
    lines.push(targetObj.onUseMessage || "It clicks into place.");
    if (targetObj.triggersWin) {
      nextState.status = "won";
      const title = chapter.meta?.title || "the adventure";
      lines.push(`Victory! You have completed ${title}.`);
    }
  }

  const meterRestore = typeof targetObj.meterRestore === "number" ? targetObj.meterRestore : 0;
  advanceTurn(chapter, nextState, lines, { meterRestore });
  return { output: lines, state: nextState };
}

function transitionToNextChapter(chaptersOrWorld, state) {
  const nextChapterId = state.pendingNextChapter;
  const newCompleted = state.completedChapters.includes(state.chapterId)
    ? [...state.completedChapters]
    : [...state.completedChapters, state.chapterId];

  const nextChapter = getChapter(chaptersOrWorld, nextChapterId, newCompleted);
  if (!nextChapter) {
    return {
      output: [`Unable to load next chapter "${nextChapterId}".`],
      state,
    };
  }

  const prevChapter = getChapter(chaptersOrWorld, state.chapterId, state.completedChapters);
  const carryList = Array.isArray(nextChapter.meta?.carryOverItems)
    ? nextChapter.meta.carryOverItems
    : [];

  const keptInventory = state.inventory.filter((id) => carryList.includes(id));
  const newCarriedDefs = {};
  for (const itemId of keptInventory) {
    const def = getItemDef(prevChapter, state, itemId);
    if (def) {
      newCarriedDefs[itemId] = {
        ...def,
        aliases: Array.isArray(def.aliases) ? [...def.aliases] : [],
      };
    }
  }

  const nextState = {
    chapterId: nextChapter.meta?.id || nextChapterId,
    currentRoom: nextChapter.meta.startRoom,
    inventory: keptInventory,
    carriedItemDefs: newCarriedDefs,
    roomItems: buildRoomItems(nextChapter),
    unlockedExits: [],
    flags: [],
    globalFlags: [...state.globalFlags],
    completedChapters: newCompleted,
    usedTargets: [],
    triggeredWarnings: [],
    meter: typeof nextChapter.meta?.meter?.start === "number" ? nextChapter.meta.meter.start : null,
    turnCount: state.turnCount,
    status: "playing",
    pendingNextChapter: null,
  };

  return {
    output: getIntroOutput(chaptersOrWorld, nextState, { includeTitle: true }),
    state: nextState,
    action: "chapter_change",
  };
}

export function processCommand(chaptersOrWorld, state, input) {
  const nextState = cloneState(state);
  const chapter = getChapter(chaptersOrWorld, nextState.chapterId, nextState.completedChapters);
  const parsed =
    typeof input === "string"
      ? parseCommand(input, chapter, {
          currentRoom: nextState.currentRoom,
          carriedItemDefs: nextState.carriedItemDefs,
          roomItems: nextState.roomItems[nextState.currentRoom] || [],
          inventory: nextState.inventory,
        })
      : input;

  if (!parsed || !parsed.verb) {
    return {
      output: ["Enter a command. Type 'help' for a list of commands."],
      state: nextState,
    };
  }

  const { verb, noun, target } = parsed;

  // Non-turn utility commands
  if (verb === "help") {
    return { output: [...HELP_LINES], state: nextState };
  }

  if (verb === "save") {
    return { output: ["Game saved."], state: nextState, action: "save" };
  }

  if (verb === "load") {
    return { output: ["Loading saved game..."], state: nextState, action: "load" };
  }

  if (verb === "restart") {
    const freshState = createInitialState(chaptersOrWorld);
    return {
      output: ["Game restarted.", ...getIntroOutput(chaptersOrWorld, freshState)],
      state: freshState,
      action: "restart",
    };
  }

  if (verb === "continue") {
    if (!nextState.pendingNextChapter) {
      return {
        output: ["There is no next chapter ready yet."],
        state: nextState,
      };
    }
    return transitionToNextChapter(chaptersOrWorld, nextState);
  }

  if (verb === "look") {
    return { output: describeRoom(chaptersOrWorld, nextState), state: nextState };
  }

  if (verb === "inventory") {
    if (nextState.inventory.length === 0) {
      return { output: ["You are carrying nothing."], state: nextState };
    }
    const names = nextState.inventory.map((id) => getItemName(chapter, nextState, id));
    return { output: [`You are carrying: ${names.join(", ")}.`], state: nextState };
  }

  if (nextState.status === "chapter_complete") {
    return {
      output: ["Act complete. Type 'continue' to begin the next act."],
      state: nextState,
    };
  }

  if (nextState.status !== "playing") {
    const msg =
      nextState.status === "lost"
        ? "Your mission has ended. Type 'restart' to try again."
        : "Mission complete. Type 'restart' to play again.";
    return { output: [msg], state: nextState };
  }

  const room = chapter.rooms[nextState.currentRoom];

  if (verb === "wait") {
    const lines = ["You wait as the seconds tick away."];
    advanceTurn(chapter, nextState, lines);
    return { output: lines, state: nextState };
  }

  if (verb === "go") {
    if (!noun) {
      return {
        output: ["Go where? Specify a direction (north, south, east, west, up, down)."],
        state: nextState,
      };
    }

    const exitData = room.exits?.[noun];
    if (!exitData) {
      return { output: ["You cannot go that way."], state: nextState };
    }

    const lines = [];
    if (!isExitUnlocked(nextState, nextState.currentRoom, noun, exitData)) {
      if (exitData.requiredItem && nextState.inventory.includes(exitData.requiredItem)) {
        const key = exitKey(nextState.currentRoom, noun);
        if (!nextState.unlockedExits.includes(key)) {
          nextState.unlockedExits.push(key);
        }
        lines.push(
          exitData.unlockMessage ||
            `You unlock the way ${noun} with the ${getItemName(chapter, nextState, exitData.requiredItem)}.`
        );
      } else {
        return {
          output: [exitData.lockedMessage || getLockedDefault(chapter)],
          state: nextState,
        };
      }
    }

    nextState.currentRoom = exitData.target;
    lines.push(...describeRoom(chaptersOrWorld, nextState));
    advanceTurn(chapter, nextState, lines);
    return { output: lines, state: nextState };
  }

  if (verb === "examine") {
    if (!noun) {
      return { output: ["Examine what?"], state: nextState };
    }

    if (room.targets && room.targets[noun]) {
      return {
        output: [resolveTargetDescription(nextState, nextState.currentRoom, noun, room.targets[noun])],
        state: nextState,
      };
    }

    const roomItems = nextState.roomItems[nextState.currentRoom] || [];
    if (nextState.inventory.includes(noun) || roomItems.includes(noun)) {
      const item = getItemDef(chapter, nextState, noun);
      return { output: [item?.description || "You see nothing unusual."], state: nextState };
    }

    const matchedExit = findExitForKeyword(room, noun);
    if (matchedExit) {
      const locked = !isExitUnlocked(
        nextState,
        nextState.currentRoom,
        matchedExit.direction,
        matchedExit.exitData
      );
      return {
        output: [
          locked
            ? matchedExit.exitData.lockedMessage || getLockedDefault(chapter)
            : `The way ${matchedExit.direction} is open.`,
        ],
        state: nextState,
      };
    }

    return { output: ["You do not see that here."], state: nextState };
  }

  if (verb === "take") {
    if (!noun) {
      return { output: ["Take what?"], state: nextState };
    }

    if (nextState.inventory.includes(noun)) {
      return {
        output: [`You already have the ${getItemName(chapter, nextState, noun)}.`],
        state: nextState,
      };
    }

    const roomItems = nextState.roomItems[nextState.currentRoom] || [];
    if (!roomItems.includes(noun)) {
      return { output: ["You do not see that here."], state: nextState };
    }

    const item = getItemDef(chapter, nextState, noun);
    if (item && item.portable === false) {
      return { output: ["You cannot take that."], state: nextState };
    }

    nextState.roomItems[nextState.currentRoom] = roomItems.filter((id) => id !== noun);
    nextState.inventory.push(noun);

    const lines = [`You take the ${getItemName(chapter, nextState, noun)}.`];
    advanceTurn(chapter, nextState, lines);
    return { output: lines, state: nextState };
  }

  if (verb === "drop") {
    if (!noun) {
      return { output: ["Drop what?"], state: nextState };
    }

    if (!nextState.inventory.includes(noun)) {
      return { output: ["You are not carrying that."], state: nextState };
    }

    nextState.inventory = nextState.inventory.filter((id) => id !== noun);
    nextState.roomItems[nextState.currentRoom] = [
      ...(nextState.roomItems[nextState.currentRoom] || []),
      noun,
    ];

    const lines = [`You drop the ${getItemName(chapter, nextState, noun)}.`];
    advanceTurn(chapter, nextState, lines);
    return { output: lines, state: nextState };
  }

  if (verb === "unlock") {
    if (!noun) {
      return { output: ["Unlock which direction?"], state: nextState };
    }

    const matchedExit = findExitForKeyword(room, noun);
    if (!matchedExit) {
      return { output: ["There is nothing to unlock that way."], state: nextState };
    }

    return attemptUnlock(chapter, nextState, matchedExit.direction, matchedExit.exitData);
  }

  if (verb === "use") {
    if (!noun && !target) {
      return { output: ["Use what?"], state: nextState };
    }

    if (!noun && target) {
      if (room.targets && room.targets[target]) {
        const targetObj = room.targets[target];
        if (targetObj.requiredItem === null) {
          return attemptTargetInteraction(chapter, nextState, null, target, targetObj);
        }
        return {
          output: ["You need an item to use on that. Try 'use <item> on <target>'."],
          state: nextState,
        };
      }
      return { output: ["You do not see that here."], state: nextState };
    }

    if (noun && !target && room.targets && room.targets[noun] && !nextState.inventory.includes(noun)) {
      const targetObj = room.targets[noun];
      if (targetObj.requiredItem === null) {
        return attemptTargetInteraction(chapter, nextState, null, noun, targetObj);
      }
      return {
        output: ["You need an item to use on that. Try 'use <item> on <target>'."],
        state: nextState,
      };
    }

    if (!nextState.inventory.includes(noun)) {
      return { output: ["You are not carrying that."], state: nextState };
    }

    if (!target) {
      for (const [direction, exitData] of Object.entries(room.exits || {})) {
        if (
          exitData.requiredItem === noun &&
          !isExitUnlocked(nextState, nextState.currentRoom, direction, exitData)
        ) {
          return attemptUnlock(chapter, nextState, direction, exitData);
        }
      }

      for (const [tId, targetObj] of Object.entries(room.targets || {})) {
        if (targetObj.requiredItem === noun) {
          return attemptTargetInteraction(chapter, nextState, noun, tId, targetObj);
        }
      }

      return {
        output: ["Use that on what? Try 'use <item> on <target>'."],
        state: nextState,
      };
    }

    if (room.targets && room.targets[target]) {
      const targetObj = room.targets[target];
      if (targetObj.requiredItem !== noun) {
        const exitFallback = findExitForKeyword(room, parsed.rawTarget || target);
        if (exitFallback && exitFallback.exitData.requiredItem === noun) {
          return attemptUnlock(chapter, nextState, exitFallback.direction, exitFallback.exitData);
        }
      }
      return attemptTargetInteraction(chapter, nextState, noun, target, targetObj);
    }

    // Also allow targeting an item granted by a room target (e.g., "use bar on relay")
    for (const [tId, targetObj] of Object.entries(room.targets || {})) {
      if (targetObj.grantsItem === target) {
        return attemptTargetInteraction(chapter, nextState, noun, tId, targetObj);
      }
    }

    const matchedExit = findExitForKeyword(room, parsed.rawTarget || target);
    if (matchedExit) {
      if (matchedExit.exitData.requiredItem === noun) {
        return attemptUnlock(chapter, nextState, matchedExit.direction, matchedExit.exitData);
      }
      if (isExitUnlocked(nextState, nextState.currentRoom, matchedExit.direction, matchedExit.exitData)) {
        return { output: ["That way is already unlocked."], state: nextState };
      }
      return {
        output: [matchedExit.exitData.lockedMessage || getLockedDefault(chapter)],
        state: nextState,
      };
    }

    return { output: ["You do not see that here."], state: nextState };
  }

  return {
    output: [getUnknownMessage(chapter, parsed.raw || "")],
    state: nextState,
  };
}
