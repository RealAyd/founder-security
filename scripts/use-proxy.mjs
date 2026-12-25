import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';

/**
 * Some networks only let programs out through a proxy, named in HTTPS_PROXY. A Claude Code session in the
 * cloud is one. Cloudflare's command ignores that name, so scripts/deploy.mjs loads this alongside it.
 */
setGlobalDispatcher(new EnvHttpProxyAgent());
