const DIRECTION_MAP = {
  n: "north",
  north: "north",
  fore: "north",
  s: "south",
  south: "south",
  aft: "south",
  e: "east",
  east: "east",
  starboard: "east",
  w: "west",
  west: "west",
  port: "west",
  u: "up",
  up: "up",
  d: "down",
  down: "down",
};

const VERB_MAP = {
  go: "go",
  walk: "go",
  move: "go",
  head: "go",
  look: "look",
  l: "look",
  examine: "examine",
  x: "examine",
  inspect: "examine",
  read: "examine",
  check: "examine",
  take: "take",
  get: "take",
  grab: "take",
  drop: "drop",
  leave: "drop",
  inventory: "inventory",
  inv: "inventory",
  i: "inventory",
  use: "use",
  apply: "use",
  insert: "use",
  install: "use",
  pry: "use",
  unlock: "unlock",
  open: "unlock",
  wait: "wait",
  z: "wait",
  continue: "continue",
  next: "continue",
  help: "help",
  "?": "help",
  save: "save",
  load: "load",
  restore: "load",
  restart: "restart",
  reset: "restart",
};

const ARTICLES = new Set(["the", "a", "an"]);

export function normalizeInput(raw) {
  if (typeof raw !== "string") {
    return "";
  }
  return raw
    .trim()
    .toLowerCase()
    .replace(/[.,!;]+$/g, "")
    .replace(/\s+/g, " ");
}

export function resolveDirection(token) {
  if (!token) {
    return null;
  }
  return DIRECTION_MAP[normalizeInput(token)] || null;
}

function stripArticles(phrase) {
  const tokens = normalizeInput(phrase).split(" ").filter(Boolean);
  while (tokens.length > 1 && ARTICLES.has(tokens[0])) {
    tokens.shift();
  }
  return tokens.join(" ");
}

function normalizeIdentifier(value) {
  return normalizeInput(value).replace(/_/g, " ");
}

function matchItemsInMap(cleaned, itemsMap, matches) {
  if (!itemsMap) {
    return;
  }
  for (const [itemId, item] of Object.entries(itemsMap)) {
    if (matches.includes(itemId)) {
      continue;
    }
    if (normalizeIdentifier(itemId) === cleaned || itemId.toLowerCase() === cleaned) {
      matches.push(itemId);
      continue;
    }
    if (item.name && normalizeIdentifier(item.name) === cleaned) {
      matches.push(itemId);
      continue;
    }
    if (Array.isArray(item.aliases)) {
      for (const alias of item.aliases) {
        if (normalizeIdentifier(alias) === cleaned) {
          matches.push(itemId);
          break;
        }
      }
    }
  }
}

export function resolveItemId(phrase, world, extraItems = null, preferredIds = null) {
  if (!phrase) {
    return null;
  }
  const cleaned = stripArticles(phrase);
  if (!cleaned) {
    return null;
  }

  const matches = [];
  matchItemsInMap(cleaned, world?.items, matches);
  matchItemsInMap(cleaned, extraItems, matches);

  if (matches.length === 0) {
    return null;
  }
  if (Array.isArray(preferredIds)) {
    const preferred = matches.find((id) => preferredIds.includes(id));
    if (preferred) {
      return preferred;
    }
  }
  return matches[0];
}

export function resolveTargetId(phrase, world, currentRoomId = null) {
  if (!phrase || !world || !world.rooms) {
    return null;
  }
  const cleaned = stripArticles(phrase);
  if (!cleaned) {
    return null;
  }

  const roomsToCheck = [];
  if (currentRoomId && world.rooms[currentRoomId]) {
    roomsToCheck.push(world.rooms[currentRoomId]);
  }
  for (const [roomId, room] of Object.entries(world.rooms)) {
    if (roomId !== currentRoomId) {
      roomsToCheck.push(room);
    }
  }

  for (const room of roomsToCheck) {
    if (!room.targets) {
      continue;
    }
    for (const [targetId, target] of Object.entries(room.targets)) {
      if (normalizeIdentifier(targetId) === cleaned || targetId.toLowerCase() === cleaned) {
        return targetId;
      }
      if (target.name && normalizeIdentifier(target.name) === cleaned) {
        return targetId;
      }
      if (Array.isArray(target.aliases)) {
        for (const alias of target.aliases) {
          if (normalizeIdentifier(alias) === cleaned) {
            return targetId;
          }
        }
      }
    }
  }

  return null;
}

