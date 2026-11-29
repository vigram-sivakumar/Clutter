import { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { PageOperations } from '@core/application/page/PageOperations';
import { DocumentRegistry } from '@core/engine/DocumentRegistry';
import { Workspace } from '@core/workspace/Workspace';
import { VaultQuery } from '@core/vault/queries/VaultQuery';
import type { Vault } from '@core/vault/models/Vault';

// Real projection and registry, lightweight read-only facade fixture.
// The production PageHost integration tests exercise the real PageOperations.
function create(vault: Vault) {
  const registry = new DocumentRegistry();
  const workspace = new Workspace();
  const titles = new Map<string, string>();
  const operations = {
    subscribeCommittedFields: () => () => {},
    getDraft: () => undefined,
    getLiveTitle: (id: string) => titles.get(id),
    getLiveDescription: () => undefined,
    getOpenedFromSource: () => undefined,
  } as unknown as PageOperations;
  const effective = new EffectivePageState(vault, new VaultQuery(vault), operations, workspace, registry);
  return { effective, registry, workspace, titles };
}

const states = new WeakMap<Vault, ReturnType<typeof create>>();
export function referenceTestState(vault: Vault) {
  let state = states.get(vault);
  if (!state) {
    state = create(vault);
    states.set(vault, state);
  }
  return state;
}
