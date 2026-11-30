/**
 * Transaction extraction pass.
 *
 * Extracts all individual transaction rows from statement.
 */

import type { ExtractedTransaction } from '@/types/extractedTransaction';
import { CC_TRANSACTIONS_PROMPT, BANK_TRANSACTIONS_PROMPT } from './prompts';
import { getActiveSubtypes, getActiveTypes } from '@/lib/store/categoryStore';

export type { ExtractedTransaction };

export interface TransactionsOutput {
  transactions: ExtractedTransaction[];
  _debug?: {
    totalCount: number;
    droppedTransactions: Array<{
      reason: string;
      rawText: string;
    }>;
  };
}

/**
 * Build transaction extraction prompt.
 */
export function buildTransactionsPrompt(
  normalizedText: string,
  statementType: 'credit_card' | 'bank'
): string {
  const promptTemplate = statementType === 'credit_card'
    ? CC_TRANSACTIONS_PROMPT
    : BANK_TRANSACTIONS_PROMPT;
  
  const subtypeIds = getActiveSubtypes().map((subtype) => `"${subtype.id}"`).join(' | ') || "null";
  const typeIds = getActiveTypes().map((type) => `"${type.id}"`).join(' | ');
  const prompt = promptTemplate
    .replace('{RAW_TEXT}', normalizedText)
    .replace(/\{TYPE_IDS\}/g, typeIds)
    .replace(/\{SUBTYPE_IDS\}/g, subtypeIds);
  return `${prompt}

STRICT CONFIGURED LISTS:
- The type value must be one of: ${typeIds}.
- The transactionSubType value must be one of: ${subtypeIds}. If the list is null, omit transactionSubType.
- Do not return any type or subtype ID outside these configured values, even if other examples above differ.`;
}
