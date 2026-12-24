import type { ISkillPresenter, SkillCreatedOutput } from '@/cli/domain/ports/presenters/i-skill-presenter';

/** The human presenter of `walde skill`. */
export class SkillPresenterV1 implements ISkillPresenter {
  presentSkillCreated(output: SkillCreatedOutput): void {
    console.log(`✓ Created skill '${output.name}'`);
    console.log(`  Skill:        ${output.fileName}`);
    console.log(`  Instructions: ${output.documentFileName}`);
    console.log(`  Class:        ${output.className}`);
  }
}
