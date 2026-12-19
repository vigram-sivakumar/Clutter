/** Short shared UI feedback; Core error codes and admitted retry identity stay
 * with the existing command/operation owners. */
export const changeFeedback = {
  conflict: 'Changed elsewhere. Try again.',
  unconfirmed: 'Couldn’t confirm the change. Try again.',
  pending: 'Finish the previous change first.',
};
