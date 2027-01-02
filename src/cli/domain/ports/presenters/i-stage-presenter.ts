export interface IStagePresenter {
  /** Nothing sets an endpoint for the named stage, so its commands use the default one. */
  presentDefaultEndpoint(notice: { readonly stage: string; readonly endpoint: string }): void;
}
