import {
  createInitialState,
  describeRoom,
  getAvailableExits,
  getChapter,
  getIntroOutput,
  processCommand,
} from "./engine.js";
import { loadState, saveState } from "./storage.js";

const CHAPTER_FILES = {
  act1_kestrel: "./data/act1_kestrel.json",
  act2_station: "./data/act2_station.json",
  act2_botanical: "./data/act2_botanical.json",
};

const actBadgeEl = document.getElementById("status-act");
const titleEl = document.getElementById("game-title");
const roomEl = document.getElementById("status-room");
const meterGaugeEl = document.getElementById("meter-gauge");
const meterLabelEl = document.getElementById("status-meter-label");
const meterValueEl = document.getElementById("status-meter");
const inventoryEl = document.getElementById("status-inventory");
const transcriptEl = document.getElementById("transcript");
const exitChipsEl = document.getElementById("exit-chips");
const commandForm = document.getElementById("command-form");
const commandInput = document.getElementById("command-input");

let chapters = null;
let state = null;
const commandHistory = [];
let historyIndex = -1;
let draftInput = "";

function scrollTranscriptToBottom() {
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
}

function appendCommandEntry(text) {
  const p = document.createElement("p");
  p.className = "entry entry-command";
  p.textContent = `> ${text}`;
  transcriptEl.appendChild(p);
  scrollTranscriptToBottom();
}

function appendResponseEntry(lines, { isVictory = false, isLoss = false, isSystem = false } = {}) {
  const container = document.createElement("div");
  if (isVictory) {
    container.className = "entry entry-response entry-victory";
  } else if (isLoss) {
    container.className = "entry entry-response entry-loss";
  } else if (isSystem) {
    container.className = "entry entry-response entry-system";
  } else {
    container.className = "entry entry-response";
  }

  const chapter = getChapter(chapters, state?.chapterId, state?.completedChapters);
  const chapterTitle = chapter?.meta?.title;
  const currentRoomName = chapter?.rooms?.[state?.currentRoom]?.name;

  const debriefIndex = lines.indexOf("MISSION DEBRIEF");
  const mainLines = debriefIndex >= 0 ? lines.slice(0, debriefIndex) : lines;
  const debriefLines = debriefIndex >= 0 ? lines.slice(debriefIndex) : [];

  for (const line of mainLines) {
    const div = document.createElement("div");
    if (/^\[(ALTITUDE|POWER|O2)\b/.test(line)) {
      div.className = "line line-alert";
    } else if (line.startsWith("ORPHEUS-7:")) {
      div.className = "line line-orpheus";
    } else if (line.startsWith("TUG-OS:")) {
      div.className = "line line-ai";
    } else if (chapterTitle && line === chapterTitle) {
      div.className = "line line-chapter";
    } else if (currentRoomName && line === currentRoomName) {
      div.className = "line line-room";
    } else {
      div.className = "line";
    }
    div.textContent = line;
    container.appendChild(div);
  }

  if (debriefLines.length > 0) {
    const debriefEl = document.createElement("div");
    debriefEl.className = "debrief-block";
    for (let i = 0; i < debriefLines.length; i++) {
      const line = debriefLines[i];
      const div = document.createElement("div");
      if (i === 0) {
        div.className = "debrief-title";
      } else if (line.startsWith("Mission Completion:")) {
        div.className = line.includes("100%")
          ? "debrief-line debrief-score score-perfect"
          : "debrief-line debrief-score";
      } else if (line.startsWith("Optional objectives")) {
        div.className = "debrief-line debrief-hint";
      } else {
        div.className = "debrief-line";
      }
      div.textContent = line;
      debriefEl.appendChild(div);
    }
    container.appendChild(debriefEl);
  }

  transcriptEl.appendChild(container);
  scrollTranscriptToBottom();
}

function renderStatus() {
  const actNum = Math.min(3, (state.completedChapters?.length || 0) + 1);
  actBadgeEl.textContent = `ACT ${actNum}`;

  const chapter = getChapter(chapters, state.chapterId, state.completedChapters);
  const title = chapter?.meta?.title || "Text Adventure";
  document.title = `Act ${actNum} — ${title}`;
  titleEl.textContent = title;

  const room = chapter?.rooms?.[state.currentRoom];
  roomEl.textContent = room ? room.name : state.currentRoom;
  inventoryEl.textContent = String(state.inventory.length);

  meterGaugeEl.classList.remove("meter-warning", "meter-critical");
  const meterCfg = chapter?.meta?.meter;
  if (meterCfg && typeof state.meter === "number") {
    meterLabelEl.textContent = meterCfg.label || "METER";
    meterValueEl.textContent = `${state.meter}${meterCfg.unit || ""}`;

    const span = meterCfg.start - meterCfg.critical;
    const pct = span > 0 ? (state.meter - meterCfg.critical) / span : 1;
    if (pct < 0.25) {
      meterGaugeEl.classList.add("meter-critical");
    } else if (pct <= 0.55) {
      meterGaugeEl.classList.add("meter-warning");
    }
  } else {
    meterLabelEl.textContent = "ALT";
    meterValueEl.textContent = "—";
  }
}

function renderExitChips() {
  exitChipsEl.innerHTML = "";

  if (state.pendingNextChapter) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip chip-continue";
    btn.dataset.cmd = "continue";
    btn.textContent = "Continue to Next Act →";
    exitChipsEl.appendChild(btn);
    return;
  }

  const exits = getAvailableExits(chapters, state);
  for (const exit of exits) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = exit.locked ? "chip chip-locked" : "chip";
    btn.dataset.cmd = `go ${exit.direction}`;
    btn.textContent = exit.locked ? `${exit.direction} [locked]` : exit.direction;
    btn.title = exit.locked
      ? `Try going ${exit.direction} (locked)`
      : `Go ${exit.direction}`;
    exitChipsEl.appendChild(btn);
  }
}

