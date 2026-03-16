/**
 * Metadata tracking system for prompt journal.
 * Pure JavaScript - no external dependencies.
 */

const ISO_8601_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function isValidISO8601(dateStr) {
  if (typeof dateStr !== 'string') return false;
  if (!ISO_8601_REGEX.test(dateStr)) return false;
  const date = new Date(dateStr);
  return !isNaN(date.getTime());
}

/**
 * Estimates token count from text.
 * @param {string} text - Content to estimate
 * @param {boolean} isCode - If true, multiply by 1.3
 * @returns {{ min: number, max: number, confidence: 'high'|'medium'|'low' }}
 */
function estimateTokens(text, isCode = false) {
  if (typeof text !== 'string') {
    throw new Error('estimateTokens: text must be a string');
  }

  const trimmed = text.trim();
  const wordCount = (trimmed.match(/\S+/g) || []).length;
  const charCount = trimmed.length;

  let min = 0.75 * wordCount;
  let max = 0.25 * charCount;

  if (isCode) {
    min *= 1.3;
    max *= 1.3;
  }

  min = Math.round(min);
  max = Math.round(max);

  let confidence;
  if (max < 1000) {
    confidence = 'high';
  } else if (max <= 5000) {
    confidence = 'medium';
  } else {
    confidence = 'low';
  }

  return { min, max, confidence };
}

/**
 * Creates metadata for a prompt with given model and content.
 * @param {string} modelName - Model identifier
 * @param {string} content - Prompt content for token estimation
 * @param {boolean} [isCode=false] - If true, token estimate uses code multiplier
 * @returns {Object} MetadataObject
 */
function trackModel(modelName, content, isCode = false) {
  if (typeof modelName !== 'string' || !modelName.trim()) {
    throw new Error('trackModel: modelName must be a non-empty string');
  }
  const trimmed = modelName.trim();
  if (trimmed.length > 100) {
    throw new Error('trackModel: modelName must not exceed 100 characters');
  }
  if (typeof content !== 'string') {
    throw new Error('trackModel: content must be a string');
  }

  const createdAt = new Date().toISOString();
  const tokenEstimate = estimateTokens(content, isCode);

  return {
    model: trimmed,
    createdAt,
    updatedAt: createdAt,
    tokenEstimate,
  };
}

/**
 * Updates the updatedAt timestamp on metadata.
 * @param {Object} metadata - MetadataObject to update
 * @returns {Object} Updated MetadataObject
 */
function updateTimestamps(metadata) {
  if (!metadata || typeof metadata !== 'object') {
    throw new Error('updateTimestamps: metadata must be a valid object');
  }
  if (typeof metadata.createdAt !== 'string') {
    throw new Error('updateTimestamps: createdAt must be a valid ISO 8601 string');
  }
  if (!isValidISO8601(metadata.createdAt)) {
    throw new Error('updateTimestamps: createdAt must be valid ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ)');
  }

  const updatedAt = new Date().toISOString();
  const createdAtTime = new Date(metadata.createdAt).getTime();
  const updatedAtTime = new Date(updatedAt).getTime();

  if (updatedAtTime < createdAtTime) {
    throw new Error('updateTimestamps: updatedAt must be greater than or equal to createdAt');
  }

  return {
    ...metadata,
    updatedAt,
  };
}
