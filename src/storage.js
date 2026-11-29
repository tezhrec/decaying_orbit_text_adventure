const STORAGE_KEY = "text_adventure_state_v4";

function isValidState(candidate) {
  return (
    candidate &&
    typeof candidate === "object" &&
    typeof candidate.chapterId === "string" &&
    typeof candidate.currentRoom === "string" &&
    Array.isArray(candidate.inventory) &&
    candidate.carriedItemDefs &&
    typeof candidate.carriedItemDefs === "object" &&
    candidate.roomItems &&
    typeof candidate.roomItems === "object" &&
    Array.isArray(candidate.unlockedExits) &&
    Array.isArray(candidate.flags) &&
    Array.isArray(candidate.globalFlags) &&
    Array.isArray(candidate.completedChapters) &&
    Array.isArray(candidate.usedTargets) &&
    Array.isArray(candidate.triggeredWarnings) &&
    typeof candidate.status === "string" &&
    typeof candidate.turnCount === "number" &&
    (candidate.pendingNextChapter === null || typeof candidate.pendingNextChapter === "string")
  );
}

export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return isValidState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearSavedState() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