function renderUI() {
  renderStatus();
  renderExitChips();
}

function runInput(rawCommand) {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return;
  }

  if (commandHistory[commandHistory.length - 1] !== trimmed) {
    commandHistory.push(trimmed);
  }
  historyIndex = commandHistory.length;
  draftInput = "";

  appendCommandEntry(trimmed);

  const prevStatus = state.status;
  const result = processCommand(chapters, state, trimmed);

  if (result.action === "save") {
    const ok = saveState(state);
    appendResponseEntry(
      [ok ? "Game saved." : "Could not save game to browser storage."],
      { isSystem: true }
    );
    renderUI();
    return;
  }

  if (result.action === "load") {
    const loaded = loadState();
    const targetChapter = loaded
      ? getChapter(chapters, loaded.chapterId, loaded.completedChapters)
      : null;
    if (!loaded || !targetChapter || !targetChapter.rooms[loaded.currentRoom]) {
      appendResponseEntry(["No saved game found."], { isSystem: true });
      return;
    }
    state = loaded;
    appendResponseEntry(["Saved game loaded.", ...describeRoom(chapters, state)]);
    renderUI();
    return;
  }

  state = result.state;
  const justWon =
    prevStatus === "playing" &&
    (state.status.startsWith("won") || state.status === "chapter_complete");
  const justLost = prevStatus === "playing" && state.status === "lost";
  appendResponseEntry(result.output, { isVictory: justWon, isLoss: justLost });
  renderUI();
}

commandForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = commandInput.value;
  commandInput.value = "";
  runInput(value);
  commandInput.focus();
});

commandInput.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp") {
    if (commandHistory.length === 0) {
      return;
    }
    event.preventDefault();
    if (historyIndex === commandHistory.length) {
      draftInput = commandInput.value;
    }
    if (historyIndex > 0) {
      historyIndex -= 1;
    }
    commandInput.value = commandHistory[historyIndex];
  } else if (event.key === "ArrowDown") {
    if (commandHistory.length === 0) {
      return;
    }
    event.preventDefault();
    if (historyIndex < commandHistory.length - 1) {
      historyIndex += 1;
      commandInput.value = commandHistory[historyIndex];
    } else {
      historyIndex = commandHistory.length;
      commandInput.value = draftInput;
    }
  }
});

document.addEventListener("click", (event) => {
  const chip = event.target.closest("button[data-cmd]");
  if (!chip || !chapters) {
    return;
  }
  runInput(chip.dataset.cmd);
  commandInput.focus();
});

async function init() {
  try {
    const entries = await Promise.all(
      Object.entries(CHAPTER_FILES).map(async ([id, url]) => {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Failed to load ${url} (${response.status})`);
        }
        return [id, await response.json()];
      })
    );

    chapters = Object.fromEntries(entries);
    state = createInitialState(chapters, "act1_kestrel");

    appendResponseEntry(getIntroOutput(chapters, state));
    renderUI();
    commandInput.focus();
  } catch (error) {
    titleEl.textContent = "Error";
    appendResponseEntry([`Failed to initialize game: ${error.message}`], { isSystem: true });
  }
}

init();
