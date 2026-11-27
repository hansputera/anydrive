import 'server-only';
import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';

export class EndpointError extends Error {
  code = 'INVALID_ENDPOINT';
  constructor(message: string) {
    super(message);
  }
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    a >= 224
  );
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4(address);
  if (version !== 6) return true;
  const normalized = address.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('ff')) return true;
  if (normalized.startsWith('::ffff:')) return isPrivateIpv4(normalized.slice(7));
  return false;
}

function blockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === '169.254.169.254'
  );
}

export type EndpointPolicy = {
  allowPrivate?: boolean;
  allowInsecure?: boolean;
  resolveDns?: boolean;
};

export async function validateEndpoint(endpoint: string, policy: EndpointPolicy = {}): Promise<string> {
  const raw = endpoint.trim();
  if (!raw) return '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new EndpointError('Enter a valid endpoint URL, such as https://s3.example.com.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EndpointError('The endpoint must use HTTP or HTTPS.');
  }
  if (url.username || url.password) {
    throw new EndpointError('The endpoint cannot contain embedded credentials.');
  }
  if (url.search || url.hash) {
    throw new EndpointError('The endpoint cannot contain a query string or fragment.');
  }

  const allowPrivate = policy.allowPrivate ?? (process.env.ALLOW_PRIVATE_S3_ENDPOINTS === 'true' || process.env.NODE_ENV !== 'production');
  const allowInsecure = policy.allowInsecure ?? (process.env.ALLOW_INSECURE_S3_ENDPOINTS === 'true' || process.env.NODE_ENV !== 'production');
  const hostname = url.hostname.toLowerCase();

  if (url.protocol === 'http:' && !allowInsecure) {
    throw new EndpointError('HTTPS is required. Set ALLOW_INSECURE_S3_ENDPOINTS=true only for a trusted self-hosted endpoint.');
  }
  if (!allowPrivate && blockedHostname(hostname)) {
    throw new EndpointError('Private and localhost endpoints are blocked.');
  }

  if (!allowPrivate) {
    if (isIP(hostname)) {
      if (isPrivateAddress(hostname)) throw new EndpointError('Private network addresses are blocked.');
    } else if (policy.resolveDns !== false) {
      let addresses: { address: string }[];
      try {
        addresses = await lookup(hostname, { all: true, verbatim: true });
      } catch {
        throw new EndpointError('The endpoint hostname could not be resolved.');
      }
      if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
        throw new EndpointError('The endpoint resolves to a private network address.');
      }
    }
  }

  const pathname = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${pathname}`;
}
