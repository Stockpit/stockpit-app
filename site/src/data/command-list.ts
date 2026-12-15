// What the app's command line understands, shown while it is in use. test/terminal-command.test.ts runs every line of it
// through the same reader, so the list never names something that does not work.

export type CommandHint = { say: string; does: string }

/** The same as the buttons. */
export const buttonCommands: CommandHint[] = [
  { say: 'stop', does: 'Cancels orders, closes everything and stops the agent. Press Enter twice.' },
  { say: 'start', does: 'Starts a stopped agent again.' },
  { say: 'approve', does: 'Sends the order that waits for you in Ask first.' },
]

/** Changes to the rule. They fill the panel on the right; nothing changes until Save rule is pressed. */
export const ruleCommands: CommandHint[] = [
  { say: 'open at 20%', does: 'Opens once a side collects 20% a year.' },
  { say: 'close under 5%', does: 'Closes when the pay falls under 5% a year.' },
  { say: 'size $25', does: 'How big each position is.' },
  { say: 'leverage 5x', does: 'How much of it is borrowed.' },
  { say: 'stop loss 3%', does: 'Closes when the price is 3% against you.' },
  { say: 'take profit 10%', does: 'Closes at a 10% gain. Also: no take profit.' },
  { say: 'short only', does: 'One side only. Also: long only, either side.' },
  { say: 'short only, size $25, stop loss 3%', does: 'Several at once, with commas.' },
]
