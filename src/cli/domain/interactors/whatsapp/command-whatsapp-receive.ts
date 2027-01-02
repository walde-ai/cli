import * as fs from 'fs';
import * as path from 'path';

import { MakeWaldeWorkspace } from '@walde.ai/sdk';
import type { LocalWhatsAppFile } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { contentTypeOfFile } from '@/cli/domain/interactors/files-command-context';
import type { IWhatsAppPresenter } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';

export interface CommandWhatsAppReceiveOptions {
  /** What the customer writes: the caption beside a file, and the words of a voice note. */
  readonly text?: string;
  readonly from: string;
  /** The identifier of the number that receives the message. */
  readonly to: string;
  /** The id of the button that the customer presses. */
  readonly button?: string;
  readonly file?: string;
  /** The port `walde dev` serves on. */
  readonly port: number;
}

/**
 * `walde whatsapp receive`: gives a message to the tasks of the running
 * `walde dev`, as a customer would send it. Nothing reaches Meta. The dev
 * server prints the conversation, and this command how each task ended.
 */
export class CommandWhatsAppReceive {
  constructor(private readonly presenter: Pick<IWhatsAppPresenter, 'presentReceived'>) {}

  /** @throws what stops the message: no task receives it, a value is wrong, or `walde dev` is not running */
  async execute({ button, file, from, port, text = '', to }: CommandWhatsAppReceiveOptions): Promise<void> {
    if (text === '' && button === undefined && file === undefined) {
      throw new UserError('walde whatsapp receive needs what the customer sends: a text, --button <id> or --file <path>.');
    }
    const message = { from, to, text, buttonId: button ?? null, file: file === undefined ? null : await readCustomerFile(file) };
    const delivered = await MakeWaldeWorkspace().localWhatsApp({ port }).receive(message).resolve();
    if (delivered.isErr()) {
      throw delivered.unwrapErr();
    }
    this.presenter.presentReceived(delivered.unwrap().delivered);
  }
}

async function readCustomerFile(filePath: string): Promise<LocalWhatsAppFile> {
  const contentType = contentTypeOfFile(filePath);
  if (contentType === null) {
    throw new UserError(`Cannot tell from its name what kind of file '${filePath}' is.`);
  }
  try {
    return { name: path.basename(filePath), contentType, base64: (await fs.promises.readFile(filePath)).toString('base64') };
  } catch (error) {
    throw new UserError(`Cannot read '${filePath}': ${error instanceof Error ? error.message : String(error)}`);
  }
}
