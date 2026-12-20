import { Fault } from '@clutter/core';

/** Mechanism only: the host tracks admitted work for all affected Spaces.
 * Core retains command validation, transaction and lifecycle semantics. */
export class SpaceAdmission {
  #requests = new Map();
  #deleting = new Set();

  run(spaceIds, work) {
    const ids = [...new Set(spaceIds)];
    // Check every Space before registering any, so a refused target cannot
    // strand a source reservation. Register synchronously before work begins.
    if (ids.some(id => this.#deleting.has(id))) throw new Fault('SPACE_DELETING');
    const request = Promise.resolve().then(work);
    const active = ids.map(id => {
      if (!this.#requests.has(id)) this.#requests.set(id, new Set());
      const requests = this.#requests.get(id);
      requests.add(request);
      return [id, requests];
    });
    return request.finally(() => {
      for (const [id, requests] of active) {
        requests.delete(request);
        if (!requests.size) this.#requests.delete(id);
      }
    });
  }

  async delete(spaceId, work) {
    if (this.#deleting.has(spaceId)) throw new Fault('SPACE_DELETING');
    this.#deleting.add(spaceId);
    try {
      // Both successful and rejected admitted operations must settle.
      await Promise.allSettled([...(this.#requests.get(spaceId) ?? [])]);
      return await work();
    } finally {
      this.#deleting.delete(spaceId);
    }
  }
}
