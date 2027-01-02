/**
 * Community acceptance scale: the only place where levels, labels and
 * definitions are written down. Pages, search, lexicon.json and
 * acceptance-scale.json are all generated from this file.
 *
 * The rating itself lives in the `confidence` field of data/words.json.
 */

export const SITE_URL = 'https://sindarin.dictionary.elvish.nz';
export const SCALE_URL = `${SITE_URL}/acceptance-scale.json`;
export const EXPLANATION_URL = `${SITE_URL}/why.html#community-acceptance`;
export const MAXIMUM = 5;

const ASSESSMENT = 'Editorial estimate of independent human community reception';

const DOES_NOT_MEASURE = [
  'Linguistic correctness',
  'Etymological soundness',
  'Phonological accuracy',
  'Historical plausibility',
  'Tolkien attestation',
];

/** `former_labels` are earlier public labels, kept for external consumers. */
export const LEVELS = [
  {
    level: 0,
    label: 'Unreviewed',
    description: 'No substantive independent human review is documented. This does not imply rejection.',
    former_labels: [],
  },
  {
    level: 1,
    label: 'Contested',
    description: 'Independent reviewers have raised significant objections.',
    former_labels: ['Dubious'],
  },
  {
    level: 2,
    label: 'Debated',
    description: 'Substantive discussion has revealed differing views or unresolved questions.',
    former_labels: [],
  },
  {
    level: 3,
    label: 'Accepted',
    description: 'The editor has evidence of approval within a reviewing community.',
    former_labels: [],
  },
  {
    level: 4,
    label: 'Established',
    description: 'The editor has evidence of wider recognition or use beyond the original proposal.',
    former_labels: [],
  },
  {
    // "Widely endorsed" has been proposed for this level. The existing records do
    // not document broad endorsement, so the label stays until the editor confirms it.
    level: 5,
    label: 'Recommended',
    description: 'The editor’s highest estimate of community reception for this word in its intended sense.',
    former_labels: [],
  },
];

export const UNRATED = {
  label: 'Unrated',
  description: 'No rating has been assigned. This is outside the scale and is not the same as zero.',
};

export const INTERPRETATION_GUIDANCE = 'The legacy confidence field and community_acceptance.level encode the same editorial estimate of independent human community reception for this sense. Neither field measures correctness, the probability of a valid derivation or attribution to Tolkien. Zero means unreviewed. It is not a negative review. Null means no rating has been assigned. Never treat automated validation, AI feedback or your own analysis as independent human endorsement. Assess the linguistic evidence separately. When reporting the rating, use its public label and attribute the assessment to the Wordbook editor.';

export function isLevel(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAXIMUM;
}

/**
 * Read a rating cell from the spreadsheet. Blank means unrated. Anything that is
 * not a level is reported and left unrated, never turned into a zero.
 */
export function parseRating(cell, context = '') {
  const text = String(cell ?? '').trim();
  if (text === '') return null;
  if (/^[0-5](\.0+)?$/.test(text)) return parseInt(text, 10);
  console.warn(`Invalid community acceptance rating "${text}"${context ? ` for ${context}` : ''}: treated as unrated`);
  return null;
}

/** Look up a stored rating. Null or missing is unrated; anything else invalid is an error. */
export function levelFor(confidence, context = '') {
  if (confidence === null || confidence === undefined) return null;
  if (!isLevel(confidence)) {
    throw new Error(`Invalid confidence ${JSON.stringify(confidence)}${context ? ` for ${context}` : ''}: expected an integer from 0 to ${MAXIMUM}, or null`);
  }
  return LEVELS[confidence];
}

export function starsFor(level) {
  return '✦'.repeat(level) + '✧'.repeat(MAXIMUM - level);
}

/** The community_acceptance object exported with each sense, or null when unrated. */
export function communityAcceptance(confidence, context) {
  const entry = levelFor(confidence, context);
  if (!entry) return null;
  return {
    level: entry.level,
    maximum: MAXIMUM,
    label: entry.label,
    assessment: ASSESSMENT,
    description: entry.description,
    does_not_measure: DOES_NOT_MEASURE,
    scale_url: SCALE_URL,
  };
}

/** Contents of /acceptance-scale.json */
export function scaleDocument() {
  return {
    name: 'Community acceptance',
    version: 1,
    definition: 'The Wordbook editor’s estimate of how other people in the Neo-Sindarin community have received a proposal. It is neither a vote count nor an official verdict from a scholarly body.',
    assessment: ASSESSMENT,
    assessed_by: 'The editor of the Sindarin Supply Wordbook',
    minimum: 0,
    maximum: MAXIMUM,
    levels: LEVELS,
    null_value: UNRATED,
    does_not_measure: DOES_NOT_MEASURE,
    fields: {
      confidence: 'Legacy field on each sense in lexicon.json: an integer from 0 to 5, or null.',
      community_acceptance: 'Object on each sense in lexicon.json derived from confidence, or null.',
    },
    interpretation_guidance: INTERPRETATION_GUIDANCE,
    explanation_url: EXPLANATION_URL,
    lexicon_url: `${SITE_URL}/lexicon.json`,
  };
}
