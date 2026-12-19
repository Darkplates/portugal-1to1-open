import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { basename, join } from 'node:path';

const buildingsURL = new URL('../../client/buildings/',import.meta.url).href;
const query = '?w340-round21';

export function round21Hooks(snapshot) {
  return registerHooks({
    resolve(specifier, context, next) {
      const {parentURL} = context;
      const resolved = next(specifier,context);
      if (parentURL?.endsWith(query) && resolved.url.startsWith(buildingsURL) && !resolved.url.endsWith(query))
        return {...resolved,url:resolved.url+query};
      return resolved;
    },
    load(url, context, next) {
      if (!url.startsWith(buildingsURL) || !url.endsWith(query)) return next(url,context);
      const filename = basename(new URL(url).pathname);
      return {format:'module',source:readFileSync(join(snapshot,filename),'utf8'),shortCircuit:true};
    },
  });
}

export const round21URL = module => buildingsURL+module+query;
