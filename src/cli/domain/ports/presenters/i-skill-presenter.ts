/** The skill a scaffold wrote. */
export interface SkillCreatedOutput {
  /** The name given on the command line. */
  readonly name: string;
  /** The class's file, relative to the project root. */
  readonly fileName: string;
  /** The `SKILL.md`, relative to the project root. */
  readonly documentFileName: string;
  readonly className: string;
}

/** What `walde skill` prints. */
export interface ISkillPresenter {
  presentSkillCreated(output: SkillCreatedOutput): void;
}
