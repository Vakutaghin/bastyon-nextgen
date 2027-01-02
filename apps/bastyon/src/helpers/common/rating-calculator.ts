/**
 * Pure utility for rating calculations.
 * Extracted from pending-ratings-store to decouple business logic from stores.
 */

// getpagescores returns strings as well as numbers. Zero means no vote.
export function parsePostRating(raw: unknown): number | undefined {
  if (typeof raw !== 'string' && typeof raw !== 'number') return undefined
  const value = Number(raw)
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : undefined
}

export interface RatingUpdate {
  myVal: number
  scoreSum: number
  scoreCnt: number
}

/**
 * Calculates new post rating values after a vote is confirmed.
 *
 * @param oldMyVal - Previous user vote (0 if first vote)
 * @param newMyVal - Newly confirmed vote value
 * @param currentScoreSum - Current total score sum
 * @param currentScoreCnt - Current total voter count
 * @returns Updated rating fields
 */
export function calculateRatingUpdate(
  oldMyVal: number,
  newMyVal: number,
  currentScoreSum: number,
  currentScoreCnt: number
): RatingUpdate {
  let scoreSum = currentScoreSum
  let scoreCnt = currentScoreCnt

  if (oldMyVal === 0) {
    // First vote — increment voter count
    scoreCnt += 1
    scoreSum += newMyVal
  } else {
    // Changed vote — adjust sum, keep count
    scoreSum = scoreSum - oldMyVal + newMyVal
  }

  return { myVal: newMyVal, scoreSum, scoreCnt }
}
