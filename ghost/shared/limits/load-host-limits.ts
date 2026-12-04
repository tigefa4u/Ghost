import errors from '@tryghost/errors';
import type { LimitService, Subscription } from '@tryghost/limit-service';
import type { Logger } from '#foundation/logging';

type LoadLimitsOptions = Parameters<LimitService['loadLimits']>[0];

/** What the limits module needs to start. Bootstrap passes Ghost's own; tests pass fakes. */
export interface LimitsDependencies {
  /**
   * Ghost's config. Only `hostSettings:*` keys are read, on each start. Their
   * values are unchecked host configuration: the billing settings are checked
   * before use, and the limits and subscription start pass through as set.
   */
  readonly config: { get(key: string): unknown };
  /** The database the limit service counts usage in. Starting does not query it. */
  readonly db: LoadLimitsOptions['db'];
  /** Warns when the host's limits are configured incorrectly. */
  readonly logging: Pick<Logger, 'warn'>;
}

const DEFAULT_HELP_LINK = 'https://ghost.org/help/';

/**
 * Loads the host's limits into `limitService`. An incorrectly configured limit
 * is logged as a warning, so it does not stop Ghost booting. Loading stops at
 * that limit: the limits before it stay active, and it and the ones after it
 * are not loaded. Any other failure is thrown.
 */
export function loadHostLimits(
  limitService: LimitService,
  { config, db, logging }: LimitsDependencies,
): void {
  // Only an explicitly enabled billing URL replaces the default help link.
  const billingUrl = config.get('hostSettings:billing:url');
  const helpLink =
    config.get('hostSettings:billing:enabled') === true &&
    typeof billingUrl === 'string' &&
    billingUrl !== ''
      ? billingUrl
      : DEFAULT_HELP_LINK;

  let subscription: Subscription | undefined;
  if (config.get('hostSettings:subscription')) {
    subscription = {
      // Passed through as the host set it, as before: the type says string,
      // but a host's start may be another value the limit service accepts.
      // It rejects a periodic limit without a start date with an
      // IncorrectUsageError, which is warned about below.
      startDate: config.get('hostSettings:subscription:start') as Subscription['startDate'],
      interval: 'month',
    };
  }

  // Each limit's own configuration is passed through as the host set it.
  // The limit service rejects some invalid ones, such as a periodic limit
  // without a subscription, with an IncorrectUsageError.
  const hostLimits = config.get('hostSettings:limits');
  const limits = (
    hostLimits !== null && typeof hostLimits === 'object' ? hostLimits : {}
  ) as LoadLimitsOptions['limits'];

  try {
    limitService.loadLimits({ limits, subscription, db, helpLink, errors });
  } catch (error) {
    if (error instanceof errors.IncorrectUsageError) {
      logging.warn(error);
    } else {
      throw error;
    }
  }
}
