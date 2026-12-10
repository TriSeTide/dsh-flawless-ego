/**
 * Coded failures of the preset manager. The code is the discriminator on both
 * sides of the Remote boundary; the message carries the operator-facing detail.
 *
 * @module @trisetide/flawless-ego/errors
 */
/** One refused preset-manager operation. */
export class PresetManagerError extends Error {
    code;
    details;
    /**
     * @param code - the refusal discriminator.
     * @param message - operator-facing explanation.
     * @param details - structured fields the caller may branch on.
     */
    constructor(code, message, details = {}) {
        super(message);
        this.code = code;
        this.details = details;
        this.name = 'PresetManagerError';
    }
}
/**
 * Render one refusal as a message for an operator log or a panel row.
 * @param error - a caught value of unknown origin.
 * @returns the refusal's own message, or a generic description of the value.
 */
export function describeError(error) {
    if (error instanceof Error)
        return error.message;
    return String(error);
}
//# sourceMappingURL=errors.js.map