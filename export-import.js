/**
 * Export/Import system for Prompt Library
 * Handles backup, validation, merge conflict resolution, and error recovery.
 */

const EXPORT_SCHEMA_VERSION = 1;
const STORAGE_KEY = 'promptLibrary';
const BACKUP_KEY = 'promptLibrary_backup';

/**
 * Step 1 & 2: Export schema and statistics
 * Schema: { version, exportedAt, stats, prompts }
 */
function computeExportStats(prompts) {
  if (!Array.isArray(prompts) || prompts.length === 0) {
    return {
      totalPrompts: 0,
      averageRating: 0,
      ratedCount: 0,
      mostUsedModel: null,
      modelUsage: {},
    };
  }

  const rated = prompts.filter((p) => typeof p.rating === 'number' && p.rating > 0);
  const sumRating = rated.reduce((acc, p) => acc + p.rating, 0);
  const averageRating = rated.length > 0 ? Math.round((sumRating / rated.length) * 10) / 10 : 0;

  const modelUsage = {};
  prompts.forEach((p) => {
    const model = p.metadata?.model || '(no model)';
    modelUsage[model] = (modelUsage[model] || 0) + 1;
  });

  const sortedModels = Object.entries(modelUsage).sort((a, b) => b[1] - a[1]);
  const mostUsedModel = sortedModels.length > 0 ? sortedModels[0][0] : null;

  return {
    totalPrompts: prompts.length,
    averageRating,
    ratedCount: rated.length,
    mostUsedModel,
    modelUsage,
  };
}

function validatePromptShape(prompt) {
  if (!prompt || typeof prompt !== 'object') return false;
  if (typeof prompt.id !== 'string' || !prompt.id.trim()) return false;
  if (typeof prompt.title !== 'string') return false;
  if (typeof prompt.content !== 'string') return false;
  if (prompt.rating !== undefined && (typeof prompt.rating !== 'number' || prompt.rating < 0 || prompt.rating > 5)) return false;
  if (prompt.notes !== undefined && typeof prompt.notes !== 'string') return false;
  if (prompt.metadata !== undefined && prompt.metadata !== null) {
    if (typeof prompt.metadata !== 'object') return false;
    if (prompt.metadata.model !== undefined && typeof prompt.metadata.model !== 'string') return false;
    if (prompt.metadata.tokenEstimate && typeof prompt.metadata.tokenEstimate !== 'object') return false;
  }
  return true;
}

/**
 * Step 3: Export function
 */
function exportPrompts() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const prompts = stored ? JSON.parse(stored) : [];

    if (!Array.isArray(prompts)) {
      throw new Error('Stored data is not a valid prompts array.');
    }

    const validPrompts = prompts.filter((p) => {
      if (!validatePromptShape(p)) {
        console.warn('Skipping invalid prompt during export:', p?.id);
        return false;
      }
      return true;
    });

    const stats = computeExportStats(validPrompts);
    const exportData = {
      version: EXPORT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      stats: {
        ...stats,
        exportedCount: validPrompts.length,
      },
      prompts: validPrompts,
    };

    const json = JSON.stringify(exportData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prompt-library-export-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);

    return { success: true, exportedCount: validPrompts.length };
  } catch (err) {
    console.error('Export failed:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Step 4: Import validation
 */
function validateExportFile(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'File is not valid JSON or is empty.' };
  }
  if (typeof data.version !== 'number') {
    return { valid: false, error: 'Missing or invalid schema version.' };
  }
  if (data.version > EXPORT_SCHEMA_VERSION) {
    return { valid: false, error: `Export file version ${data.version} is newer than supported (${EXPORT_SCHEMA_VERSION}). Please update the app.` };
  }
  if (!Array.isArray(data.prompts)) {
    return { valid: false, error: 'Export file must contain a "prompts" array.' };
  }

  const invalidIndices = [];
  data.prompts.forEach((p, i) => {
    if (!validatePromptShape(p)) invalidIndices.push(i);
  });

  if (invalidIndices.length > 0) {
    return {
      valid: false,
      error: `Invalid prompt(s) at index(es): ${invalidIndices.slice(0, 5).join(', ')}${invalidIndices.length > 5 ? '...' : ''}.`,
    };
  }

  return { valid: true };
}

function getExistingIds(prompts) {
  return new Set(prompts.map((p) => p.id));
}

function findDuplicateIds(importedPrompts, existingIds) {
  return importedPrompts.filter((p) => existingIds.has(p.id)).map((p) => p.id);
}

/**
 * Step 4 & 5: Import with merge/replace and error recovery
 */
function backupCurrentData() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    localStorage.setItem(BACKUP_KEY, stored);
    return true;
  }
  return false;
}

function restoreFromBackup() {
  const backup = localStorage.getItem(BACKUP_KEY);
  if (backup) {
    localStorage.setItem(STORAGE_KEY, backup);
    localStorage.removeItem(BACKUP_KEY);
    return true;
  }
  return false;
}

