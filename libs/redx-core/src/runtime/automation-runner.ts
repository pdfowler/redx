import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';

import {
  AutomationClass,
  AutomationMetadata,
  extractAutomationMetadata,
} from '../metadata/automation.metadata.js';
import { RedxLogger } from './logger.js';

export const REDX_AUTOMATION_CLASSES = 'REDX_AUTOMATION_CLASSES';

/**
 * AutomationRunner is responsible for:
 * - collecting automation metadata
 * - instantiating modules
 * - wiring interval handlers
 * - dispatching state and event notifications
 *
 * For Phase 1, it uses simple `new` instantiation; DI-based instantiation
 * can be added in a future iteration.
 */
@Injectable()
export class AutomationRunner implements OnApplicationBootstrap {
  private readonly automations: AutomationMetadata[] = [];

  constructor(
    private readonly logger: RedxLogger,
    @Inject(REDX_AUTOMATION_CLASSES) private readonly classes: AutomationClass[],
  ) {}

  onApplicationBootstrap(): void {
    for (const clazz of this.classes) {
      const meta = extractAutomationMetadata(clazz);
      this.automations.push(meta);
      this.logger.log(`[ReDx] Loaded automation module: ${meta.moduleOptions.name ?? clazz.name}`);
    }

    // Schedule @OnInterval handlers
    for (const meta of this.automations) {
      const instance = new meta.target();
      for (const interval of meta.intervalHandlers) {
        const handler = this.getHandler(instance, interval.method);
        if (!handler) continue;

        this.logger.log(
          `[ReDx] Scheduling @OnInterval(${interval.ms.toString()}) for ${meta.moduleOptions.name ?? meta.target.name}.${interval.method}`,
        );
        setInterval(() => {
          try {
            handler.call(instance);
          } catch (err) {
            this.logger.error(this.toError(err));
          }
        }, interval.ms);
      }
    }

    this.logger.log('[ReDx] AutomationRunner bootstrap complete');
  }

  /**
   * Dispatch a state change to all matching @OnState handlers.
   * This is intended to be called by @redxdev/ha when HA reports changes.
   */
  public dispatchStateChange(
    entityId: string,
    oldState: string | undefined,
    newState: string | undefined,
  ): void {
    for (const meta of this.automations) {
      const instance = new meta.target();

      for (const handler of meta.stateHandlers) {
        if (handler.entityId !== entityId) continue;

        const cfg = handler.config;

        if (cfg.ignoreUnchanged && oldState === newState) continue;
        if (cfg.ignoreUnknown && (newState === undefined || newState === 'unknown')) continue;

        if (cfg.from) {
          const allowed = Array.isArray(cfg.from) ? cfg.from : [cfg.from];
          if (!allowed.includes(oldState ?? '')) continue;
        }

        if (cfg.to) {
          const allowed = Array.isArray(cfg.to) ? cfg.to : [cfg.to];
          if (!allowed.includes(newState ?? '')) continue;
        }

        const fn = this.getHandler(instance, handler.method);
        if (!fn) continue;

        try {
          fn.call(instance, oldState, newState);
        } catch (err) {
          this.logger.error(this.toError(err));
        }
      }
    }
  }

  /**
   * Dispatch an event to all matching @OnEvent handlers.
   */
  public dispatchEvent(type: string, payload: unknown): void {
    for (const meta of this.automations) {
      const instance = new meta.target();
      for (const handler of meta.eventHandlers) {
        if (handler.type !== type) continue;
        const fn = this.getHandler(instance, handler.method);
        if (!fn) continue;
        try {
          fn.call(instance, payload);
        } catch (err) {
          this.logger.error(this.toError(err));
        }
      }
    }
  }

  private getHandler(instance: object, method: string): ((...args: unknown[]) => unknown) | null {
    const candidate = (instance as Record<string, unknown>)[method];
    if (this.isHandler(candidate)) {
      return candidate;
    }

    this.logger.warn(
      `[ReDx] Skipping handler ${method} on ${instance.constructor.name} because it is not a function`,
    );
    return null;
  }

  private isHandler(candidate: unknown): candidate is (...args: unknown[]) => unknown {
    return typeof candidate === 'function';
  }

  private toError(err: unknown): Error {
    return err instanceof Error ? err : new Error(String(err));
  }
}
