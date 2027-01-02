/** How the platform ends the sentence of a refusal when a member lacks a permission, such as `You need code:push on this project.` */
const NAMES_A_PERMISSION = /\bYou need [a-zA-Z]+:[a-zA-Z]+ on /;

/** The line that helps after such a refusal, or null after any other failure. */
export function accessHintOf(message: string): string | null {
  return NAMES_A_PERMISSION.test(message) ? 'See your access with: walde member show' : null;
}
