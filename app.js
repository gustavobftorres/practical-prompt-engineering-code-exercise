const STORAGE_KEY = 'promptLibrary';

let form, titleInput, contentInput, modelInput, isCodeInput, promptsList;

function formatDate(isoString) {
  try {
    const date = new Date(isoString);
    return isNaN(date.getTime()) ? '—' : date.toLocaleString();
  } catch {
    return '—';
  }
}

function renderMetadata(metadata) {
  if (!metadata) return '';
  const { model, createdAt, updatedAt, tokenEstimate } = metadata;
  const confidenceClass = tokenEstimate ? `confidence-${tokenEstimate.confidence}` : '';
  const tokenText = tokenEstimate
    ? `${tokenEstimate.min}–${tokenEstimate.max} tokens (${tokenEstimate.confidence})`
    : '—';
  return `
    <div class="prompt-card-metadata">
      <div class="metadata-row">
        <span class="metadata-label">Model:</span>
        <span class="metadata-value">${escapeHtml(model)}</span>
      </div>
      <div class="metadata-row">
        <span class="metadata-label">Created:</span>
        <span class="metadata-value">${formatDate(createdAt)}</span>
      </div>
      <div class="metadata-row">
        <span class="metadata-label">Updated:</span>
        <span class="metadata-value">${formatDate(updatedAt)}</span>
      </div>
      <div class="metadata-row">
        <span class="metadata-label">Tokens:</span>
        <span class="metadata-value token-estimate ${confidenceClass}">${escapeHtml(tokenText)}</span>
      </div>
    </div>
  `;
}

function getPrompts() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.prompts)) return parsed.prompts;
    return [];
  } catch {
    return [];
  }
}

function savePrompts(prompts) {
  if (!Array.isArray(prompts)) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts));
  } catch (err) {
    console.error('Failed to save to localStorage:', err);
  }
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getPreview(text, maxWords = 8) {
  const words = text.trim().split(/\s+/).slice(0, maxWords);
  return words.join(' ') + (words.length >= maxWords ? '...' : '');
}

function renderStars(promptId, currentRating) {
  return [1, 2, 3, 4, 5]
    .map(
      (star) => `
      <span class="star ${star <= currentRating ? 'filled' : ''}"
            data-prompt-id="${promptId}"
            data-rating="${star}"
            role="button"
            tabindex="0"
            aria-label="Rate ${star} stars">★</span>
    `
    )
    .join('');
}

function setRating(promptId, rating) {
  const prompts = getPrompts();
  const prompt = prompts.find((p) => p.id === promptId);
  if (prompt) {
    prompt.rating = rating;
    if (prompt.metadata) {
      try {
        prompt.metadata = updateTimestamps(prompt.metadata);
      } catch (err) {
        console.error('Failed to update metadata timestamps:', err);
      }
    }
    savePrompts(prompts);
    renderPrompts();
  }
}

function saveNotes(promptId, notes) {
  const prompts = getPrompts();
  const prompt = prompts.find((p) => p.id === promptId);
  if (prompt) {
    prompt.notes = notes;
    if (prompt.metadata) {
      try {
        prompt.metadata = updateTimestamps(prompt.metadata);
      } catch (err) {
        console.error('Failed to update metadata timestamps:', err);
      }
    }
    savePrompts(prompts);
  }
}

function clearNotes(promptId) {
  const prompts = getPrompts();
  const prompt = prompts.find((p) => p.id === promptId);
  if (prompt) {
    prompt.notes = '';
    if (prompt.metadata) {
      try {
        prompt.metadata = updateTimestamps(prompt.metadata);
      } catch (err) {
        console.error('Failed to update metadata timestamps:', err);
      }
    }
    savePrompts(prompts);
    renderPrompts();
  }
}

function renderPrompts() {
  const list = promptsList || document.getElementById('prompts-list');
  if (!list) return;
  const prompts = getPrompts().sort((a, b) => {
    const aDate = a.metadata?.createdAt || a.createdAt || '';
    const bDate = b.metadata?.createdAt || b.createdAt || '';
    return bDate.localeCompare(aDate);
  });

  if (prompts.length === 0) {
    list.innerHTML = '<p class="empty-state">No prompts saved yet. Add your first prompt above.</p>';
    return;
  }

  list.innerHTML = prompts
    .map(
      (prompt) => {
        const rating = prompt.rating ?? 0;
        const notes = prompt.notes ?? '';
        return `
      <div class="prompt-card" data-id="${prompt.id}">
        <div class="prompt-card-content">
          <div class="prompt-card-title">${escapeHtml(prompt.title)}</div>
          <div class="prompt-card-preview">${escapeHtml(getPreview(prompt.content))}</div>
          ${prompt.metadata ? renderMetadata(prompt.metadata) : ''}
          <div class="prompt-card-notes">
            <label for="notes-${prompt.id}" class="notes-label">Notes</label>
            <textarea id="notes-${prompt.id}" class="notes-textarea" data-prompt-id="${prompt.id}" placeholder="Add notes for this prompt..." rows="2">${escapeHtml(notes)}</textarea>
            ${notes ? `<button type="button" class="btn btn-clear" data-clear-notes-id="${prompt.id}">Clear notes</button>` : ''}
          </div>
          <div class="prompt-card-rating" aria-label="Rate this prompt">
            ${renderStars(prompt.id, rating)}
          </div>
        </div>
        <div class="prompt-card-actions">
          <button type="button" class="btn btn-danger" data-delete-id="${prompt.id}">Delete</button>
        </div>
      </div>
    `;
      }
    )
    .join('');

  list.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', handleDelete);
  });

  list.querySelectorAll('[data-clear-notes-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      clearNotes(e.target.dataset.clearNotesId);
    });
  });

  list.querySelectorAll('.notes-textarea').forEach((textarea) => {
    textarea.addEventListener('blur', (e) => {
      const promptId = e.target.dataset.promptId;
      const notes = e.target.value.trim();
      saveNotes(promptId, notes);
      renderPrompts();
    });
  });

  list.querySelectorAll('.star').forEach((star) => {
    star.addEventListener('click', () => {
      const promptId = star.dataset.promptId;
      const rating = parseInt(star.dataset.rating, 10);
      setRating(promptId, rating);
    });
    star.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        star.click();
      }
    });
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function handleDelete(e) {
  const id = e.target.dataset.deleteId;
  const prompts = getPrompts().filter((p) => p.id !== id);
  savePrompts(prompts);
  renderPrompts();
}

