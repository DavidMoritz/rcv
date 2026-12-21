import fs from 'fs';
import path from 'path';

export default function htmlIncludes() {
  let root;
  const client = process.env.CLIENT;

  return {
    name: 'html-includes',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(
          /<!--\s*include:\s*([\w./-]+)\s*-->/g,
          (match, filePath) => {
            // Check for client override first
            if (client) {
              const clientPath = path.resolve(root, '..', 'clients', client, filePath);
              if (fs.existsSync(clientPath)) {
                return fs.readFileSync(clientPath, 'utf-8');
              }
            }

            const absPath = path.resolve(root, filePath);
            if (!fs.existsSync(absPath)) {
              throw new Error(`html-includes: file not found: ${absPath}`);
            }
            return fs.readFileSync(absPath, 'utf-8');
          }
        );
      }
    }
  };
}