export function parseCommand(rawInput, world = null, options = {}) {
  const raw = typeof rawInput === "string" ? rawInput : "";
  const normalized = normalizeInput(raw);
  const currentRoomId = options.currentRoom || null;
  const carriedItemDefs = options.carriedItemDefs || null;
  const roomItemIds = Array.isArray(options.roomItems) ? options.roomItems : null;
  const inventoryIds = Array.isArray(options.inventory) ? options.inventory : null;

  if (!normalized) {
    return { verb: null, noun: null, target: null, raw, normalized };
  }

  const tokens = normalized.split(" ");

  // Direct direction shortcut or nautical alias (e.g. "n", "north", "fore", "port")
  if (tokens.length === 1) {
    const dir = resolveDirection(tokens[0]);
    if (dir) {
      return { verb: "go", noun: dir, target: null, raw, normalized };
    }
  }

  // Handle two-word phrasal verb "pick up <item>"
  let verbToken = tokens[0];
  let restTokens = tokens.slice(1);
  if (verbToken === "pick" && restTokens[0] === "up") {
    verbToken = "take";
    restTokens = restTokens.slice(1);
  }

  const verb = VERB_MAP[verbToken] || verbToken;
  const restPhrase = restTokens.join(" ");

  if (verb === "go") {
    const dir = resolveDirection(restPhrase);
    return {
      verb: "go",
      noun: dir || (restPhrase || null),
      target: null,
      raw,
      normalized,
    };
  }

  if (verb === "unlock") {
    const dir = resolveDirection(restPhrase);
    return {
      verb: "unlock",
      noun: dir || (stripArticles(restPhrase) || null),
      target: null,
      raw,
      normalized,
    };
  }

  if (verb === "use") {
    const prepositionMatch = restPhrase.match(/^(.+?)\s+(?:on|in|with|to)\s+(.+)$/);
    if (prepositionMatch) {
      const rawItem = prepositionMatch[1].trim();
      const rawTarget = prepositionMatch[2].trim();
      const resolvedItem =
        resolveItemId(rawItem, world, carriedItemDefs, inventoryIds) || stripArticles(rawItem);
      const resolvedTarget =
        resolveTargetId(rawTarget, world, currentRoomId) ||
        resolveDirection(rawTarget) ||
        resolveItemId(rawTarget, world, carriedItemDefs) ||
        stripArticles(rawTarget);

      return {
        verb: "use",
        noun: resolvedItem || null,
        target: resolvedTarget || null,
        rawTarget: stripArticles(rawTarget) || null,
        raw,
        normalized,
      };
    }

    const matchedItem = resolveItemId(restPhrase, world, carriedItemDefs, inventoryIds);
    const matchedTarget = resolveTargetId(restPhrase, world, currentRoomId);
    const isTargetInCurrentRoom = Boolean(
      matchedTarget && currentRoomId && world?.rooms?.[currentRoomId]?.targets?.[matchedTarget]
    );

    if (isTargetInCurrentRoom && !matchedItem) {
      return {
        verb: "use",
        noun: null,
        target: matchedTarget,
        raw,
        normalized,
      };
    }

    if (matchedItem) {
      return {
        verb: "use",
        noun: matchedItem,
        target: isTargetInCurrentRoom ? matchedTarget : null,
        raw,
        normalized,
      };
    }

    if (matchedTarget) {
      return {
        verb: "use",
        noun: null,
        target: matchedTarget,
        raw,
        normalized,
      };
    }

    return {
      verb: "use",
      noun: stripArticles(restPhrase) || null,
      target: null,
      raw,
      normalized,
    };
  }

  if (verb === "take" || verb === "drop") {
    const preferred = verb === "take" ? roomItemIds : inventoryIds;
    const resolvedItem =
      resolveItemId(restPhrase, world, carriedItemDefs, preferred) || stripArticles(restPhrase);
    return {
      verb,
      noun: resolvedItem || null,
      target: null,
      raw,
      normalized,
    };
  }

  if (verb === "examine") {
    const resolvedNoun =
      resolveTargetId(restPhrase, world, currentRoomId) ||
      resolveItemId(restPhrase, world, carriedItemDefs) ||
      resolveDirection(restPhrase) ||
      stripArticles(restPhrase);

    return {
      verb: "examine",
      noun: resolvedNoun || null,
      target: null,
      raw,
      normalized,
    };
  }

  if (verb === "look") {
    if (!restPhrase || restPhrase === "around") {
      return { verb: "look", noun: null, target: null, raw, normalized };
    }
    const cleaned = restPhrase.replace(/^at\s+/, "");
    const resolvedNoun =
      resolveTargetId(cleaned, world, currentRoomId) ||
      resolveItemId(cleaned, world, carriedItemDefs) ||
      resolveDirection(cleaned) ||
      stripArticles(cleaned);

    return {
      verb: "examine",
      noun: resolvedNoun || null,
      target: null,
      raw,
      normalized,
    };
  }

  return {
    verb,
    noun: restPhrase || null,
    target: null,
    raw,
    normalized,
  };
}
