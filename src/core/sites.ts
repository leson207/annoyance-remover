import { facebook } from '../sites/facebook/site.ts';
import type { Site } from './site.ts';

/** Every supported site. */
export const SITES: readonly Site[] = [facebook];

export const siteForHost = (host: string): Site | undefined => SITES.find((site) => site.hosts.includes(host));