function clearBackup() {
  localStorage.removeItem(BACKUP_KEY);
}

/**
 * Import modes:
 * - 'replace': Replace all existing prompts with imported data
 * - 'merge': Add imported prompts, skip duplicates (keep existing)
 * - 'merge-overwrite': Add imported prompts, overwrite duplicates with imported
 */
function importPrompts(file, mode = 'merge') {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch (err) {
        resolve({
          success: false,
          error: `Invalid JSON: ${err.message}`,
          rollback: false,
        });
        return;
      }

      const validation = validateExportFile(parsed);
      if (!validation.valid) {
        resolve({
          success: false,
          error: validation.error,
          rollback: false,
        });
        return;
      }

      const existing = (() => {
        const s = localStorage.getItem(STORAGE_KEY);
        return s ? JSON.parse(s) : [];
      })();

      if (!Array.isArray(existing)) {
        resolve({
          success: false,
          error: 'Existing data is corrupted. Cannot import.',
          rollback: false,
        });
        return;
      }

      const existingIds = getExistingIds(existing);
      const duplicateIds = findDuplicateIds(parsed.prompts, existingIds);

      let finalPrompts;
      if (mode === 'replace') {
        finalPrompts = [...parsed.prompts];
      } else if (mode === 'merge-overwrite') {
        const byId = new Map(existing.map((p) => [p.id, p]));
        parsed.prompts.forEach((p) => byId.set(p.id, p));
        finalPrompts = Array.from(byId.values());
      } else {
        const byId = new Map(existing.map((p) => [p.id, p]));
        parsed.prompts.forEach((p) => {
          if (!byId.has(p.id)) byId.set(p.id, p);
        });
        finalPrompts = Array.from(byId.values());
      }

      backupCurrentData();

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(finalPrompts));
        clearBackup();
        resolve({
          success: true,
          importedCount: parsed.prompts.length,
          duplicateCount: duplicateIds.length,
          totalCount: finalPrompts.length,
          duplicateIds: duplicateIds.slice(0, 10),
        });
      } catch (err) {
        restoreFromBackup();
        clearBackup();
        resolve({
          success: false,
          error: `Failed to save: ${err.message}`,
          rollback: true,
        });
      }
    };

    reader.onerror = () => {
      resolve({
        success: false,
        error: `Failed to read file: ${reader.error?.message || 'Unknown error'}`,
        rollback: false,
      });
    };

    reader.readAsText(file, 'UTF-8');
  });
}

/**
 * Resolve merge conflict: returns user choice for how to handle duplicates
 */
function showMergeConflictModal(duplicateCount, existingCount, onChoice) {
  const overlay = document.getElementById('import-conflict-overlay');
  const modal = document.getElementById('import-conflict-modal');
  if (!overlay || !modal) return;

  const msg = modal.querySelector('[data-conflict-message]');
  if (msg) {
    msg.textContent =
      duplicateCount > 0
        ? `Found ${duplicateCount} prompt(s) with matching IDs. How would you like to handle them?`
        : `You have ${existingCount} existing prompt(s). Merge with imported or replace all?`;
  }

  const mergeBtn = modal.querySelector('[data-choice="merge"]');
  const overwriteBtn = modal.querySelector('[data-choice="merge-overwrite"]');
  const replaceBtn = modal.querySelector('[data-choice="replace"]');
  const cancelBtn = modal.querySelector('[data-choice="cancel"]');

  if (overwriteBtn) overwriteBtn.style.display = duplicateCount > 0 ? '' : 'none';

  const cleanup = () => {
    overlay.classList.remove('visible');
    if (overwriteBtn) overwriteBtn.style.display = '';
    mergeBtn?.removeEventListener('click', onMerge);
    overwriteBtn?.removeEventListener('click', onOverwrite);
    replaceBtn?.removeEventListener('click', onReplace);
    cancelBtn?.removeEventListener('click', onCancel);
  };

  const onMerge = () => {
    onChoice('merge');
    cleanup();
  };
  const onOverwrite = () => {
    onChoice('merge-overwrite');
    cleanup();
  };
  const onReplace = () => {
    onChoice('replace');
    cleanup();
  };
  const onCancel = () => {
    onChoice('cancel');
    cleanup();
  };

  mergeBtn?.addEventListener('click', onMerge);
  overwriteBtn?.addEventListener('click', onOverwrite);
  replaceBtn?.addEventListener('click', onReplace);
  cancelBtn?.addEventListener('click', onCancel);
  overlay.classList.add('visible');
}

function showImportResultToast(message, isError = false) {
  const toast = document.getElementById('import-export-toast');
  if (!toast) return;

  toast.textContent = message;
  toast.className = `toast ${isError ? 'toast-error' : 'toast-success'}`;
  toast.classList.add('visible');

  clearTimeout(showImportResultToast._timer);
  showImportResultToast._timer = setTimeout(() => {
    toast.classList.remove('visible');
  }, 4000);
}