function init() {
  form = document.getElementById('prompt-form');
  titleInput = document.getElementById('prompt-title');
  contentInput = document.getElementById('prompt-content');
  modelInput = document.getElementById('prompt-model');
  isCodeInput = document.getElementById('prompt-is-code');
  promptsList = document.getElementById('prompts-list');

  if (!form || !titleInput || !contentInput || !promptsList) {
    console.error('Required form elements not found');
    return;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    const title = titleInput.value.trim();
    const content = contentInput.value.trim();
    const model = modelInput?.value?.trim() || '';
    const isCode = isCodeInput?.checked || false;

    if (!title || !content) return;

    let metadata = null;
    if (model && typeof trackModel === 'function') {
      try {
        metadata = trackModel(model, content, isCode);
      } catch (err) {
        console.error('Metadata error:', err.message);
      }
    }

    const prompts = getPrompts();
    prompts.push({
      id: generateId(),
      title,
      content,
      rating: 0,
      notes: '',
      metadata,
    });
    savePrompts(prompts);

    titleInput.value = '';
    contentInput.value = '';
    if (modelInput) modelInput.value = '';
    if (isCodeInput) isCodeInput.checked = false;
    renderPrompts();
  });

  // --- Export / Import ---
const exportBtn = document.getElementById('export-btn');
const importFileInput = document.getElementById('import-file-input');

if (exportBtn) {
  exportBtn.addEventListener('click', () => {
    const result = exportPrompts();
    if (result.success) {
      showImportResultToast(`Exported ${result.exportedCount} prompt(s) successfully.`, false);
    } else {
      showImportResultToast(`Export failed: ${result.error}`, true);
    }
  });
}

if (importFileInput) {
  importFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const runImport = (mode) => {
      importPrompts(file, mode).then((result) => {
        if (result.success) {
          renderPrompts();
          const msg =
            result.duplicateCount > 0
              ? `Imported ${result.importedCount} prompt(s). ${result.duplicateCount} duplicate(s) handled. Total: ${result.totalCount}.`
              : `Imported ${result.importedCount} prompt(s). Total: ${result.totalCount}.`;
          showImportResultToast(msg, false);
        } else {
          const rollbackMsg = result.rollback ? ' Data was restored from backup.' : '';
          showImportResultToast(`Import failed: ${result.error}${rollbackMsg}`, true);
        }
      });
      importFileInput.value = '';
    };

    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch {
        showImportResultToast('Invalid JSON file.', true);
        importFileInput.value = '';
        return;
      }

      const validation = validateExportFile(parsed);
      if (!validation.valid) {
        showImportResultToast(`Invalid file: ${validation.error}`, true);
        importFileInput.value = '';
        return;
      }

      const existing = getPrompts();
      const existingIds = getExistingIds(existing);
      const duplicateIds = findDuplicateIds(parsed.prompts || [], existingIds);

      if (existing.length > 0) {
        showMergeConflictModal(duplicateIds.length, existing.length, (choice) => {
          if (choice === 'cancel') {
            importFileInput.value = '';
            return;
          }
          if (choice === 'replace') {
            showReplaceConfirmModal(file, () => runImport('replace'));
          } else {
            runImport(choice);
          }
        });
      } else {
        runImport('merge');
      }
    };
    reader.readAsText(file, 'UTF-8');
  });
}

// Replace-all flow: show replace modal when user wants to replace
const replaceOverlay = document.getElementById('import-replace-overlay');
const replaceCancelBtn = document.getElementById('replace-cancel-btn');
const replaceConfirmBtn = document.getElementById('replace-confirm-btn');

function showReplaceConfirmModal(file, onConfirmImport) {
  if (!replaceOverlay) return;
  replaceOverlay.classList.add('visible');

  const onConfirm = () => {
    onConfirmImport?.();
    replaceOverlay.classList.remove('visible');
    replaceConfirmBtn?.removeEventListener('click', onConfirm);
    replaceCancelBtn?.removeEventListener('click', onCancel);
    importFileInput.value = '';
  };
  const onCancel = () => {
    replaceOverlay.classList.remove('visible');
    replaceConfirmBtn?.removeEventListener('click', onConfirm);
    replaceCancelBtn?.removeEventListener('click', onCancel);
    importFileInput.value = '';
  };

  replaceConfirmBtn?.addEventListener('click', onConfirm);
  replaceCancelBtn?.addEventListener('click', onCancel);
}

  renderPrompts();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
